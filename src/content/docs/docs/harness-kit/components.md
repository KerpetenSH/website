---
title: Components and wiring
description: "All component kinds, scopes, dependency decorators (@Inject, @Use, @RunValue), HarnessApplication, startup checks and metadata inspection."
---

Every major part of a `harness-kit` program is a decorated class managed by `HarnessApplication`. Never instantiate components with `new` in application code — singletons are built at startup, and run components are built lazily per `Run`.

:::caution
Kit decorators (`@Capability`, `@RunService`, `@Tool`, `@Harness`, `@FlowStep`, `@Workflow`, `@CLI`) already register the class with `@asenajs/ioc`. **Never** stack `@Service()` on top of them.
:::

## Component kinds

| Kind | Decorator | Base class | Registered name | Scope |
| --- | --- | --- | --- | --- |
| Capability | `@Capability({ name, description, permission?, scope? })` | `CapabilityBase` / `ProcessCapability` | `capability:<name>` | Program or `"run"` |
| Service | `@Service(name)` (`@asenajs/ioc`) | *(none)* | `<name>` | Program |
| Run service | `@RunService(name)` | *(none)* | `<name>` | Run |
| Tool | `@Tool({ name, description, input })` | *(none)* (`execute`) | `tool:<name>` | Program |
| Harness | `@Harness({ name, tools, permissions })` | `HarnessBase` | `harness:<name>` | Program |
| Context | `@Context({ ...limits })` | `ContextBase` | *(built with `new`)* | Per call |
| Flow step | `@FlowStep({ name, description })` | `FlowStepBase` | `flow-step:<name>` | Program |
| Workflow | `@Workflow({ name, description, steps \| flow, command? })` | `WorkflowBase` / `FlowWorkflowBase` | `workflow:<name>` | Program |
| CLI | `@CLI({ name, version, commands })` | `CliBase` | `cli:<name>` | Program |

## Program scope vs. run scope

| Aspect | Program singletons | Run components (`scope: "run"` / `@RunService`) |
| --- | --- | --- |
| Built by | IoC container at startup | Active `Run` on first `@Use` |
| Lifetime | Shared across all concurrent runs | One instance per `Run`, GC'd when run ends |
| Mutable state | **Forbidden** | Safe for per-run caches, resources, and `@RunValue` |

Use `scope: "run"` whenever a capability caches per-run data, holds a per-run resource, or reads workflow inputs with `@RunValue`.

## Taking dependencies (`@Inject`, `@Use`, `@RunValue`)

Declare dependencies as `readonly` non-initialized fields (`!`). Never assign default values to decorated fields.

| Decorator | Source | Injects |
| --- | --- | --- |
| `@Inject(Class \| name)` | `@asenajs/ioc` | Program singleton or named value from `instances`. |
| `@Use(Class, opts?)` | `@kerpetensh/harness-kit` | Capability or `@RunService` in active `Run` (tools allow `{ required: false }`). |
| `@RunValue(key)` | `@kerpetensh/harness-kit` | Run components only: reads `key` from workflow input values. |

### Dependency boundaries

| Caller | Program singletons | Program capabilities | Run components |
| --- | --- | --- | --- |
| `@FlowStep` | `@Inject` | `@Inject` or `@Use` | `@Use` |
| `@Tool` | `@Inject` (non-run services) | `@Use` (needs `permission`) | `@Use` (`@Capability` with `permission`) |
| Run component | `@Inject` | `@Inject` or `@Use` | `@Use` |
| `@Service`, `@Harness`, `@Workflow`, `@CLI`, program `@Capability` | `@Inject` | `@Inject` | **Cannot** |

Key runtime rules:

- **No `@Inject` for run components:** `RunGuard` rejects resolving run-scoped classes from the container directly; always use `@Use`.
- **Tools require permissions:** A tool can only `@Use` a `@Capability` with a `permission`. Wrap `@RunService` state in a `scope: "run"` capability if a tool needs it.
- **Read timing:** `@Use` only resolves during a tool call, flow step `execute()`, or inside another run component. `@Inject` fields are undefined inside `constructor()` — use `@OnStart()` for singleton setup.
- **No `@Use` cycles:** Circular `@Use` chains between run components throw immediately.

:::note[Two checks TypeScript cannot perform]
The compiler does not validate the field type of `@RunValue("key")` against your workflow input, nor does it catch reading `@Inject` fields inside `constructor()`.
:::

## Named values and `KitNames`

Pass non-component values (`process.env`, clocks, config objects) via `instances` in `HarnessApplication.create`:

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

Any non-`null`, non-`undefined` value works; start/stop hooks do not run on `instances`. Two built-in instances are configured via top-level options (never pass them in `instances`):

| Key (`KitNames`) | Type (`KitInstances[Key]`) | `HarnessApplication` option | Purpose |
| --- | --- | --- | --- |
| `KitNames.IO` (`"harness-kit:io"`) | `Io` (`{ out(line), err(line) }`) | `io` | Output sink used by `CliBase` and `this.command`. |
| `KitNames.PERMISSION_GROUPS` (`"harness-kit:permission-groups"`) | `PermissionGroupSet` | `permissionGroups` | Program's named permission groups. |

```ts
@Inject(KitNames.IO)
private readonly io!: KitInstances[KitNames.IO];
```

## `HarnessApplication`

`HarnessApplication` configures `@asenajs/ioc`, registers the kit's internal parts (`RunGuard`, `HarnessRegistry`, `WorkflowRegistry`, `CapabilityRegistry`), and validates the graph on `app.start()`.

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

| Option / Method | Behavior |
| --- | --- |
| `components` | Required, non-empty array of decorated classes (omit `HarnessApplication.PARTS`). |
| `io` / `permissionGroups` | Default to `console` and `new PermissionGroupSet({})` (built-in `"all"` group only). |
| `instances` / `overrides` | Plain named values (no `KitNames`), and component overrides for test doubles. |
| `HarnessApplication.create(opts)` | Wires container without running `@OnStart` hooks yet. |
| `app.start()` / `app.stop()` | Runs `@OnStart` + wiring/CLI checks (unwrapping `StartHookError.cause`), or runs stop hooks. |
| `app.resolve(ClassOrName)` | Resolves a program singleton (throws on run components). |
| `app.container` | Underlying `@asenajs/ioc` `Container` (for manual test `Run`s). |

## Reference details

<details>
<summary>Startup wiring checks (WiringError) and permission syntax</summary>

Class definition rules:
- **Permission syntax:** Capability `permission` strings must match `/^[a-z][a-z0-9-]*(?::[a-z][a-z0-9-]*)*$/` (e.g. `files:read`, `github:write-comment`).
- **Capability inheritance:** Extending a `@Capability` subclass requires the exact same `permission` (`undefined` or identical string), or class definition throws.

During `app.start()`, the container validates the full graph before anything runs (even `--help` or `--version`):
- Every `@Harness` lists every permission used by its tools (including `{ required: false }`) and **no** unused permissions.
- Every harness has a unique name and lists only `@Tool` classes with no duplicate tool names.
- Tools only `@Use` `@Capability` classes that declare a `permission`.
- Every permission in `permissionGroups` is used by at least one registered harness.
- All tools, workflow steps (including steps inside branches, fragments, loops, and parallel blocks), CLI commands, and transitive `@Use` targets are registered.
- Every `@OnFlowStart` method lives on a run-scoped component.
- Every CLI command workflow defines `command`, names are unique, and no workflow belongs to two CLIs.

Wiring failures throw `WiringError` (listing issues in `.problems`, including the nested branch path for unregistered flow steps). CLI configuration issues throw `Error`.

</details>

<details>
<summary>Inspecting specs and registries at runtime</summary>

- **Spec helpers:** `capabilitySpec`, `toolSpec`, `harnessSpec`, `flowStepSpec`, `workflowSpec`, `cliSpec`, and `contextSpec` read decorator metadata (throwing `UnmarkedClassError` on plain classes; `capabilitySpec` walks prototypes via `SPECS.nearest`).
- **`FlowTree`:** `new FlowTree(WorkflowOrFlow)` inspects workflow graphs without starting the container via `.places()`, `.print()`, and `.mermaid()`.
- **`CapabilityRegistry.specs`:** Sorted `readonly CapabilitySpec[]` across all registered capabilities without instantiating them.
- **`HarnessRegistry.harnesses`:** Sorted `readonly HarnessClass[]` across all registered harnesses.

</details>

<details>
<summary>Reserved base-class private members (do not shadow)</summary>

TypeScript erases `private` at runtime, so redefining a base `private` name in a subclass silently breaks runtime behavior. Always run `tsc --noEmit` (`TS2415` catches clashes).

| Base class | Reserved `private` names | Public / protected API |
| --- | --- | --- |
| `CapabilityBase` | *(none)* | `capabilityName` |
| `ProcessCapability` | `finish`, `text`, `spawn` | `MAX_RUN_MS`, `processSettings`, `collect`, `stream` |
| `FlowStepBase` | *(none)* | `spec`, `name`, `run`, `command`, `execute`, `end` |
| `WorkflowBase` / `FlowWorkflowBase` | `container`, `permissionGroups`, `parts`, `program`, `chain` | `spec`, `name`, `command`, `finish`, `bind`, `expose`, `commandInput`, `run`, `execute`, `group`, `grant`, `admit`, `rescue` |
| `HarnessBase` | `tools`, `finalAnswer`, `finalOutput`, `finalRequest`, `noFinalAnswer`, `withNotes`, `resumable`, `contextWindow`, `handedOver`, `anew`, `chars`, `answered`, `takenKey`, `writtenKey`, `drive` | `spec`, `output`, `finalizeRequest`, `instructions`, `context`, `skippedToolCall`, `bind`, `toolbox`, `run`, `runWithNotes` |
| `ContextBase` | `nonce` | `spec`, `text`, `notes`, `sections`, `dataBlock` |
| `CliBase` | `container`, `commands` | `spec`, `io`, `bindCommands`, `usage`, `run` |

</details>
