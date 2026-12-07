---
title: "Quickstart: a first program"
description: "Build a complete, runnable harness-kit program from scratch: capability, tool, harness, flow step, workflow and application entrypoint."
---

Build a runnable CLI script that reads a local file through a permission-gated tool and returns a one-sentence summary:

```sh
OPENROUTER_API_KEY=<key> bun main.ts notes.txt <model-id>
```

First, [install the packages](/docs/harness-kit/#install-and-peer-dependencies) and create [`tsconfig.json`](/docs/harness-kit/#typescript-and-bun-settings) in your project root.

## Architecture of the example

```text
main.ts
  └─▶ SummaryWorkflow (@Workflow) ── opens Run({ values: { path, llm, log } })
        └─▶ SummaryStep (@FlowStep)
              └─▶ SummaryHarness (@Harness, permissions: ["files:read"])
                    └─▶ ReadLinesTool (@Tool) ──@Use──▶ TextFile (@Capability, scope: "run")
```

## 1. Capability (`TextFile.ts`)

Capabilities are the only layer that touches files, HTTP, git, or subprocesses. Marking `scope: "run"` with `@RunValue("path")` locks each run to its own target file so the model cannot request arbitrary paths.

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

## 2. Schemas and types (`schemas.ts`, `types.ts`)

Define Zod schemas for tool inputs and the structured harness output.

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

## 3. Tool (`ReadLinesTool.ts`)

Tools inject capabilities with `@Use`. Arguments are validated against `input` before `execute` runs, and any `ToolError` message is returned directly to the model.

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

## 4. Harness (`SummaryHarness.ts`)

Binds system `instructions()`, initial `context()`, allowed `tools`, required `permissions`, and the structured `output` schema. At startup, the container verifies `"files:read"` matches `TextFile`.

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

## 5. Flow step (`SummaryStep.ts`)

Injects `SummaryHarness` via `@Inject` and runs it with explicit budgets. Omit the return type on `execute()` so TypeScript infers `{ summary: string }` for downstream steps.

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

## 6. Workflow (`SummaryWorkflow.ts`)

Type-checks the step chain at compile time and returns the final result from `finish()`.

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

## 7. Entrypoint (`main.ts`)

Registers components in `HarnessApplication.create()`, runs startup checks with `app.start()`, and executes the workflow.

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

:::tip[Running locally with Ollama]
Use `provider: "openai"`, `baseUrl: "http://localhost:11434/v1"`, any non-empty `apiKey` (e.g. `"local"`), and the pulled model tag. See [Models and providers](/docs/harness-kit/models/#openai-and-local-servers).
:::

## What happened at runtime

1. `HarnessApplication.create()` registered the five classes in `@asenajs/ioc`.
2. `app.start()` verified `ReadLinesTool`, `TextFile`'s permission, and `SummaryHarness.permissions`.
3. `workflow.run()` opened a `Run` (with the `"all"` grant) and stored `{ path, llm, log }` for `@RunValue`.
4. When the model called `read_lines`, the `Run` lazily built `TextFile`, verified `"files:read"`, and cached it for the run.
5. `SummaryHarness` parsed the structured `Summary`, and `SummaryWorkflow.finish()` returned `state.summary`.

## Next steps

- [Components and wiring](/docs/harness-kit/components/) — scopes, DI rules, and startup checks
- [Runs and permissions](/docs/harness-kit/runs/) — permission groups, optional uses, and lifecycle hooks
- [Workflows, commands and the CLI](/docs/harness-kit/workflows/) — turn `SummaryWorkflow` into a strict CLI subcommand
- [Notebooks, assignments and compaction](/docs/harness-kit/sessions/) — incremental notes and long-running sessions
- [Parallel pools](/docs/harness-kit/pools/) — bounded concurrency across many jobs
- [Testing](/docs/harness-kit/testing/) — deterministic tests without network calls
