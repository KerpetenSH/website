---
title: Workflows, commands and the CLI
description: "Type-safe flow-step chains, nested workflows, CLI commands, strict argument parsing, exit codes and error handling."
---

A `@Workflow` chains `@FlowStep` classes over a plain-object state and checks field availability at compile time. Add `command` to `@Workflow` and list it on `@CLI` to expose it as a strict CLI subcommand:

```sh
notes summarize --file notes.txt --model <model-id>
```

## 1. Flow steps (`@FlowStep`, `FlowStepBase`)

Each step reads the accumulated state and returns new fields to merge in. Thread types forward with `After<typeof PreviousStep>`.

```ts title="ModelStep.ts"
import { Inject } from "@asenajs/ioc";
import { ExitCode, FlowStep, FlowStepBase, type HarnessLogger, type LlmAdapter } from "@kerpetensh/harness-kit";
import { AiSdkAdapter } from "@kerpetensh/harness-kit/ai-sdk";
import type { Env, SummarizeInput } from "./summarize-types";

@FlowStep({ name: "model", description: "Builds the model adapter and logger." })
export class ModelStep extends FlowStepBase {
  @Inject("notes:env")
  private readonly env!: Env;

  public execute(state: SummarizeInput) {
    const apiKey = this.env.OPENROUTER_API_KEY;

    if (apiKey === undefined) {
      return this.end(this.command.fail(ExitCode.USAGE, "OPENROUTER_API_KEY is not set"));
    }

    const llm: LlmAdapter = AiSdkAdapter.fromSettings({ provider: "openrouter", model: state.model, apiKey, zdr: false });
    const quiet = () => {};
    const log: HarnessLogger = { debug: quiet, info: quiet, warn: (msg) => this.command.report(msg) };

    return { llm, log };
  }
}
```

```ts title="SummarizeStep.ts"
@FlowStep({ name: "summarize", description: "Has the model read the file and summarize it." })
export class SummarizeStep extends FlowStepBase {
  @Inject(SummaryHarness)
  private readonly harness!: SummaryHarness;

  public async execute(state: After<typeof ModelStep>) {
    const deadline = Date.now() + 60_000;
    const run = await this.harness.run(state.path, {
      llm: state.llm,
      limits: { maxToolCalls: 10, stepDeadline: deadline, finalizeDeadline: deadline + 30_000 },
      now: Date.now,
      log: state.log,
    });

    if (run.value === undefined) throw new Error(`the model gave no summary: ${run.error ?? run.partialReason}`);

    return { summary: run.value.summary };
  }
}
```

```ts title="PrintStep.ts"
@FlowStep({ name: "print", description: "Prints the summary." })
export class PrintStep extends FlowStepBase {
  @Inject(KitNames.IO)
  private readonly io!: KitInstances[KitNames.IO];

  public execute(state: After<typeof SummarizeStep>) {
    this.io.out(state.summary);

    return {};
  }
}
```

- **Omit the return type on `execute`:** TypeScript must infer the returned object shape for `After<typeof Step>` (use `import type` for the previous step). Return `{}` when adding nothing.
- **No field collisions:** Returning a key already in `state` is rejected at compile time.
- **Early exit:** `return this.end(result)` skips remaining steps and `finish()`, returning `result` immediately.
- **Accessors:** `this.run` gives the active `Run`; `this.command` gives the `CommandCall` (throws outside a CLI command).

## 2. Workflows (`@Workflow`, `WorkflowBase`)

`@Workflow` checks the `steps` tuple at compile time (keep `steps` inline or `as const`). Adding `command` exposes it as a CLI subcommand returning an exit code (`number`).

```ts title="SummarizeCommand.ts"
@Workflow({
  name: "summarize",
  description: "Summarize a text file in one sentence.",
  steps: [ModelStep, SummarizeStep, PrintStep],
  command: {
    name: "summarize",
    usage: "--file <path> --model <model-id>",
    options: { file: { type: "string" }, model: { type: "string" } },
  },
})
export class SummarizeCommand extends WorkflowBase<SummarizeInput, After<typeof PrintStep>, number> {
  public override commandInput(args: CommandArgs): SummarizeInput {
    const path = args.string("file");
    const model = args.string("model");

    if (path === undefined) throw new UsageError("--file is required");
    if (model === undefined) throw new UsageError("--model is required");

    return { path, model };
  }

  protected finish(): number {
    return ExitCode.OK;
  }

  protected override rescue(error: unknown): number {
    return this.command.fail(ExitCode.FAILED, error instanceof Error ? error.message : String(error));
  }
}
```

- **Plain objects only:** Inputs, step return values, and nested workflow results must be plain objects (`{}` or `Object.create(null)`). Non-plain inputs throw before `rescue()`.
- **Nested workflows:** A `WorkflowBase` implements `execute(input)` and can be listed directly in another workflow's `steps`, keeping inner state private and joining the open `Run`.

<details>
<summary>Compile-time Chain markers, execution lifecycle, and WorkflowBase hooks</summary>

| Marker type | Meaning |
| --- | --- |
| `FlowStepNeedsMore<Step, Keys>` | A step requires fields missing from `Input` and earlier steps. |
| `FlowStepAddsTwice<Step, Keys>` | A step adds a key already present in `state`. |
| `FlowStepEndsWithOtherResult<Step, Got, Expected>` | `this.end(...)` does not match the workflow's `Result`. |
| `NoStepAdds<MissingKeys>` | Declared `State` on `WorkflowBase` requires keys no step produced. |
| `StepsNeedTupleType` | `steps` widened to `PartClass[]` instead of a tuple (`as const`). |

When `workflow.run(input)` runs:
1. Opens a new `Run` (resolving `grant(input)` via `group(input)`) or joins the active `Run`.
2. Checks `grant` against reached harnesses (`PermissionGroupError` if missing).
3. Calls `admit(input, grant, gaps)`.
4. Joins `input` keys into `@RunValue` values.
5. Builds reached `@OnFlowStart` run components and runs `"run"` / `"workflow"` hooks.
6. Calls `run.prepare(step)`, `step.execute(state)`, and merges returned fields until completion or `this.end`.
7. Calls `finish(finalState)`.

Any error in steps 1–7 goes to `rescue(error, partialState)` (which rethrows by default).

| Hook | Purpose |
| --- | --- |
| `finish(state)` | **Required.** Builds `Result` from final `State`. |
| `commandInput(args)` | **Required for CLI.** Maps `CommandArgs` to `Input`. |
| `group(input)` | Selects permission group name (`undefined` → `"all"`). |
| `grant(input)` | Low-level override to return a custom `PermissionGrant`. |
| `admit(input, grant, gaps)` | Inspects `OptionalGap`s after grant validation. |
| `rescue(error, state)` | Converts a thrown error into `Result` (e.g. an exit code). |

</details>

## 3. Commands and the CLI (`@CLI`, `CliBase`, `ExitCode`)

Arguments parse via `parseArgs` with `strict: true, allowPositionals: false` (after consuming an optional leading `action` word). Use `oneOf` for mutually exclusive flags:

```ts
command: {
  name: "echo",
  usage: "--text <text>",
  options: { text: { type: "string" } },
  oneOf: { flags: ["loud", "quiet"], fallback: "quiet", label: "volume" },
}
```

Bind commands on `@CLI` and run via `cli.run(argv)`:

```ts title="NotesCli.ts"
@CLI({ name: "notes", version: "0.1.0", commands: [SummarizeCommand] })
export class NotesCli extends CliBase {}
```

```ts title="notes.ts"
async function main(argv: readonly string[]): Promise<number> {
  const app = await HarnessApplication.create({
    components: [NotesCli, SummarizeCommand, ModelStep, SummarizeStep, PrintStep, SummaryHarness, ReadLinesTool, TextFile],
    instances: { "notes:env": process.env },
  });

  try {
    await app.start();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));

    return ExitCode.FAILED;
  }

  try {
    return await (await app.resolve(NotesCli)).run(argv);
  } finally {
    await app.stop();
  }
}

process.exit(await main(process.argv.slice(2)));
```

### Exit codes (`ExitCode`)

`ExitCode.OK` (`0`), `ExitCode.FAILED` (`1`), `ExitCode.USAGE` (`2`):

| Case | Exit code | Output |
| --- | --- | --- |
| `--help`, `-h`, `help`, `--version`, `-v` | `0` | Usage or version on `io.out` |
| Empty `argv` | `2` | Usage on `io.out` |
| Unknown command, invalid flags, or `UsageError` | `2` | Error + usage on `io.err` |
| Normal completion / `this.end` / `rescue` | Command decides | From `finish`, `this.end`, or `rescue` |

Uncaught errors not handled by `rescue` propagate out of `cli.run(argv)`.

<details>
<summary>CommandSpec, CommandArgs, and CommandCall reference</summary>

```ts
export interface CommandSpec {
  readonly name: string;
  readonly usage: string;
  readonly options: CommandOptions; // Record<string, { type: "string" | "boolean" }>
  readonly oneOf?: OneOfSpec;       // { flags: readonly string[], fallback: string, label: string }
  readonly actions?: readonly string[];
}
```

- `oneOf` flags do not need entries in `options` (duplicating them throws at decoration time).
- `CommandArgs`: `args.string(name)`, `args.boolean(name)`, `args.choice()` (returns selected `oneOf` flag or `fallback`, throws `UsageError` on >1), `args.action`, `args.flags`.
- `this.command` (`CommandCall`): `program`, `name`, `report(msg)` (writes `<program> <command>: <msg>` to `io.err`), and `fail(code, msg)` (calls `report` and returns `code`).

</details>
