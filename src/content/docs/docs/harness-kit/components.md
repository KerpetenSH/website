---
title: Components and wiring
description: "Component kinds, scopes, dependency decorators (@Inject, @Use), typed runKey values, HarnessApplication, startup checks and metadata inspection."
---

Every major part of a `harness-kit` program is a decorated class managed by `HarnessApplication`. Never instantiate components with `new` in application code — singletons are built at startup, and run components belong to a single `Run`.

:::caution
Kit decorators (`@Capability`, `@Tool`, `@Harness`, `@Workflow`) already register the class with `@asenajs/ioc`. **Never** stack `@Service()` on top of them. Plain services, run services, and workflow step classes use `@Service(...)` from `@asenajs/ioc`.
:::

## Component kinds

| Kind | Decorator | Base class | Registered name | Scope |
| --- | --- | --- | --- | --- |
| Capability | `@Capability({ name?, description?, permission?, scope? })` | *(none)* or `ProcessCapability` | `capability:<name>` | Program or `"run"` |
| Service / Flow step | `@Service()` / `@Service(name)` (`@asenajs/ioc`) | *(none)* | Class name or `<name>` | Program |
| Run service | `@Service({ name?, scope: Scope.PROTOTYPE })` (`@asenajs/ioc`) | *(none)* | Class name or `<name>` | Run |
| Tool | `@Tool({ name?, description, input })` | *(none)* (`execute`) | `tool:<name>` | Program |
| Harness | `@Harness({ name?, tools, permissions?, output?, finalizeRequest? })` | `HarnessBase` | `harness:<name>` | Program |
| Workflow | `@Workflow({ name?, description, steps? \| flow?, command? })` | `WorkflowBase` / `FlowWorkflowBase` | `workflow:<name>` | Program |

When `name` is omitted:
- `@Capability` and `@Harness` / `@Workflow` default to kebab-case of the class name (stripping trailing `"Harness"` / `"Workflow"`).
- `@Tool` defaults to snake_case of the class name (stripping trailing `"Tool"`).
- `@Harness` automatically derives `permissions` from its tools' `@Use` capabilities when `permissions` is omitted.

## Program scope vs. run scope

| Aspect | Program singletons | Run components (`scope: "run"` / `Scope.PROTOTYPE`) |
| --- | --- | --- |
| Built by | IoC container at startup | Active `Run` (`Run.prepare` / `@Use`) |
| Lifetime | Shared across all concurrent runs | One instance per `Run`, GC'd when run ends |
| Mutable state | **Forbidden** | Safe for per-run caches, resources, and `runKey` values |

Use `scope: "run"` (or `Scope.PROTOTYPE`) whenever a component caches per-run data, holds a per-run resource, or reads workflow inputs with `runKey`.

## Taking dependencies (`@Inject`, `@Use`)

Declare dependencies as `readonly` non-initialized fields (`!`). Never assign default values to decorated fields.

| Decorator | Source | Injects |
| --- | --- | --- |
| `@Inject(Class \| name)` | `@asenajs/ioc` | Program singleton or named value from `instances`. |
| `@Use(Class, opts?)` | `@kerpetensh/harness-kit` | Capability or `Scope.PROTOTYPE` service in active `Run` (tools allow `{ optional: true }`). |
| `@Use(key)` | `@kerpetensh/harness-kit` | Typed `runKey<T>` value from the active `Run` (run components only). |

### Dependency boundaries

| Caller | Program singletons | Program capabilities | Run components |
| --- | --- | --- | --- |
| `@Workflow` / flow step (`@Service()`) | `@Inject` | `@Inject` or `@Use` | `@Use` |
| `@Tool` | `@Inject` (non-run services) | `@Inject` or `@Use` (`permission` required for `@Use`) | `@Use` (`@Capability` with `permission`) |
| Run component | `@Inject` | `@Inject` or `@Use` | `@Use` |
| `@Service` singleton, `@Harness`, program `@Capability` | `@Inject` | `@Inject` | **Cannot** |

Key runtime rules:

- **No `@Inject` for run components:** `RunGuard` rejects resolving run-scoped classes from the container directly; always use `@Use`.
- **Tools require permissions:** A tool can only `@Use` a `@Capability` with a `permission`. Wrap `Scope.PROTOTYPE` state in a `scope: "run"` capability if a tool needs it.
- **Read timing:** `Run.prepare` / `Run.ready` builds needed run components before workflow execution, a flow step `execute()`, or a tool call; reading an unbuilt `@Use` throws. `@Inject` fields are undefined inside `constructor()` — use `@OnStart()` for async/post-injection setup.
- **No `@Use` cycles:** Circular `@Use` chains between run components throw immediately.

:::note[Checks TypeScript cannot perform]
Reading `@Inject` fields inside `constructor()` (use `@OnStart()`), or supplying a mismatched raw object value for a `runKey<T>` at runtime when opening a `Run`, is caught at runtime rather than compile time.
:::

## Named values and `KitNames`

Pass non-component values (`process.env`, clocks, config objects) via `instances` in `HarnessApplication.create`:

```ts
const app = await HarnessApplication.create({
  entries: [SummarizeCommand],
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
| `KitNames.IO` (`"harness-kit:io"`) | `Io` (`{ out(line), err(line) }`) | `io` | Output sink used by `Cli` and `context.command`. |
| `KitNames.PERMISSION_GROUPS` (`"harness-kit:permission-groups"`) | `PermissionGroupSet` | `permissionGroups` | Program's named permission groups. |

```ts
@Inject(KitNames.IO)
private readonly io!: KitInstances[KitNames.IO];
```

## `HarnessApplication`

`HarnessApplication` configures `@asenajs/ioc`, registers the kit's internal parts (`RunGuard`, `HarnessRegistry`, `WorkflowRegistry`, `CapabilityRegistry`), and validates the graph on `app.start()`.

```ts
export interface HarnessApplicationOptions {
  readonly entries?: readonly Class[];
  readonly components?: readonly Class[];
  readonly io?: Io;
  readonly permissionGroups?: PermissionGroupSet;
  readonly instances?: Readonly<Record<string, unknown>>;
  readonly overrides?: Readonly<Record<string, object>> | readonly ComponentOverride[];
  readonly logger?: IocLogger;
}
```

| Option / Method | Behavior |
| --- | --- |
| `entries` / `components` | Pass root workflow/entry classes (`entries` auto-discovers reachable workflows, steps, harnesses, tools, capabilities, and `@Inject` classes) and/or explicit `components`. |
| `io` / `permissionGroups` | Default to `console` and `new PermissionGroupSet({})` (built-in `"all"` group only). |
| `instances` / `overrides` | Plain named values (no `KitNames`), and component overrides via `override(Target, fake)`. |
| `HarnessApplication.create(opts)` | Wires container without running `@OnStart` hooks yet. |
| `app.start()` / `app.stop()` | Runs `@OnStart` + wiring checks (unwrapping `StartHookError.cause`), or runs stop hooks. |
| `app.resolve(ClassOrName)` | Resolves a program singleton (throws on run components). |
| `app.container` | Underlying `@asenajs/ioc` `Container` (for manual test `Run`s). |

## Reference details

<details>
<summary>Startup wiring checks (WiringError) and permission syntax</summary>

Class definition rules:
- **Permission syntax:** Capability `permission` strings must match `/^[a-z][a-z0-9-]*(?::[a-z][a-z0-9-]*)*$/` (e.g. `files:read`, `github:write-comment`).
- **Capability inheritance:** Extending a `@Capability` subclass requires the exact same `permission` (`undefined` or identical string), or class definition throws.

During `app.start()`, the container validates the full graph before anything runs (even `--help` or `--version`):
- Every `@Harness` that lists `permissions` lists every permission used by its tools (including `{ optional: true }`) and **no** unused permissions. A harness that omits the list derives it.
- Every harness has a unique name and lists only `@Tool` classes with no duplicate tool names.
- Tools only `@Use` `@Capability` classes that declare a `permission`.
- Every permission in `permissionGroups` is used by at least one registered harness.
- All tools, workflow steps (including steps inside branches, fragments, loops, and parallel blocks), and transitive `@Use` targets are registered.

Wiring failures throw `WiringError` (listing issues in `.problems`, including the nested branch path for unregistered flow steps). CLI configuration issues in `createCli(...)` throw `Error`.

</details>

<details>
<summary>Inspecting specs and registries at runtime</summary>

- **Spec helpers:** `capabilitySpec`, `toolSpec`, `harnessSpec`, `harnessPermissions`, and `workflowSpec` read decorator metadata (throwing `UnmarkedClassError` on plain classes; `capabilitySpec` walks prototypes via `SPECS.nearest`).
- **`FlowTree`:** `new FlowTree(WorkflowOrFlow)` inspects workflow graphs without starting the container via `.places()`, `.lines()`, `.print()`, and `.mermaid()`.
- **`CapabilityRegistry.specs`:** Sorted `readonly CapabilitySpec[]` across all registered capabilities without instantiating them.
- **`HarnessRegistry.harnesses`:** Sorted `readonly HarnessClass[]` across all registered harnesses.

</details>

<details>
<summary>Reserved base-class private members (do not shadow)</summary>

TypeScript erases `private` at runtime, so redefining a base `private` name in a subclass silently breaks runtime behavior. Always run `tsc --noEmit` (`TS2415` catches clashes).

| Base class | Reserved `private` names | Public / protected API |
| --- | --- | --- |
| `ProcessCapability` | `finish`, `text`, `spawn` | `MAX_RUN_MS`, `processSettings`, `collect`, `stream` |
| `WorkflowBase` / `FlowWorkflowBase` | `container`, `permissionGroups`, `parts`, `program`, `definedFlow`, `chain` | `spec`, `name`, `command`, `define`, `resolvedFlow`, `finish`, `bind`, `expose`, `commandInput`, `run`, `execute`, `group`, `grant`, `admit`, `rescue` |
| `HarnessBase` | `tools`, `finalAnswer`, `finalOutput`, `finalRequest`, `noFinalAnswer`, `withNotes`, `resumable`, `contextWindow`, `handedOver`, `anew`, `chars`, `answered`, `takenKey`, `writtenKey`, `drive` | `spec`, `output`, `finalizeRequest`, `instructions`, `context`, `skippedToolCall`, `bind`, `toolbox`, `run`, `runWithNotes` |

</details>
