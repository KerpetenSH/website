---
title: Testing
description: "Test CLIs, workflows, harnesses, notebooks, tools and run components deterministically with captured Io, test Runs, ScriptedLlm and MockLanguageModelV4."
---

`harness-kit` needs no external mocking framework or dedicated `/testing` subpath. Applications accept swappable `io`, `instances`, and `overrides`; `Run` supports `{ test: true }` with `.give(...)`; and models implement a small `LlmAdapter` interface (or wrap AI SDK's `MockLanguageModelV4`).

All examples below use `bun test` and assume you run from the directory containing `tsconfig.json`.

## Choosing a test level

| Target | Setup |
| --- | --- |
| Full CLI command (`argv` → stdout/stderr + exit code) | `HarnessApplication.create({ io, instances, overrides })` + `cli.run(argv)` |
| Full workflow | `HarnessApplication.create(...)` + `workflow.run(input)` with a scripted `LlmAdapter` |
| Harness (`run` or `runWithNotes`) | `new Run(grant, { test: true }).give(Capability, double)` + `harness.run(...)` |
| Single tool or permission denial | `new Run(grant, { test: true })` + `harness.toolbox(run).execute(name, input)` |
| Run component or flow step in isolation | `HarnessApplication` + `Run({ container: app.container, test: true, values })` |
| Real `AiSdkAdapter` formatting, cache marks, or compaction | `new AiSdkAdapter({ model: new MockLanguageModelV4(...), ... })` |

## 1. Testing a CLI command

Capture `io` and inject a test `env` via `instances` so commands never touch `console` or real environment variables:

```ts title="cli.test.ts"
import { expect, test } from "bun:test";
import { ExitCode, HarnessApplication } from "@kerpetensh/harness-kit";

test("summarize without a key is a usage error", async () => {
  const out: string[] = [];
  const err: string[] = [];

  const app = await HarnessApplication.create({
    components: [NotesCli, SummarizeCommand, ModelStep, SummarizeStep, PrintStep, SummaryHarness, ReadLinesTool, TextFile],
    io: { out: (line) => out.push(line), err: (line) => err.push(line) },
    instances: { "notes:env": {} },
  });

  await app.start();

  try {
    const cli = await app.resolve(NotesCli);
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

Implement `LlmAdapter` directly when you want zero AI SDK dependencies in a test:

```ts title="ScriptedLlm.ts"
import type { LlmAdapter, LlmSession, LlmToolCall, LlmToolResult } from "@kerpetensh/harness-kit";

export class ScriptedLlm implements LlmAdapter {
  public readonly provider = "fake";
  public readonly model = "scripted";
  public readonly results: LlmToolResult[] = [];
  private readonly calls: readonly LlmToolCall[];
  private readonly answer: unknown;

  public constructor(calls: readonly LlmToolCall[], answer: unknown) {
    this.calls = calls;
    this.answer = answer;
  }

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

- `closingAnswer` is required on every `LlmSession` (returning `undefined` delegates to `finalize`).
- If you test `assignments` or `contextWindow`, also implement `send`, `summarize`, `restart`, and `recent` on the returned `LlmSession`.

## 3. Testing a harness (`run` and `runWithNotes`)

Open a standalone run with `{ test: true }` and attach fake capabilities using `run.give(Class, instance)`:

```ts
const everything = new PermissionGroupSet({}).grant(PermissionGroupSet.ALL);
const quiet = () => {};
const log = { debug: quiet, info: quiet, warn: quiet };

test("the harness reads the file and returns the summary", async () => {
  const run = new Run(everything, { test: true }).give(TextFile, new FixedFile());

  const llm = new ScriptedLlm(
    [{ id: "call-1", name: "read_lines", input: { from: 1, count: 2 } }],
    { summary: "Two lines." },
  );

  const result = await new SummaryHarness().run("notes.txt", {
    llm,
    run,
    limits: { maxToolCalls: 5, stepDeadline: Date.now() + 5_000, finalizeDeadline: Date.now() + 10_000 },
    now: Date.now,
    log,
  });

  expect(result.value).toEqual({ summary: "Two lines." });
  expect(result.partialReason).toBeUndefined();
  expect(result.toolCalls).toBe(1);
  expect(llm.results[0]?.output).toBe("one\ntwo");
});
```

To test a `runWithNotes` harness, pass a `Notebook` and drive `write_note` calls from `ScriptedLlm` (or `MockLanguageModelV4`):

```ts
test("the harness writes notes into the notebook", async () => {
  const run = new Run(everything, { test: true }).give(TextFile, new FixedFile());
  const notebook = new Notebook({ entry: findingSchema, holds: "one finding" });

  const llm = new ScriptedLlm(
    [{ id: "call-1", name: Notebook.WRITE, input: { key: "f1", note: { line: 1, title: "Bug" } } }],
    undefined,
  );

  const result = await new ReviewHarness().runWithNotes(
    "notes.txt",
    { llm, run, limits: { maxToolCalls: 5, stepDeadline: Date.now() + 5_000, finalizeDeadline: Date.now() + 5_000 }, now: Date.now, log },
    notebook,
  );

  expect(result.value).toEqual([{ line: 1, title: "Bug" }]);
  expect(result.toolCalls).toBe(0); // notebook calls do not consume maxToolCalls
});
```

- `run.give(Class, instance)` supplies a ready instance directly without resolving `@Use` dependencies or running `@OnFlowStart` hooks on that instance.
- Without a `container` in `RunSetup`, any `@Use` not supplied via `.give(...)` throws an error naming the missing class.

> **Note:** If you construct a fake `HarnessRun` object by hand in a flow-step test, remember to include `assignments: []` and `compactions: 0` (added alongside multi-assignment and compaction support).

## 4. Testing a single tool and permission denial

Use `harness.toolbox(run).execute(name, input)` to invoke tool validation, permission checks, and execution directly:

```ts
test("read_lines returns lines and rejects invalid input", async () => {
  const run = new Run(everything, { test: true }).give(TextFile, new FixedFile());
  const toolbox = new SummaryHarness().toolbox(run);

  expect(await toolbox.execute("read_lines", { from: 1, count: 2 })).toEqual({ ok: true, output: "one\ntwo" });
  expect(await toolbox.execute("read_lines", { from: 0, count: 2 })).toMatchObject({ ok: false });
});

test("read_lines fails when the grant lacks files:read", async () => {
  const run = new Run({ group: "none", every: false, permissions: [] }, { test: true });
  const outcome = await new SummaryHarness().toolbox(run).execute("read_lines", { from: 1, count: 2 });

  expect(outcome).toEqual({
    ok: false,
    error: 'read_lines failed: ReadLinesTool.file needs the capability text-file, which the permission group "none" does not give',
  });
});
```

## 5. Container doubles

For workflow tests, swap a capability across the whole container by registering a subclass under the **exact same `@Capability` name and `permission`**, or by passing `overrides` to `HarnessApplication.create`:

```ts title="FixedFile.ts"
import { Capability } from "@kerpetensh/harness-kit";
import { TextFile } from "./TextFile";

@Capability({
  name: "text-file",
  description: "A text file with two fixed lines.",
  permission: "files:read",
  scope: "run",
})
export class FixedFile extends TextFile {
  public override lines(): Promise<string[]> {
    return Promise.resolve(["one", "two"]);
  }
}
```

```ts
test("workflow resolves FixedFile in place of TextFile", async () => {
  const app = await HarnessApplication.create({
    components: [FixedFile, ReadLinesTool, SummaryHarness, SummaryStep, SummaryWorkflow],
  });

  await app.start();

  try {
    const llm = new ScriptedLlm(
      [{ id: "call-1", name: "read_lines", input: { from: 1, count: 2 } }],
      { summary: "Two lines." },
    );

    const workflow = await app.resolve(SummaryWorkflow);

    expect(await workflow.run({ path: "unused.txt", llm, log })).toBe("Two lines.");
    expect(llm.results[0]?.output).toBe("one\ntwo");
  } finally {
    await app.stop();
  }
});
```

`ReadLinesTool` still declares `@Use(TextFile)`, and `Run` constructs `FixedFile` because `FixedFile` owns `"capability:text-file"`.

## 6. Testing run components and flow steps

Pass `container: app.container` and `values` to `Run` to test run components and individual flow steps with full `@Inject`, `@Use`, `@RunValue`, and `@OnStart` support:

```ts
test("run.ready builds run components and run.prepare prepares a step", async () => {
  const app = await HarnessApplication.create({
    components: [FixedFile, ReadLinesTool, SummaryHarness, SummaryStep, SummaryWorkflow],
  });

  await app.start();

  try {
    const run = new Run(everything, { container: app.container, test: true, values: { path: "unused.txt" } });
    const file = await run.ready(TextFile);

    expect(await file.lines(1, 2)).toEqual(["one", "two"]);

    const step = await app.resolve(SummaryStep);
    const llm = new ScriptedLlm([], { summary: "Nothing read." });

    await run.prepare(step);
    const added = await RunScope.enter(run, () => step.execute({ path: "unused.txt", llm, log }));

    expect(added).toEqual({ summary: "Nothing read." });
  } finally {
    await app.stop();
  }
});
```

## 7. Testing with `MockLanguageModelV4`

To test `AiSdkAdapter` end-to-end (schema checks, prompt-cache breakpoints, tool loops, compaction) without hitting the network, wrap `MockLanguageModelV4` from `ai/test`:

```ts
import { expect, test } from "bun:test";
import { HarnessApplication, PermissionGroupSet, Run } from "@kerpetensh/harness-kit";
import { AiSdkAdapter } from "@kerpetensh/harness-kit/ai-sdk";
import { MockLanguageModelV4 } from "ai/test";

test("AiSdkAdapter runs with MockLanguageModelV4", async () => {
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
  const run = new Run(everything, { test: true }).give(TextFile, new FixedFile());

  const result = await new SummaryHarness().run("notes.txt", {
    llm,
    run,
    limits: { stepDeadline: Date.now() + 5_000, finalizeDeadline: Date.now() + 10_000 },
    now: Date.now,
    log,
  });

  expect(result.value).toEqual({ summary: "From the mock." });
  expect(model.doGenerateCalls.length).toBe(2);
});
```

- Return `{ type: "tool-call", toolCallId, toolName, input: JSON.stringify(...) }` parts with `finishReason: { unified: "tool-calls", raw: undefined }` to simulate tool calls.
- Because `MockLanguageModelV4`'s shape belongs to `ai`, check `node_modules/ai` types whenever upgrading `ai`.
