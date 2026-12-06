---
title: Workflows, commands and the CLI
description: "Type-safe flow-step chains, nested workflows, CLI commands, strict argument parsing, exit codes and error handling."
---

A `@Workflow` executes a sequence of `@FlowStep` classes over a plain-object state, checking at compile time that every step receives the fields it reads. Add a `command` field to `@Workflow` and register it on a `@CLI` to expose it as a subcommand with strict flag parsing and explicit exit codes.

This guide turns the file summarizer from the [Quickstart](/docs/harness-kit/first-program/) into:

```sh
notes summarize --file notes.txt --model <model-id>
```

## 1. Flow steps (`@FlowStep`, `FlowStepBase`)

Each step reads the accumulated state and returns a plain object of new fields to merge into it. Use `After<typeof PreviousStep>` as the parameter type of the next step so TypeScript threads fields along the chain automatically.

```ts title="summarize-types.ts"
export interface SummarizeInput {
  readonly path: string;
  readonly model: string;
}

export type Env = Readonly<Record<string, string | undefined>>;
```

```ts title="ModelStep.ts"
import { Inject } from "@asenajs/ioc";
import { ExitCode, FlowStep, FlowStepBase, type HarnessLogger, type LlmAdapter } from "@kerpetensh/harness-kit";
import { AiSdkAdapter } from "@kerpetensh/harness-kit/ai-sdk";
import type { Env, SummarizeInput } from "./summarize-types";

@FlowStep({ name: "model", description: "Builds the model adapter from the model id and the API key." })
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
    const log: HarnessLogger = { debug: quiet, info: quiet, warn: (message) => this.command.report(message) };

    return { llm, log };
  }
}
```

```ts title="SummarizeStep.ts"
import { Inject } from "@asenajs/ioc";
import { type After, FlowStep, FlowStepBase } from "@kerpetensh/harness-kit";
import type { ModelStep } from "./ModelStep";
import { SummaryHarness } from "./SummaryHarness";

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
import { Inject } from "@asenajs/ioc";
import { type After, FlowStep, FlowStepBase, type KitInstances, KitNames } from "@kerpetensh/harness-kit";
import type { SummarizeStep } from "./SummarizeStep";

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

Key rules for flow steps:

- **Omit the return type on `execute`.** Let TypeScript infer the returned object shape so `After<typeof Step>` works. (Use `import type` when importing the previous step solely for `After<typeof ...>`.)
- **Return `{}` when adding no fields.**
- **No field collisions.** Adding a key that already exists in `state` is rejected at compile time.
- **Early exit:** `return this.end(result)` short-circuits remaining steps and `finish()`, returning `result` (whose type must match the workflow's `Result`).
- **Context accessors:** `this.run` gives the active `Run`, and `this.command` gives the running `CommandCall` (throws if used outside a CLI command).

## 2. Workflows (`@Workflow`, `WorkflowBase`)

```ts title="SummarizeCommand.ts"
import { type After, type CommandArgs, ExitCode, UsageError, Workflow, WorkflowBase } from "@kerpetensh/harness-kit";
import { ModelStep } from "./ModelStep";
import { PrintStep } from "./PrintStep";
import type { SummarizeInput } from "./summarize-types";
import { SummarizeStep } from "./SummarizeStep";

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

### Compile-time chain validation

`@Workflow` checks the `steps` tuple at compile time via `Chain`. Keep `steps` inline in the decorator (or declare it elsewhere with `as const`) so TypeScript preserves tuple order.

| Marker type | Meaning |
| --- | --- |
| `FlowStepNeedsMore<Step, Keys>` | A step requires fields that neither the workflow `Input` nor earlier steps provide. |
| `FlowStepAddsTwice<Step, Keys>` | A step returns a field key already present in the state. |
| `FlowStepEndsWithOtherResult<Step, Got, Expected>` | `this.end(...)` returned a type incompatible with the workflow's `Result`. |
| `NoStepAdds<MissingKeys>` | The declared final `State` on `WorkflowBase` requires keys that no step produced. |
| `StepsNeedTupleType` | `steps` widened to `PartClass[]` instead of a fixed tuple (`as const`). |

### Plain-object state & nesting workflows

- **Plain objects only:** Workflow inputs, step return values, and nested workflow results must be plain objects (`{}` or `Object.create(null)`). Passing or returning a class instance or array throws at runtime (a non-plain input throws before `rescue`).
- **Workflows as steps:** A `WorkflowBase` implements `execute(input)`, so you can list another workflow directly inside `steps`. Its inner state remains private, the outer workflow merges its plain-object result into the outer state, and the inner workflow joins the open `Run`.

### Execution lifecycle and hooks

When `workflow.run(input)` executes:

1. Opens a new `Run` (or joins the active `Run`). If opening, resolves `grant(input)` (using `group(input)`).
2. Verifies the grant against every harness the workflow reaches (`PermissionGroupError` on missing required permissions).
3. Calls `admit(input, grant, gaps)`.
4. Joins `input` keys into the run's values (`@RunValue`).
5. Builds any reached run components declaring `@OnFlowStart` and runs their `"run"` and `"workflow"` hooks.
6. For each step: prepares `@Use` dependencies (`run.prepare(step)`), runs `execute(state)`, and merges returned keys (or exits on `this.end`).
7. Calls `finish(finalState)`.

Any error in steps 1–7 is passed to `rescue(error, partialState)` (which rethrows by default).

| Hook on `WorkflowBase` | Purpose |
| --- | --- |
| `finish(state)` | Required. Builds the final `Result` from `State`. |
| `commandInput(args)` | Required for CLI commands. Converts parsed `CommandArgs` into `Input`. |
| `group(input)` | Returns the permission group name for a new run (`undefined` → `"all"`). |
| `grant(input)` | Low-level override to supply a custom `PermissionGrant` directly. |
| `admit(input, grant, gaps)` | Runs after grant validation; log or reject `OptionalGap`s here. |
| `rescue(error, state)` | Converts an error thrown during the run into a `Result` (e.g. an exit code). |

## 3. Commands and strict flag parsing

Add `command` to `@Workflow` to turn a workflow into a CLI command (`Result` must be `number`):

```ts
export interface CommandSpec {
  readonly name: string;
  readonly usage: string;
  readonly options: CommandOptions; // Record<string, { type: "string" | "boolean" }>
  readonly oneOf?: OneOfSpec;       // { flags: readonly string[], fallback: string, label: string }
  readonly actions?: readonly string[];
}
```

Arguments are parsed with Node/Bun's `parseArgs` in `strict: true, allowPositionals: false` mode (after consuming one leading action word if `actions` is defined):

| `CommandArgs` member | Behavior |
| --- | --- |
| `args.string(name)` | String flag value or `undefined`. |
| `args.boolean(name)` | Boolean flag presence (`boolean`). |
| `args.choice()` | Returns the selected `oneOf` flag or `fallback`; throws `UsageError` if more than one was passed. |
| `args.action` | Leading action word when `actions` is set (`undefined` otherwise). |
| `args.flags` | Raw `ParsedValues` record. |

### Mutually exclusive flags (`oneOf`)

```ts
command: {
  name: "echo",
  usage: "--text <text>",
  options: { text: { type: "string" } },
  oneOf: { flags: ["loud", "quiet"], fallback: "quiet", label: "volume" },
}
```

`oneOf` flags do not need entries in `options` (declaring the same name in both throws at decoration time), and `cli.usage` formats them automatically:

```text
demo echo --text <text> [--loud | --quiet]

echo volume: at most one of --loud, --quiet; --quiet when none is given
```

## 4. The CLI (`@CLI`, `CliBase`, `ExitCode`)

```ts title="NotesCli.ts"
import { CLI, CliBase } from "@kerpetensh/harness-kit";
import { SummarizeCommand } from "./SummarizeCommand";

@CLI({ name: "notes", version: "0.1.0", commands: [SummarizeCommand] })
export class NotesCli extends CliBase {}
```

```ts title="notes.ts"
import { ExitCode, HarnessApplication } from "@kerpetensh/harness-kit";
import { ModelStep } from "./ModelStep";
import { NotesCli } from "./NotesCli";
import { PrintStep } from "./PrintStep";
import { ReadLinesTool } from "./ReadLinesTool";
import { SummarizeCommand } from "./SummarizeCommand";
import { SummarizeStep } from "./SummarizeStep";
import { SummaryHarness } from "./SummaryHarness";
import { TextFile } from "./TextFile";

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
    const cli = await app.resolve(NotesCli);

    return await cli.run(argv);
  } finally {
    await app.stop();
  }
}

process.exit(await main(process.argv.slice(2)));
```

### `CommandCall` (`this.command`)

| Member | Behavior |
| --- | --- |
| `this.command.program` | CLI program name (`@CLI.name`). |
| `this.command.name` | Current command name (`command.name`). |
| `this.command.report(msg)` | Writes `<program> <command>: <msg>` to `io.err`. |
| `this.command.fail(code, msg)` | Calls `report(msg)` and returns `code`. |

### Exit codes (`ExitCode`)

`ExitCode.OK` is `0`, `ExitCode.FAILED` is `1`, and `ExitCode.USAGE` is `2`.

| Case | Exit code | Output |
| --- | --- | --- |
| `--help`, `-h`, `help`, `--version`, `-v` | `0` | Usage or version on `io.out` |
| Empty `argv` | `2` | Usage on `io.out` |
| Unknown command, invalid flags, or `UsageError` in `commandInput` | `2` | Error message + usage on `io.err` |
| Normal command completion / `this.end` / `rescue` | Command decides | From `finish`, `this.end`, or `rescue` |

Uncaught errors that are not handled by `rescue` propagate out of `cli.run(argv)` rather than being silently turned into an exit code. Handle expected user errors in steps with `return this.end(this.command.fail(ExitCode.USAGE, "..."))`, and unexpected runtime failures in `WorkflowBase.rescue()`.
