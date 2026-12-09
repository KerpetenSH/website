---
title: Runs and permissions
description: "Run lifecycle, run-scoped components, typed runKey values, @OnStart hooks, permission groups, optional capability uses and failure propagation."
---

A `Run` is the execution scope for one workflow invocation. It carries the permission grant, workflow input values, and lazily built run components.

## What a `Run` holds

- **`grant`:** Resolved `PermissionGrant` from `PermissionGroupSet` (defaults to built-in `"all"`).
- **`values`:** Key-value map populated from every workflow input that started or joined the run. Read via `@Use(runKey)` or `run.get(runKey)`.
- **Run components:** Lazy per-run cache of `@Service({ scope: Scope.PROTOTYPE })` and `scope: "run"` `@Capability` instances.
- **`failure`:** First fatal build error (`RunFailure`) if constructing a run component fails.

**Opening vs. joining:** Calling `workflow.run(input)` outside a run opens a new `Run` and enters `RunScope`. A nested workflow **joins** the active `Run`, keeps its existing `grant`, and merges new `input` keys via `run.join(input)` (conflicting key values compared by `Object.is` throw).

Inside flow steps and `.step(name, fn)` callbacks, read `context.run` (e.g. `context.run.grant`, `context.run.get(pathKey)`). Elsewhere, use `RunScope.find()` or `RunScope.current()`.

## Run components and `runKey<T>`

Use `@Capability({ ..., scope: "run" })` for per-run external I/O and `@Service({ scope: Scope.PROTOTYPE })` for internal per-run state.

```ts title="LineCount.ts"
import { OnStart, Scope, Service } from "@asenajs/ioc";
import { runKey, Use } from "@kerpetensh/harness-kit";
import { TextFile } from "./TextFile";

const pathKey = runKey<string>("path");

@Service({ scope: Scope.PROTOTYPE })
export class LineCount {
  @Use(TextFile)
  private readonly file!: TextFile;

  @Use(pathKey)
  private readonly path!: string;

  private counted = 0;

  public get lines(): number {
    return this.counted;
  }

  @OnStart()
  public async count(): Promise<void> {
    this.counted = (await this.file.lines(1, Number.MAX_SAFE_INTEGER)).length;
  }
}
```

- **Lazy & deduplicated:** Built once on first `@Use`; `@Use` dependencies build first.
- **Permanently bound:** Bound to its creating `Run` via `RunScope.bind` so `@Use` always resolves against that run (including inside `constructor()` and async `@OnStart()` hooks).
- **Swappable by name or `override()`:** Registering a subclass under the same component name or passing `override(LineCount, fake)` in `HarnessApplication.create({ overrides })` replaces it across the run; see [Container doubles](/docs/harness-kit/testing/#5-container-doubles).
- **Missing `runKey`:** Reading an unset key via `@Use(key)` or `run.get(key)` throws an error naming the key (plus class and field for `@Use`).

### Lifecycle hooks

| Hook | Source | When it runs |
| --- | --- | --- |
| `@OnStart()` on singleton | `@asenajs/ioc` | At `app.start()` once for the program. |
| `@OnStart()` on run component | `@asenajs/ioc` | Awaited once per `Run` when the component is first built (with `@Use` already bound). |

<details>
<summary>How FlowPlan reachability and fatal build failures (run.failure) work</summary>

- **Reachability:** At startup, `FlowPlan` traces workflow `@Inject`/`@Use`, flow steps, `@Harness.tools`, and `@Use` dependencies (stopping at nested workflow boundaries) to see which run components each workflow reaches. A tool's `@Use` edge is followed only when the run's grant permits that capability.
- **Fatal build failures (`run.failure`):** If constructing a run component or running its `@OnStart()` hook throws, `Run` stores the error in `run.failure`. Any active or subsequent `harness.run()`, `harness.runWithNotes()`, `HarnessPool.run()`, or enclosing `Workflow.run()` aborts and rethrows that original error — even if a step caught or replaced it.

</details>

## Permissions

Permissions restrict which capabilities a model's tools may access during a run.

```ts title="app.ts"
const app = await HarnessApplication.create({
  components: [TextFile, WebSearch, LookupTool, AnswerHarness, AnswerStep, AnswerWorkflow],
  permissionGroups: new PermissionGroupSet({
    offline: ["files:read"],
    online: ["files:read", "web:search"],
  }),
});
```

`"all"` (`PermissionGroupSet.ALL`) is built in and grants every permission; defining `"all"` in your map throws `PermissionGroupError`.

Override `group(input)` on `WorkflowBase` to pick a group per run, and `admit()` to inspect skipped optional capabilities:

```ts title="AnswerWorkflow.ts"
@Workflow({ name: "answer", description: "Answers a question about a file.", steps: [AnswerStep] })
export class AnswerWorkflow extends WorkflowBase<AnswerInput, After<typeof AnswerStep>, string> {
  protected override group(input: AnswerInput): string | undefined {
    return input.group; // undefined → "all"
  }

  protected override admit(input: AnswerInput, _grant: PermissionGrant, gaps: readonly OptionalGap[]): void {
    for (const gap of gaps) {
      input.log.warn(`group ${gap.group} omits ${gap.permission}; ${gap.tool} runs without ${gap.capability}`);
    }
  }

  protected finish(state: After<typeof AnswerStep>): string {
    return state.answer;
  }
}
```

### Three stages of enforcement

```text
1. app.start()       ──▶ WiringError if harness omits/invents tool permissions or group names unknown permission
2. workflow.run()    ──▶ PermissionGroupError if group is unknown or grant misses a required harness permission
3. tool @Use read    ──▶ PermissionError (returned to the model as tool error) if a capability is ungranted
```

### Optional uses (`{ optional: true }`)

Let a tool run under stricter permission groups by marking non-essential capabilities optional:

```ts title="LookupTool.ts"
@Tool({ name: "lookup", description: "Finds matching lines in the file.", input: lookupInput })
export class LookupTool {
  @Use(TextFile)
  private readonly file!: TextFile;

  @Use(WebSearch, { optional: true })
  private readonly web: WebSearch | undefined;

  public async execute(input: z.infer<typeof lookupInput>): Promise<string[]> {
    const local = (await this.file.lines(1, 10_000)).filter((l) => l.includes(input.query));
    const online = this.web === undefined ? [] : await this.web.search(input.query);

    if (local.length === 0 && online.length === 0) throw new ToolError("nothing found");

    return [...local, ...online];
  }
}
```

- Type the field as `CapabilityClass | undefined` with no `!`.
- When `@Harness` omits `permissions`, `"web:search"` is automatically included in its derived permissions; when listed explicitly, it **must still appear**.
- When `offline` runs, `this.web` is `undefined`, `WebSearch` is never constructed, and `admit()` receives an `OptionalGap`.

:::note[Security boundary: what is and isn't gated]
Permissions restrict **what a model's tools can access**, not your application code:
- **Gated:** `@Use` fields on `@Tool` classes.
- **Not gated:** `@Use` fields on flow steps or run components (including capability-to-capability `@Use`), and all `@Inject` singletons. Flow steps read `context.run.grant` or `admit()` to branch on permissions.
:::

<details>
<summary>Checklist: adding a new permission</summary>

1. Declare `permission: "area:action"` in `@Capability({ ... })`.
2. On every `@Harness` that lists `permissions` and whose tools `@Use` that capability, add `"area:action"` to the list. A harness that omits `permissions` derives it; leave it omitted.
3. Add `"area:action"` to each `PermissionGroupSet` group that should allow it.

</details>
