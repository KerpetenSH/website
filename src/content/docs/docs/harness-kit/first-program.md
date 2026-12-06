---
title: "Quickstart: a first program"
description: "Build a complete, runnable harness-kit program from scratch: capability, tool, harness, flow step, workflow and application entrypoint."
---

In this guide you will build a small program that asks an LLM to read a local file through a permission-gated tool and return a one-sentence summary:

```sh
OPENROUTER_API_KEY=<key> bun main.ts notes.txt <model-id>
```

Before starting, [install `@kerpetensh/harness-kit`, `@asenajs/ioc`, `zod`, and the AI SDK packages](/docs/harness-kit/#install-and-peer-dependencies), and create the [`tsconfig.json`](/docs/harness-kit/#typescript-and-bun-settings) in your project directory.

## What you'll build

```text
main.ts
  └─▶ SummaryWorkflow (@Workflow) ── opens Run({ values: { path, llm, log } })
        └─▶ SummaryStep (@FlowStep)
              └─▶ SummaryHarness (@Harness, permissions: ["files:read"])
                    └─▶ ReadLinesTool (@Tool) ──@Use──▶ TextFile (@Capability, scope: "run")
```

| File | Kind | Responsibility |
| --- | --- | --- |
| `TextFile.ts` | Capability | Reads line ranges from the run's target file |
| `schemas.ts`, `types.ts` | — | Zod schemas and TypeScript contracts |
| `ReadLinesTool.ts` | Tool | Exposes `read_lines` to the model |
| `SummaryHarness.ts` | Harness | Defines instructions, context, tools, and structured output |
| `SummaryStep.ts` | Flow step | Runs `SummaryHarness` with deadlines and a tool budget |
| `SummaryWorkflow.ts` | Workflow | Runs the step and extracts the final string |
| `main.ts` | Entrypoint | Wires components in `HarnessApplication`, starts, runs, and stops |

## 1. Define a capability

Capabilities are the only layer allowed to reach outside the program (files, git, HTTP, subprocesses). Marking `TextFile` with `scope: "run"` gives each workflow run its own instance, and `@RunValue("path")` binds it to the `path` field of the workflow's input — so the model can never ask for a different file.

```ts title="TextFile.ts"
import { Capability, CapabilityBase, RunValue } from "@kerpetensh/harness-kit";

@Capability({
  name: "text-file",
  description: "Reads lines of the text file the run is about.",
  permission: "files:read",
  scope: "run",
})
export class TextFile extends CapabilityBase {
  @RunValue("path")
  private readonly path!: string;

  public async lines(from: number, count: number): Promise<string[]> {
    const text = await Bun.file(this.path).text();

    return text.split("\n").slice(from - 1, from - 1 + count);
  }
}
```

## 2. Define schemas and types

Use `zod` schemas for both tool inputs and the harness's structured output. Putting the `LlmAdapter` and `HarnessLogger` in `SummaryInput` keeps the workflow decoupled from a specific provider or console implementation.

```ts title="schemas.ts"
import { z } from "zod";

export const readLinesInput = z.strictObject({
  from: z.int().min(1),
  count: z.int().min(1).max(200),
});

export const summaryOutput = z.strictObject({
  summary: z.string(),
});
```

```ts title="types.ts"
import type { HarnessLogger, LlmAdapter } from "@kerpetensh/harness-kit";
import type { z } from "zod";
import type { readLinesInput, summaryOutput } from "./schemas";

export type ReadLinesInput = z.infer<typeof readLinesInput>;

export type Summary = z.infer<typeof summaryOutput>;

export interface SummaryInput {
  readonly path: string;
  readonly llm: LlmAdapter;
  readonly log: HarnessLogger;
}
```

## 3. Define a tool

A tool takes its capabilities via `@Use`. The kit parses raw model arguments against `input` before calling `execute`, and converts any thrown `ToolError` into a clean error message returned to the model so it can recover.

```ts title="ReadLinesTool.ts"
import { Tool, ToolError, Use } from "@kerpetensh/harness-kit";
import { readLinesInput } from "./schemas";
import { TextFile } from "./TextFile";
import type { ReadLinesInput } from "./types";

@Tool({
  name: "read_lines",
  description: "Returns up to 200 lines of the file, starting at line `from`. The first line is 1.",
  input: readLinesInput,
})
export class ReadLinesTool {
  @Use(TextFile)
  private readonly file!: TextFile;

  public async execute(input: ReadLinesInput): Promise<string> {
    const lines = await this.file.lines(input.from, input.count);

    if (lines.length === 0) throw new ToolError(`the file has no line ${input.from}`);

    return lines.join("\n");
  }
}
```

## 4. Define the harness

`SummaryHarness` ties together the instructions, initial user message (`context`), allowed `tools`, required `permissions`, and structured `output` schema. At startup, `HarnessApplication` verifies that `permissions` lists `"files:read"` because `ReadLinesTool` uses `TextFile`.

```ts title="SummaryHarness.ts"
import { Harness, HarnessBase } from "@kerpetensh/harness-kit";
import { ReadLinesTool } from "./ReadLinesTool";
import { summaryOutput } from "./schemas";
import type { Summary } from "./types";

@Harness({ name: "summary", tools: [ReadLinesTool], permissions: ["files:read"] })
export class SummaryHarness extends HarnessBase<string, Summary> {
  protected override readonly output = summaryOutput;
  protected override readonly finalizeRequest = "Give the summary now.";

  protected instructions(): string {
    return "Read the file with read_lines, then summarize it in one sentence.";
  }

  protected context(path: string): string {
    return `The file is ${path}.`;
  }
}
```

## 5. Define a flow step

A `@FlowStep` injects singletons with `@Inject` from `@asenajs/ioc`, calls `harness.run()`, and returns an object of new state fields to merge into the workflow state. Notice that `execute` omits an explicit return type annotation so the compiler infers `{ summary: string }` for `After<typeof SummaryStep>`.

```ts title="SummaryStep.ts"
import { Inject } from "@asenajs/ioc";
import { FlowStep, FlowStepBase } from "@kerpetensh/harness-kit";
import { SummaryHarness } from "./SummaryHarness";
import type { SummaryInput } from "./types";

@FlowStep({ name: "summarize", description: "Has the model read the file and summarize it." })
export class SummaryStep extends FlowStepBase {
  @Inject(SummaryHarness)
  private readonly harness!: SummaryHarness;

  public async execute(state: SummaryInput) {
    const deadline = Date.now() + 60_000;

    const run = await this.harness.run(state.path, {
      llm: state.llm,
      limits: { maxToolCalls: 10, stepDeadline: deadline, finalizeDeadline: deadline + 30_000 },
      now: Date.now,
      log: state.log,
    });

    if (run.value === undefined) {
      throw new Error(`the model gave no summary: ${run.error ?? run.partialReason}`);
    }

    return { summary: run.value.summary };
  }
}
```

## 6. Define the workflow

`@Workflow` checks at compile time that `SummaryStep` receives every field it requires from `SummaryInput` and produces `After<typeof SummaryStep>` for `finish`.

```ts title="SummaryWorkflow.ts"
import { type After, Workflow, WorkflowBase } from "@kerpetensh/harness-kit";
import { SummaryStep } from "./SummaryStep";
import type { SummaryInput } from "./types";

@Workflow({ name: "summary", description: "Summarizes a text file.", steps: [SummaryStep] })
export class SummaryWorkflow extends WorkflowBase<SummaryInput, After<typeof SummaryStep>, string> {
  protected finish(state: After<typeof SummaryStep>): string {
    return state.summary;
  }
}
```

## 7. Wire and run the application

`HarnessApplication.create` registers your components, `app.start()` validates all wiring and permissions, and `workflow.run()` opens a `Run` and executes the pipeline.

```ts title="main.ts"
import { HarnessApplication } from "@kerpetensh/harness-kit";
import { AiSdkAdapter } from "@kerpetensh/harness-kit/ai-sdk";
import { ReadLinesTool } from "./ReadLinesTool";
import { SummaryHarness } from "./SummaryHarness";
import { SummaryStep } from "./SummaryStep";
import { SummaryWorkflow } from "./SummaryWorkflow";
import { TextFile } from "./TextFile";

const [path, model] = process.argv.slice(2);

if (path === undefined || model === undefined) {
  throw new Error("usage: bun main.ts <file> <model-id>");
}

const llm = AiSdkAdapter.fromSettings({
  provider: "openrouter",
  model,
  apiKey: process.env.OPENROUTER_API_KEY ?? "",
  zdr: false,
});

const quiet = () => {};
const log = { debug: quiet, info: quiet, warn: (message: string) => console.error(message) };

const app = await HarnessApplication.create({
  components: [TextFile, ReadLinesTool, SummaryHarness, SummaryStep, SummaryWorkflow],
});

await app.start();

try {
  const workflow = await app.resolve(SummaryWorkflow);

  console.log(await workflow.run({ path, llm, log }));
} finally {
  await app.stop();
}
```

Run it from the directory containing `tsconfig.json`:

```sh
OPENROUTER_API_KEY=<key> bun main.ts notes.txt anthropic/claude-sonnet-4
```

> **Tip — Running locally with Ollama:** Replace `provider: "openrouter"` with `provider: "openai"`, set `baseUrl: "http://localhost:11434/v1"`, pass any non-empty string for `apiKey` (e.g. `"local"`), and pass the pulled model tag as `<model-id>`. See [Models and providers](/docs/harness-kit/models/#openai-and-local-servers).

## What happened at runtime

1. `HarnessApplication.create` registered the five classes in an `@asenajs/ioc` container.
2. `app.start()` ran `HarnessWiring.check` and `FlowPlan` verification: it confirmed that `ReadLinesTool` is registered, that `TextFile` declares a permission, and that `SummaryHarness` lists `"files:read"`.
3. `workflow.run` opened a `Run` with the built-in `all` grant and stored `{ path, llm, log }` as run values for `@RunValue("path")`.
4. When the model called `read_lines`, the `Run` lazily constructed `TextFile` once, verified `files:read` against the grant, and cached the instance for the rest of the run.
5. After the model finished reading, `SummaryHarness` obtained a structured `Summary` matching `summaryOutput` (via `closingAnswer` or `finalizeRequest`), and `SummaryWorkflow.finish` returned `state.summary`.

## Where to go next

| Goal | Read |
| --- | --- |
| Learn all component kinds, DI rules, and startup checks | [Components and wiring](/docs/harness-kit/components/) |
| Restrict tools with permission groups and per-run hooks | [Runs and permissions](/docs/harness-kit/runs/) |
| Turn `SummaryWorkflow` into a strict CLI command with flags & exit codes | [Workflows, commands and the CLI](/docs/harness-kit/workflows/) |
| Collect notes incrementally or compact long sessions | [Notebooks, assignments and compaction](/docs/harness-kit/sessions/) |
| Run a harness across many jobs in parallel | [Parallel pools](/docs/harness-kit/pools/) |
| Test the workflow without calling a live model | [Testing](/docs/harness-kit/testing/) |
