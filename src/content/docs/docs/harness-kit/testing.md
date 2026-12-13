---
title: Testing
description: "Test CLIs, workflows, harnesses, notebooks, tools and run components deterministically with captured Io, test Runs, ScriptedLlm and MockLanguageModelV4."
---

`harness-kit` requires no mocking library or special `/testing` subpath. Swap `io`, `instances`, and `overrides` on `HarnessApplication`, use `new Run(grant, { test: true }).give(...)` for standalone runs, and drive models with `LlmAdapter` or `MockLanguageModelV4`.

Run `bun test` from the directory containing `tsconfig.json`.

## Choosing a test level

| Target | Setup |
| --- | --- |
| Full CLI (`argv` → stdout/stderr + exit code) | `HarnessApplication.create({ io, instances, overrides })` + `createCli(...)` + `cli.run(argv)` |
| Full workflow | `HarnessApplication.create(...)` + `workflow.run(input)` with `ScriptedLlm` |
| Workflow structure (`places`, `print`, `mermaid`) | `new FlowTree(MyWorkflow)` (works without starting the container) |
| Harness (`run` or `runWithNotes`) | `new Run(grant, { test: true }).give(Capability, double)` |
| Single tool / permission denial | `new Run(grant, { test: true })` + `harness.toolbox(run).execute(name, input)` |
| Run component or flow step | `HarnessApplication` + `new Run(grant, { container: app.container, test: true, values })` |
| Real `AiSdkAdapter` formatting / compaction | `new AiSdkAdapter({ model: new MockLanguageModelV4(...), ... })` |

## 1. Testing a CLI command

Capture `io` and pass a fake `env` in `instances`:

```ts title="cli.test.ts"
import { expect, test } from "bun:test";
import { createCli, ExitCode, HarnessApplication } from "@kerpetensh/harness-kit";
import { SummarizeCommand } from "./SummarizeCommand";

test("summarize without a key is a usage error", async () => {
  const out: string[] = [];
  const err: string[] = [];

  const app = await HarnessApplication.create({
    entries: [SummarizeCommand],
    io: { out: (line) => out.push(line), err: (line) => err.push(line) },
    instances: { "notes:env": {} },
  });

  await app.start();

  try {
    const cli = await createCli({ name: "notes", version: "0.1.0", app, commands: [SummarizeCommand] });
    const code = await cli.run(["summarize", "--file", "notes.txt", "--model", "some-model"]);

    expect(code).toBe(ExitCode.USAGE);
    expect(err).toEqual(["notes summarize: OPENROUTER_API_KEY is not set"]);
    expect(out).toEqual([]);
  } finally {
    await app.stop();
  }
});
```

## 2. Writing a `ScriptedLlm`

Implement `LlmAdapter` directly for fast tests with zero AI SDK imports:

```ts title="ScriptedLlm.ts"
import type { LlmAdapter, LlmSession, LlmToolCall, LlmToolResult } from "@kerpetensh/harness-kit";

export class ScriptedLlm implements LlmAdapter {
  public readonly provider = "fake";
  public readonly model = "scripted";
  public readonly results: LlmToolResult[] = [];

  public constructor(private readonly calls: readonly LlmToolCall[], private readonly answer: unknown) {}

  public start(): LlmSession {
    return {
      runTools: async (hooks) => {
        for (const call of this.calls) this.results.push(await hooks.runTool(call));

        return { ok: true, steps: 1 };
      },
      finalize: async (_request, output) => ({ ok: true, value: output.parse(this.answer), usage: [] }),
      closingAnswer: async () => undefined,
    };
  }
}
```

`closingAnswer` is always required (`undefined` falls back to `finalize`). Add `send`, `summarize`, `restart`, and `recent` when testing `assignments` or `contextWindow`.

## 3. Testing a harness (`run` and `runWithNotes`)

Supply fake capabilities directly with `run.give(Class, instance)`:

```ts
const everything = new PermissionGroupSet({}).grant(PermissionGroupSet.ALL);
const quiet = () => {};
const log = { debug: quiet, info: quiet, warn: quiet };

test("harness reads file and returns summary", async () => {
  const run = new Run(everything, { test: true }).give(TextFile, new FixedFile());
  const llm = new ScriptedLlm([{ id: "call-1", name: "read_lines", input: { from: 1, count: 2 } }], { summary: "Two lines." });

  const result = await new SummaryHarness().run("notes.txt", {
    llm,
    run,
    limits: { maxToolCalls: 5, stepDeadline: Date.now() + 5_000, finalizeDeadline: Date.now() + 10_000 },
    now: Date.now,
    log,
  });

  expect(result.value).toEqual({ summary: "Two lines." });
  expect(result.toolCalls).toBe(1);
});

test("harness writes notes into notebook", async () => {
  const run = new Run(everything, { test: true }).give(TextFile, new FixedFile());
  const notebook = new Notebook({ entry: findingSchema, holds: "one finding" });
  const llm = new ScriptedLlm([{ id: "call-1", name: Notebook.WRITE, input: { key: "f1", value: { line: 1, title: "Bug" } } }], undefined);

  const result = await new ReviewHarness().runWithNotes(
    "notes.txt",
    { llm, run, limits: { maxToolCalls: 5, stepDeadline: Date.now() + 5_000, finalizeDeadline: Date.now() + 5_000 }, now: Date.now, log },
    notebook,
  );

  expect(result.value).toEqual([{ line: 1, title: "Bug" }]);
  expect(result.toolCalls).toBe(0); // notebook calls do not count against maxToolCalls
});
```

:::note
If you construct a fake `HarnessRun` manually in a flow-step test, include `assignments: []` and `compactions: 0`.
:::

## 4. Testing a single tool and permission denial

```ts
test("read_lines validates input and enforces permissions", async () => {
  const run = new Run(everything, { test: true }).give(TextFile, new FixedFile());
  const toolbox = new SummaryHarness().toolbox(run);

  expect(await toolbox.execute("read_lines", { from: 1, count: 2 })).toEqual({ ok: true, output: "one\ntwo" });
  expect(await toolbox.execute("read_lines", { from: 0, count: 2 })).toMatchObject({ ok: false });

  const deniedRun = new Run({ group: "none", every: false, permissions: [] }, { test: true });
  expect(await new SummaryHarness().toolbox(deniedRun).execute("read_lines", { from: 1, count: 2 })).toMatchObject({
    ok: false,
  });
});
```

## 5. Container doubles

Swap a capability across an entire `HarnessApplication` with `overrides: [override(TargetClass, double)]` (or use explicit `components: [...]` substituting a subclass with the **exact same `@Capability` name and `permission`**):

```ts title="overrides.ts"
import { HarnessApplication, override } from "@kerpetensh/harness-kit";
import { SummarizeCommand } from "./SummarizeCommand";
import { TextFile } from "./TextFile";

const app = await HarnessApplication.create({
  entries: [SummarizeCommand],
  instances: { "notes:env": {} },
  overrides: [override(TextFile, { lines: async () => ["one", "two"] })],
});
```

```ts title="FixedFile.ts"
import { Capability } from "@kerpetensh/harness-kit";
import { TextFile } from "./TextFile";

// Registered via explicit components: [...] omitting TextFile
@Capability({ name: "text-file", description: "Fixed test lines.", permission: "files:read", scope: "run" })
export class FixedFile extends TextFile {
  public override lines(): Promise<string[]> {
    return Promise.resolve(["one", "two"]);
  }
}
```

<details>
<summary>Testing run components and flow steps in isolation (run.ready / run.prepare)</summary>

Build the application from [Workflows, commands and the CLI](/docs/harness-kit/workflows/)'s `SummarizeCommand`, start it, and pass `container: app.container` and `values` to `new Run(...)`:

```ts
import { HarnessApplication, override, Run, RunScope } from "@kerpetensh/harness-kit";
import { SummarizeCommand } from "./SummarizeCommand";
import { SummarizeStep } from "./steps";
import { TextFile } from "./TextFile";

const app = await HarnessApplication.create({
  entries: [SummarizeCommand],
  instances: { "notes:env": {} },
  overrides: [override(TextFile, { lines: async () => ["one", "two"] })],
});

await app.start();

try {
  const run = new Run(everything, { container: app.container, test: true, values: { path: "unused.txt" } });
  await run.ready(TextFile);

  const step = await app.resolve(SummarizeStep);
  await run.prepare(step);
  const added = await RunScope.enter(run, () => step.execute({ path: "unused.txt", llm, log }));
} finally {
  await app.stop();
}
```

</details>

## 6. Testing with `MockLanguageModelV4`

Wrap `MockLanguageModelV4` from `ai/test` to test `AiSdkAdapter` cache marks, tool loops, and compaction offline:

```ts
import { AiSdkAdapter } from "@kerpetensh/harness-kit/ai-sdk";
import { MockLanguageModelV4 } from "ai/test";

const model = new MockLanguageModelV4({
  provider: "test",
  modelId: "scripted",
  doGenerate: async () => ({
    content: [{ type: "text", text: JSON.stringify({ summary: "From the mock." }) }],
    finishReason: { unified: "stop", raw: undefined },
    usage: {
      inputTokens: { total: 1, noCache: undefined, cacheRead: undefined, cacheWrite: undefined },
      outputTokens: { total: 1, text: undefined, reasoning: undefined },
    },
    warnings: [],
  }),
});

const llm = new AiSdkAdapter({ model, provider: "anthropic", modelId: "scripted", maxRetries: 0 });
```

Return `{ type: "tool-call", toolCallId, toolName, input: JSON.stringify(...) }` with `finishReason: { unified: "tool-calls", raw: undefined }` to simulate tool calls.
