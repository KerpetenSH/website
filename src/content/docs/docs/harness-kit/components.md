---
title: Components and wiring
description: "All component kinds, scopes, dependency decorators (@Inject, @Use, @RunValue), HarnessApplication, startup checks and metadata inspection."
---

Every major part of a `harness-kit` program is a class marked with a decorator. You never instantiate components with `new` in application code — `HarnessApplication` builds program singletons at startup, and each `Run` builds run-scoped components lazily on demand.

> **Note:** Every kit decorator (`@Capability`, `@RunService`, `@Tool`, `@Harness`, `@FlowStep`, `@Workflow`, `@CLI`) already registers the class with `@asenajs/ioc`. **Never** stack `@Service()` on top of a kit decorator.

## Component kinds

| Kind | Decorator | Base class | Registered name | Scope |
| --- | --- | --- | --- | --- |
| Capability | `@Capability({ name, description, permission?, scope? })` | `CapabilityBase` (or `ProcessCapability`) | `capability:<name>` | Program (default) or Run (`scope: "run"`) |
| Service | `@Service(name)` (from `@asenajs/ioc`) | none | `<name>` | Program |
| Run service | `@RunService(name)` | none | `<name>` | Run |
| Tool | `@Tool({ name, description, input })` | none (`execute(input)`) | `tool:<name>` | Program |
| Harness | `@Harness({ name, tools, permissions })` | `HarnessBase` | `harness:<name>` | Program |
| Context | `@Context({ ...limits })` | `ContextBase` | *(not registered; built with `new`)* | Per call |
| Flow step | `@FlowStep({ name, description })` | `FlowStepBase` | `flow-step:<name>` | Program |
| Workflow | `@Workflow({ name, description, steps, command? })` | `WorkflowBase` | `workflow:<name>` | Program |
| CLI | `@CLI({ name, version, commands })` | `CliBase` | `cli:<name>` | Program |

Two rules enforced at class definition time:

- **Permission syntax:** A capability's `permission` (and every entry in a harness's `permissions`) must match `/^[a-z][a-z0-9-]*(?::[a-z][a-z0-9-]*)*$/` (lowercase segments separated by `:`, e.g. `files:read`, `github:write-comment`).
- **Capability inheritance:** A `@Capability` subclass extending another `@Capability` must declare the exact same `permission` (both `undefined` or the same string). Declaring a different one throws when the class is defined.

## Program scope vs. run scope

| Aspect | Program-scoped (singletons) | Run-scoped |
| --- | --- | --- |
| Built by | The IoC container at startup | Each `Run`, the first time a tool, step, or run component needs it |
| Lifetime | One instance shared across all concurrent runs | One instance per `Run`, garbage-collected when the run finishes |
| Mutable state | **Forbidden** — keep per-run state out of fields | Safe for caches, open resources, counters, and `@RunValue` reads |
| Includes | `@Service`, `@Capability` (default), `@Tool`, `@Harness`, `@FlowStep`, `@Workflow`, `@CLI` | `@Capability({ ..., scope: "run" })`, `@RunService` |

Choose `scope: "run"` for a capability whenever it caches data for a single run, holds a per-run resource, or reads workflow inputs with `@RunValue`.

## Taking dependencies (`@Inject`, `@Use`, `@RunValue`)

Classes receive dependencies through `readonly` non-initialized fields (`!`). Never assign default values to decorated fields.

| Decorator | Imported from | What it injects |
| --- | --- | --- |
| `@Inject(Class \| name)` | `@asenajs/ioc` | A program-scoped singleton or a named value from `instances`. |
| `@Use(Class, options?)` | `@kerpetensh/harness-kit` | A capability (either scope) or a `@RunService`, resolved in the active `Run`. Tools can pass `{ required: false }`. |
| `@RunValue(key)` | `@kerpetensh/harness-kit` | On run components only: reads `key` from the active run's values (the fields of the workflow input). |

### Dependency matrix

| Caller | Takes program singletons with | Takes capabilities (program scope) with | Takes run components (`scope: "run"` / `@RunService`) with |
| --- | --- | --- | --- |
| `@FlowStep` | `@Inject` | `@Inject` or `@Use` | `@Use` |
| `@Tool` | `@Inject` (only non-run services) | `@Use` (must declare `permission`) | `@Use` (must be `@Capability` with `permission`) |
| Run component | `@Inject` | `@Inject` or `@Use` | `@Use` |
| `@Service`, `@Harness`, `@Workflow`, `@CLI`, program-scope `@Capability` | `@Inject` | `@Inject` | **Cannot** |

These boundaries are strictly enforced:

1. **Run components cannot be `@Inject`ed or resolved from the container.** `RunGuard` rejects any resolution of a run-scoped component outside `Run`'s internal build scope, throwing an error that directs you to `@Use`.
2. **Tools can only `@Use` capabilities that declare a `permission`.** A tool cannot `@Use` a permissionless capability or a `@RunService`. If a tool needs per-run state, wrap that `@RunService` inside a `@Capability({ ..., scope: "run", permission: "..." })`.
3. **Read timing for `@Use`.** `@Use` fields only resolve during a tool call, inside a flow step's `execute()`, or inside a run component belonging to that run. Reading a `@Use` field outside an active `Run` throws and names the class and field.
4. **No `@Use` cycles.** Circular `@Use` chains between run components throw an error listing the cycle.
5. **Constructor timing.** Decorated fields (`@Inject`, `@Use`, `@RunValue`) are not populated during `constructor()` for `@Inject`, whereas `@Use` and `@RunValue` read from the active `Run` scope (available in constructors of run components built by a `Run`). Put singleton initialization that needs `@Inject` fields inside an `@OnStart()` method from `@asenajs/ioc`.

> **Note — Two things TypeScript does not check:** The compiler does not verify the field type of `@RunValue("key")` against your workflow input type, and it does not catch reading `@Inject` fields inside `constructor()`.

## Named values and kit instances

Values the container cannot construct itself — `process.env`, clocks, config objects — are passed via `instances` in `HarnessApplication.create` and injected by string key:

```ts
const app = await HarnessApplication.create({
  components: [/* ... */],
  instances: { "notes:env": process.env },
});
```

```ts
@Inject("notes:env")
private readonly env!: Readonly<Record<string, string | undefined>>;
```

Any non-`null`, non-`undefined` value may be registered under `instances`. The container never runs start/stop hooks on instances.

### Kit-provided instances (`KitNames`)

`harness-kit` registers two built-in instances configured through top-level `HarnessApplication.create` options (never pass them in `instances`):

| Key (`KitNames`) | Type (`KitInstances[Key]`) | `HarnessApplication` option | Purpose |
| --- | --- | --- | --- |
| `KitNames.IO` (`"harness-kit:io"`) | `Io` (`{ out(line), err(line) }`) | `io` | Output sink used by `CliBase` and `this.command`. |
| `KitNames.PERMISSION_GROUPS` (`"harness-kit:permission-groups"`) | `PermissionGroupSet` | `permissionGroups` | Program's named permission groups. |

Inject `KitNames.IO` whenever steps or services print user-facing output so tests can capture lines cleanly:

```ts
@Inject(KitNames.IO)
private readonly io!: KitInstances[KitNames.IO];
```

## `HarnessApplication`

`HarnessApplication` wraps `@asenajs/ioc` setup, registers the kit's four internal components (`HarnessApplication.PARTS`: `RunGuard`, `HarnessRegistry`, `WorkflowRegistry`, `CapabilityRegistry`), and runs startup validation.

```ts
export interface HarnessApplicationOptions {
  readonly components: readonly Class[];
  readonly io?: Io;
  readonly permissionGroups?: PermissionGroupSet;
  readonly instances?: Readonly<Record<string, unknown>>;
  readonly overrides?: Readonly<Record<string, object>>;
  readonly logger?: IocLogger;
}
```

| Option / Member | Behavior |
| --- | --- |
| `components` | Required, non-empty list of your program's decorated classes. Must not include `HarnessApplication.PARTS`. |
| `io` | Defaults to `console.log` / `console.error`. |
| `permissionGroups` | Defaults to `new PermissionGroupSet({})` (only built-in `all` group). |
| `instances` | Named plain values. Cannot use any key in `KitNames`. |
| `overrides` | Replaces any registered component name (useful for injecting test doubles). |
| `logger` | Optional `@asenajs/ioc` logger. |
| `HarnessApplication.create(options)` | Builds and wires the container without running `@OnStart` hooks yet. |
| `app.start()` | Runs all `@OnStart` hooks and startup wiring/CLI checks; unwraps `StartHookError.cause`. |
| `app.resolve(ClassOrName)` | Resolves a program-scoped singleton (throws if asked for a run component). |
| `app.stop()` | Runs stop hooks and returns the count of hooks that threw. |
| `app.container` | Underlying `@asenajs/ioc` `Container` instance (used when opening a `Run` manually). |

## Startup checks (`WiringError`)

During `app.start()`, `HarnessRegistry`, `WorkflowRegistry`, and `CliBase` verify the full component graph before any request or CLI command executes — even `--help` and `--version` fail fast if wiring is broken:

- Every `@Harness` lists in `permissions` every permission used by its tools (including optional `{ required: false }` uses) and **no** extra permissions that none of its tools use.
- Every harness lists only `@Tool` classes, with no duplicate tool names and no duplicate harness names.
- Every tool only `@Use`s `@Capability` classes that declare a `permission`.
- Every permission in `permissionGroups` is listed by at least one registered harness.
- Every tool listed by a harness, every step listed by a workflow, every command listed by a CLI, and every class referenced by `@Use` (transitively) is registered in the container.
- Every `@OnFlowStart` method lives on a run-scoped component.
- Every workflow in `@CLI({ commands })` declares a `command` spec, no two commands share a name, and no workflow belongs to two CLIs.

Errors in harnesses, tools, permissions, workflows, or flow steps throw `WiringError` (whose `.problems` array lists each issue). CLI configuration errors throw a plain `Error`.

## Inspecting specs and registries

Read decorator metadata at runtime with `capabilitySpec`, `toolSpec`, `harnessSpec`, `flowStepSpec`, `workflowSpec`, `cliSpec`, and `contextSpec`. Passing an undecorated class throws `UnmarkedClassError` (`capabilitySpec` walks prototypes via `SPECS.nearest` so test-double subclasses inherit specs).

Two kit singletons expose the started program's catalog (used by `kerpeten capabilities`):

| Registry | Member | Returns |
| --- | --- | --- |
| `CapabilityRegistry` | `.specs` | Sorted `readonly CapabilitySpec[]` across all registered capabilities without instantiating them. |
| `HarnessRegistry` | `.harnesses` | Sorted `readonly HarnessClass[]` across all registered harnesses. |

## Reserved base-class members

TypeScript `private` is erased at runtime. If a subclass defines a property or method with the same name as a `private` member on its base class, it silently shadows the base member at runtime and causes hard-to-read failures. Always run `tsc --noEmit` (`TS2415` catches clashes).

| Base class | Reserved `private` names (do not reuse) | Public / protected API |
| --- | --- | --- |
| `CapabilityBase` | *(none)* | `capabilityName` |
| `ProcessCapability` | `finish`, `text`, `spawn` | `MAX_RUN_MS`, `processSettings`, `collect`, `stream` |
| `FlowStepBase` | *(none)* | `spec`, `name`, `run`, `command`, `execute`, `end` |
| `WorkflowBase` | `container`, `permissionGroups`, `parts`, `program`, `chain` | `spec`, `name`, `command`, `finish`, `bind`, `expose`, `commandInput`, `run`, `execute`, `group`, `grant`, `admit`, `rescue` |
| `HarnessBase` | `tools`, `finalAnswer`, `finalOutput`, `finalRequest`, `noFinalAnswer`, `withNotes`, `resumable`, `contextWindow`, `handedOver`, `anew`, `chars`, `answered`, `takenKey`, `writtenKey`, `drive` | `spec`, `output`, `finalizeRequest`, `instructions`, `context`, `skippedToolCall`, `bind`, `toolbox`, `run`, `runWithNotes` |
| `ContextBase` | `nonce` | `spec`, `text`, `notes`, `sections`, `dataBlock` |
| `CliBase` | `container`, `commands` | `spec`, `io`, `bindCommands`, `usage`, `run` |
