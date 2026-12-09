---
title: Workflows, commands and the CLI
description: "Type-safe branching flows (flow, fragment, FlowWorkflowBase, FlowTree), linear flow-step chains, nested workflows, CLI commands, strict argument parsing, exit codes and error handling."
---

A `@Workflow` composes `@Service()` step classes or inline `.step(name, fn)` callbacks over a plain-object state and verifies field availability, branch joins, and result types at compile time. Use `flow()` with `FlowWorkflowBase` (or `protected override define()` on `WorkflowBase`) for branching and reusable fragments, or list a `steps` tuple directly on `WorkflowBase` for simple linear chains. Adding `command` and passing the class to `createCli(...)` exposes it as a strict CLI subcommand:

```sh
notes summarize --file notes.txt --model <model-id>
```

## 1. Flow steps (`@Service()`, `StepContext`)

Each step reads the accumulated state (or its own narrow `*Needs` interface) and returns new plain-object fields to merge in:

```ts title="ModelStep.ts"
import { Inject, Service } from "@asenajs/ioc";
import { ExitCode, type HarnessLogger, type LlmAdapter, type StepContext } from "@kerpetensh/harness-kit";
import { AiSdkAdapter } from "@kerpetensh/harness-kit/ai-sdk";
import type { Env, SummarizeInput } from "./summarize-types";

@Service()
export class ModelStep {
  @Inject("notes:env")
  private readonly env!: Env;

  public execute(state: SummarizeInput, context: StepContext) {
    const apiKey = this.env.OPENROUTER_API_KEY;

    if (apiKey === undefined) {
      return context.end(context.command.fail(ExitCode.USAGE, "OPENROUTER_API_KEY is not set"));
    }

    const llm: LlmAdapter = AiSdkAdapter.fromSettings({ provider: "openrouter", model: state.model, apiKey, zdr: false });
    const quiet = () => {};
    const log: HarnessLogger = { debug: quiet, info: quiet, warn: (msg) => context.command.report(msg) };

    return { llm, log };
  }
}
```

```ts title="SummarizeStep.ts"
@Service()
export class SummarizeStep {
  @Inject(SummaryHarness)
  private readonly harness!: SummaryHarness;

  public async execute(state: SummarizeNeeds) {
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
@Service()
export class PrintStep {
  @Inject(KitNames.IO)
  private readonly io!: KitInstances[KitNames.IO];

  public execute(state: PrintNeeds) {
    this.io.out(state.summary);

    return {};
  }
}
```

- **Omit the return type on `execute`:** TypeScript infers the returned object shape automatically (for linear chains, `After<typeof PreviousStep>` also threads state forward). Return `{}` when adding nothing.
- **Inline steps (`.step(name, fn)`):** Simple steps can also be passed directly inline to `flow(...).step("summarize", (state, context) => ...)` without creating a class.
- **Prefer narrow `*Needs` interfaces with `flow()`:** Declaring only the fields a step reads keeps steps decoupled across conditional branches and reusable fragments.
- **No field collisions:** Returning a key already in `state` is rejected at compile time (unless scoped under `{ as: "key" }`).
- **Early exit:** `return context.end(result)` skips remaining steps and `finish()`, returning `result` immediately.
- **Accessors:** `context.run` gives the active `Run`; `context.command` gives the `CommandCall` (throws outside a CLI command).

## 2. Branching flows (`flow`, `fragment`, `FlowWorkflowBase`)

Build modular, branching workflows with `flow<Input, Result>()`, extract shared sub-pipelines with `fragment<Needs, Result>(name)`, and bind the flow to a `FlowWorkflowBase`:

```ts title="summarize-utils.ts"
import { ExitCode, flow, fragment } from "@kerpetensh/harness-kit";
import { FormatStep, ModelStep, PrintStep, SaveStep, SummarizeStep } from "./steps";
import type { SummarizeInput } from "./summarize-types";

export function publishFragment() {
  return fragment<PublishNeeds, number>("publish")
    .step(FormatStep)
    .when("save enabled", (state) => state.save, (branch) => branch.step(SaveStep));
}

export function summarizeFlow() {
  return flow<SummarizeInput, number>()
    .step(ModelStep)
    .step(SummarizeStep)
    .whenHas("outputPath", (branch) => branch.use(publishFragment()))
    .match("format", {
      json: (branch) => branch.derive("rendered", (state) => ({ rendered: JSON.stringify(state.summary) })),
      text: (branch) => branch.derive("rendered", (state) => ({ rendered: state.summary })),
    })
    .step(PrintStep)
    .finish(() => ExitCode.OK);
}
```

```ts title="SummarizeCommand.ts"
import { type CommandArgs, FlowWorkflowBase, UsageError, Workflow } from "@kerpetensh/harness-kit";
import { summarizeFlow } from "./summarize-utils";
import type { SummarizeInput } from "./summarize-types";

@Workflow({
  name: "summarize",
  description: "Summarize a text file and optionally save the output.",
  flow: summarizeFlow(),
  command: {
    name: "summarize",
    usage: "--file <path> --model <model-id> [--output <path>] [--json]",
    options: { file: { type: "string" }, model: { type: "string" }, output: { type: "string" }, json: { type: "boolean" } },
  },
})
export class SummarizeCommand extends FlowWorkflowBase<ReturnType<typeof summarizeFlow>> {
  public override commandInput(args: CommandArgs): SummarizeInput {
    const path = args.string("file");
    const model = args.string("model");
    const outputPath = args.string("output");

    if (path === undefined) throw new UsageError("--file is required");
    if (model === undefined) throw new UsageError("--model is required");

    return {
      path,
      model,
      format: args.boolean("json") ? "json" : "text",
      save: outputPath !== undefined,
      ...(outputPath === undefined ? {} : { outputPath }),
    };
  }
}
```

Or define the flow directly inside `protected override define()` on `WorkflowBase` when the flow needs `@Inject` fields on the workflow class (and omit `@Service()` step classes by using inline `.step("name", (state, context) => ...)` callbacks).

- **State & optional narrowing:** Fields added inside `.when(...)` become optional downstream. Narrow them cleanly with `.whenHas(key | keys, ...)` or `.ifHas(key, { yes, no })`, or use reusable type-guard predicates via `condition(name, predicate)`.
- **Exhaustive branches:** Both `.ifElse(...)` / `.ifHas(...)` (when both `{ yes, no }` branches `.end(...)`) and `.match(...)` / `.choose(...)` (when every case `.end(...)`) return an `EndedFlow` and require no trailing `.finish()`.
- **Fatal run failures bypass recovery:** A failing `@Use` run component (`run.failure`) still aborts `.try(...)` and `.retry(...)` immediately without entering `catch` or retrying.

### FlowBuilder primitives

| Method / Helper | Behavior |
| --- | --- |
| `.step(Part, { input?, as? })` / `.step(name, fn)` | Appends a `@Service()` step class, nested `@Workflow` (with optional `{ input?, as? }`), or an inline `(state, context) => ...` callback. |
| `.derive(name, fn)` | Runs a sync/async `(state, context) => ...` transform and merges returned fields into state (rejects collisions). |
| `.when(name, pred, build)` / `.when(cond, build)` | Runs `build` when predicate holds; added fields become optional afterward. |
| `.whenHas(key \| keys, build)` | Runs `build` when `key` (or every key in tuple) is defined, narrowing those keys inside. |
| `.ifElse(name, pred, { yes, no })` / `.ifHas(key, { yes, no })` | Mutually exclusive branches merging shared keys and preserving non-shared keys as optional `?:` (or `EndedFlow` if both end). |
| `.match(key, cases)` / `.choose(selector \| name + pick, cases)` | Exhaustive literal-union dispatch over a state field or `selector(name, pick)`. |
| `.end(Part)` / `.end(name, fn)` | Terminates the current branch early with `Result`. |
| `.endWhen(...)` / `.endWhenHas(key, target)` | Conditionally ends the workflow early without altering outer state when skipped. |
| `.parallel(name, branches, { concurrency? })` / `.parallelScoped(...)` | Runs branches concurrently (flat-merging or scoping each under its key); refuses cross-branch collisions and ended branches. |
| `.loop(name, { max, init, while, body, next, as? })` | Bounded iterative fold saving `LoopOutcome<Acc>` (`{ value, iterations, stoppedBy: "condition" \| "max" }`). |
| `.forEach(name, { items, concurrency?, body, collect, as })` | Concurrent per-item sub-flow collecting outputs into `readonly Out[]` under `as`. |
| `.try(name, build, { when?, catch })` | Guards a sub-flow with typed fallback recovery (`when` filters errors). |
| `.retry(name, { attempts, backoffMs?, when? }, build)` | Retries transient failures up to `attempts` times with optional fixed `backoffMs`. |
| `fragment<Needs, Result>(name)` + `.use(frag, { input?, as? })` | Defines and splices a reusable named sub-flow, directly or with `{ input, as }` adaptation. |

### Inspecting workflows with `FlowTree`

`FlowTree` inspects any `@Workflow` class (`flow` or `steps`), runnable `FlowBuilder`, or `fragment` without booting the container:

```ts
import { FlowTree } from "@kerpetensh/harness-kit";

const tree = new FlowTree(SummarizeCommand);

tree.places();   // Every registered step / nested @Workflow with its nested branch path
tree.lines();    // Indented text lines
tree.print();    // Formatted printable tree
tree.mermaid();  // Mermaid flowchart TD diagram
```

<details>
<summary>Compile-time flow check markers</summary>

| Marker type | Meaning |
| --- | --- |
| `FlowMissingFields<Part, Keys>` | A step requires fields absent from `State`. |
| `StepNeedsOnEveryPath<Part, Keys>` | A step requires an optional field that was only added on a conditional path; narrow first. |
| `StepNeedsOtherType<Part, Keys>` | A field is present in `State` with an incompatible type. |
| `StepAddsDuplicateKeys<Part, Keys>` | A step or nested workflow adds keys already present in `State`; scope with `{ as }`. |
| `StepAlwaysEndsUseEnd<Part>` | A step whose `execute` always calls `context.end(...)` must be attached via `.end()` or `.endWhen()`. |
| `StepEndResultMismatch<Part, Expected>` | Early `context.end(...)` returns a type incompatible with the flow's `Result`. |
| `EndStepDoesNotAlwaysEnd<Part>` | A step passed to `.end(Step)` does not always return `context.end(...)`. |
| `DeriveAddsDuplicateKeys<Keys>` | `.derive(...)` returned a key already present in `State`. |
| `KeyAlreadyInState<Key>` | `{ as }` on `.step`, `.use`, `.loop`, or `.forEach` collides with an existing key. |
| `ConditionMissingFields<Name, Keys>` / `ConditionNeedsOnEveryPath` / `ConditionNeedsOtherType` | A `condition(...)` or `selector(...)` requires missing, unnarrowed, or mismatched fields. |
| `SelectorNeedsLiteralUnion<Name>` / `MatchNeedsLiteralUnion<Key>` | `.choose()` or `.match()` requires a finite string-literal union, not `string`. |
| `ExtraBranchError<Extra>` | `.match()` or `.choose()` defines a branch key outside the allowed literal union. |
| `ParallelBranchesCollide<Keys>` / `ParallelAddsDuplicateKeys<Keys>` / `ParallelBranchCannotEnd<Branch>` | Concurrent branches overwrite each other or outer `State`, or contain an unconditional `.end()`. |
| `FragmentMissingFields<Name, Keys>` / `FragmentNeedsOnEveryPath` / `FragmentNeedsOtherType` / `FragmentAddsDuplicateKeys` / `FragmentEndResultMismatch` | Spliced `fragment(...)` fails input, type, collision, or result checks at the `.use()` site. |
| `FlowInputMismatch<Actual, Expected>` / `FlowResultMismatch<Actual, Expected>` | `@Workflow({ flow })` does not match the `FlowWorkflowBase` or subclass `commandInput` / `rescue` types. |

</details>

## 3. Linear workflows (`steps`, `WorkflowBase`)

For straightforward sequential pipelines without branches, `@Workflow` accepts a `steps` tuple directly (keep `steps` inline or `as const`) with `WorkflowBase` and `After<typeof PreviousStep>`:

```ts title="LinearSummarizeCommand.ts"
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

  protected override finish(): number {
    return ExitCode.OK;
  }

  protected override rescue(error: unknown): number {
    return this.command.fail(ExitCode.FAILED, error instanceof Error ? error.message : String(error));
  }
}
```

- **Plain objects only:** Inputs, un-scoped step return values, and un-scoped nested workflow results must be plain objects (`{}` or `Object.create(null)`). Non-plain inputs throw before `rescue()`.
- **Nested workflows:** A `WorkflowBase` or `FlowWorkflowBase` implements `execute(input)` and can be listed directly in `steps` or passed to `.step(...)`, keeping inner state private and joining the open `Run`.
- **Uniform startup wiring:** `WorkflowRegistry` discovers every step across `steps`, branches, fragments, loops, and parallel nodes at container start and names the exact nested path on `WiringError`.

<details>
<summary>Linear Chain markers, execution lifecycle, and WorkflowBase hooks</summary>

| Marker type | Meaning |
| --- | --- |
| `FlowStepNeedsMore<Step, Keys>` | A step requires fields missing from `Input` and earlier steps. |
| `FlowStepAddsTwice<Step, Keys>` | A step adds a key already present in `state`. |
| `FlowStepEndsWithOtherResult<Step>` | `context.end(...)` does not match the workflow's `Result`. |
| `NoStepAdds<MissingKeys>` | Declared `State` on `WorkflowBase` requires keys no step produced. |
| `StepsNeedTupleType` | `steps` widened to `PartClass[]` instead of a tuple (`as const`). |

When `workflow.run(input)` runs:
1. Opens a new `Run` (resolving `grant(input)` via `group(input)`) or joins the active `Run`.
2. Checks `grant` against reached harnesses (`PermissionGroupError` if missing).
3. Calls `admit(input, grant, gaps)`.
4. Joins `input` keys into the `Run`'s values (read via `@Use(runKey)` or `run.get(runKey)`).
5. Calls `run.prepare(this)` to build the workflow's own `@Use` fields before step 1.
6. Executes the step list or AST nodes (`run.prepare(step)`, `step.execute(state, context)`) until completion or early `WorkflowEnd`. A run component is built, and its `@OnStart()` hook awaited, the first time a step or tool that takes it is made ready, not before the first step.
7. Calls `finish(finalState)` on normal completion (skipped when a step returns `context.end(...)`).

Any error in steps 1–7 goes to `rescue(error, partialState)` (which rethrows by default).

| Hook | Purpose |
| --- | --- |
| `define()` | Optional method on `WorkflowBase` to declare `flow()` directly on the workflow class instead of `@Workflow({ flow })`. |
| `finish(state)` | Must be implemented for `steps` workflows (throws otherwise); `FlowWorkflowBase` and `define()` workflows delegate to `.finish(...)`. |
| `commandInput(args)` | **Required for CLI.** Maps `CommandArgs` to `Input`. |
| `group(input)` | Selects permission group name (`undefined` → `"all"`). |
| `grant(input)` | Low-level override to return a custom `PermissionGrant`. |
| `admit(input, grant, gaps)` | Inspects `OptionalGap`s after grant validation. |
| `rescue(error, state)` | Converts a thrown error into `Result` (e.g. an exit code). |

</details>

## 4. Commands and the CLI (`createCli`, `ExitCode`)

Arguments parse via `parseArgs` with `strict: true, allowPositionals: false` (after consuming a required leading `action` word when `actions` is set). Use `oneOf` for mutually exclusive flags:

```ts
command: {
  name: "echo",
  usage: "--text <text>",
  options: { text: { type: "string" } },
  oneOf: { flags: ["loud", "quiet"], fallback: "quiet", label: "volume" },
}
```

Bind `@Workflow` commands or `PlainCliCommand` objects (`{ name, description, usage?, run }`) with `createCli(...)` and run via `cli.run(argv)`:

```ts title="notes.ts"
import { createCli, ExitCode, HarnessApplication } from "@kerpetensh/harness-kit";

async function main(argv: readonly string[]): Promise<number> {
  const app = await HarnessApplication.create({
    entries: [SummarizeCommand],
    instances: { "notes:env": process.env },
  });

  try {
    await app.start();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));

    return ExitCode.FAILED;
  }

  try {
    const cli = await createCli({
      name: "notes",
      version: "0.1.0",
      app,
      commands: [SummarizeCommand],
    });

    return await cli.run(argv);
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
| Normal completion / `context.end` / `rescue` | Command decides | From `finish`, `context.end`, or `rescue` |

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
- `this.command` in `WorkflowBase` hooks (or `context.command` inside flow steps — `CommandCall`): `program`, `name`, `report(msg)` (writes `<program> <command>: <msg>` to `io.err`), and `fail(code, msg)` (calls `report` and returns `code`).

</details>
