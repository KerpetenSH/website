---
title: Runs and permissions
description: "Run lifecycle, run-scoped components, @RunValue, @OnFlowStart hooks, permission groups, optional capability uses and failure propagation."
---

A `Run` is the execution scope for one unit of work (such as a single CLI command or workflow invocation). Workflows open or join a `Run`, and permissions control which capabilities a model's tools are allowed to obtain within that run.

## What a `Run` holds

| Property / State | Description |
| --- | --- |
| `grant` | The `PermissionGrant` resolved for this run from a `PermissionGroupSet` (defaults to built-in `"all"`). |
| `values` | Key-value map populated from every workflow input that started or joined the run. |
| Run components | Lazy cache of `@RunService` and `scope: "run"` `@Capability` instances — at most one per class/registered name in the run. |
| `failure` | The first fatal build error (`RunFailure`) if any run component fails to construct or run its start hooks. |

### Opening vs. joining a run

- **Opening:** Calling `workflow.run(input)` when no `Run` is active opens a new `Run`, resolves its `grant`, populates `values` from `input`, and enters `RunScope`.
- **Joining:** When one workflow invokes another (listed in `steps` or called via `@Inject` inside a step), the inner workflow **joins** the open `Run`, keeps its existing `grant`, and adds any new fields from its input via `run.join(input)`. Joining with a key that already exists with a different value (compared by `Object.is`) throws an error naming that key.

Code inside a flow step reads the active run via `this.run` (e.g. `this.run.grant`). Code elsewhere uses `RunScope.find()` (returns `undefined` outside a run) or `RunScope.current()` (throws outside a run).

## Run components (`scope: "run"` and `@RunService`)

Use `@Capability({ ..., scope: "run" })` for external capabilities tied to one run, and `@RunService(name)` for internal per-run state.

```ts title="LineCount.ts"
import { OnFlowStart, RunService, Use } from "@kerpetensh/harness-kit";
import { TextFile } from "./TextFile";

@RunService("notes:line-count")
export class LineCount {
  @Use(TextFile)
  private readonly file!: TextFile;

  private counted = 0;

  public get lines(): number {
    return this.counted;
  }

  @OnFlowStart({ type: "run" })
  public async count(): Promise<void> {
    this.counted = (await this.file.lines(1, Number.MAX_SAFE_INTEGER)).length;
  }
}
```

How run components behave at runtime:

- **Lazy, deduplicated creation:** A run builds a component once on first `@Use` (concurrent requests await the same build). Dependencies taken via `@Use` are built first.
- **Permanently bound:** When constructed, an instance is bound via `RunScope.bind` to the `Run` that created it, so `@Use` and `@RunValue` inside it always read from that run.
- **Swap by registered name:** A subclass registered under the same component name replaces the original everywhere in the run — `@Use(TextFile)` receives `FixedFile` if `FixedFile` was registered as `"capability:text-file"`. See [Container doubles](/docs/harness-kit/testing/#5-container-doubles).

## Run values (`@RunValue`)

Every property on a workflow's input object becomes a run value readable by run components in that run:

```ts
@RunValue("path")
private readonly path!: string;
```

- Reading a `@RunValue` key that is missing throws an error naming the class, field, and key.
- `@RunValue` is readable inside the run component's constructor as well as its `@OnStart` and `@OnFlowStart` hooks.

## Lifecycle hooks (`@OnStart` and `@OnFlowStart`)

Run components support three initialization hooks (zero arguments, sync or `Promise<void>`):

| Hook | Source | When it executes |
| --- | --- | --- |
| `@OnStart()` | `@asenajs/ioc` | Immediately when the `Run` constructs that component (before any caller receives it). |
| `@OnFlowStart({ type: "run" })` | `@kerpetensh/harness-kit` | Before the first step of any workflow that **reaches** the component — once per `Run`. If built later, runs right after build. |
| `@OnFlowStart({ type: "workflow" })` | `@kerpetensh/harness-kit` | Every time a workflow that **reaches** the component starts inside the run. |

At startup, `FlowPlan` computes which run components each workflow reaches (following `@Inject`, `@Use`, and `@Harness.tools`, stopping at nested workflow boundaries). A tool's `@Use` edge is only followed if the run's grant permits that capability.

If an `@OnFlowStart` hook throws, the workflow fails immediately before executing any step. Placing `@OnFlowStart` on a program-scoped component fails `app.start()`.

## Fatal build failures (`run.failure`)

If constructing a run component (or running its `@OnStart` / `@OnFlowStart` hook) throws:

1. The `Run` records the first error in `run.failure`.
2. Any active or subsequent `harness.run()`, `harness.runWithNotes()`, `HarnessPool.run()`, or enclosing `Workflow.run()` in that `Run` aborts and rethrows that original error — even if a flow step caught it or threw a different error.

## The permission model

Permissions prevent a model's tools from accessing capabilities that the current run's configuration did not grant.

| Concept | Meaning |
| --- | --- |
| Permission | String on `@Capability` (e.g. `"files:read"`, `"web:search"`). |
| `PermissionGroupSet` | Named map of allowed permissions passed to `HarnessApplication.create`. The group `"all"` (`PermissionGroupSet.ALL`) is built in and grants every permission; defining `"all"` in your map throws `PermissionGroupError`. |
| `PermissionGrant` | `{ group: string; every: true }` or `{ group: string; every: false; permissions: readonly string[] }`. |

```ts title="app.ts"
const app = await HarnessApplication.create({
  components: [TextFile, WebSearch, LookupTool, AnswerHarness, AnswerStep, AnswerWorkflow],
  permissionGroups: new PermissionGroupSet({
    offline: ["files:read"],
    online: ["files:read", "web:search"],
  }),
});
```

Override `group(input)` on `WorkflowBase` to select a group per invocation, and optionally override `admit` to warn on skipped optional capabilities or enforce custom policies:

```ts title="AnswerWorkflow.ts"
import { type After, type OptionalGap, type PermissionGrant, Workflow, WorkflowBase } from "@kerpetensh/harness-kit";
import type { AnswerInput } from "./answer-types";
import { AnswerStep } from "./AnswerStep";

@Workflow({ name: "answer", description: "Answers a question about a file.", steps: [AnswerStep] })
export class AnswerWorkflow extends WorkflowBase<AnswerInput, After<typeof AnswerStep>, string> {
  protected override group(input: AnswerInput): string | undefined {
    return input.group; // undefined defaults to "all"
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
  1. app.start()       ──▶ WiringError if a harness omits/invents tool permissions or a group names an unknown permission
  2. workflow.run()    ──▶ PermissionGroupError before any step if the grant misses a required permission of any reached harness
  3. tool @Use read    ──▶ PermissionError (returned to the model as tool error) if a required capability is ungranted
```

If an unknown group name is selected, `workflow.run()` throws `PermissionGroupError` (`unknown permission group "..."; known groups: all, ...`). If a required permission is missing, `PermissionGroupError` lists each affected harness before any run component is built.

### Optional uses (`{ required: false }`)

A tool can declare an optional capability so it still runs in more restrictive groups:

```ts title="LookupTool.ts"
import { Tool, ToolError, Use } from "@kerpetensh/harness-kit";
import type { z } from "zod";
import { lookupInput } from "./schemas";
import { TextFile } from "./TextFile";
import { WebSearch } from "./WebSearch";

@Tool({
  name: "lookup",
  description: "Finds lines in the file that match the query.",
  input: lookupInput,
})
export class LookupTool {
  @Use(TextFile)
  private readonly file!: TextFile;

  @Use(WebSearch, { required: false })
  private readonly web: WebSearch | undefined;

  public async execute(input: z.infer<typeof lookupInput>): Promise<string[]> {
    const lines = await this.file.lines(1, 10_000);
    const local = lines.filter((line) => line.includes(input.query));
    const online = this.web === undefined ? [] : await this.web.search(input.query);

    if (local.length === 0 && online.length === 0) throw new ToolError("nothing found");

    return [...local, ...online];
  }
}
```

- Type the field as `CapabilityClass | undefined` with no `!`.
- `@Harness.permissions` **must still list** `"web:search"`, because optional uses remain part of the harness's declared surface.
- When `offline` runs, `this.web` reads `undefined`, `WebSearch` is never constructed, and `admit` receives an `OptionalGap` (`{ group, harness, tool, capability, permission }`).
- Write the tool description so it never promises behavior that depends on an optional capability.

### Security boundary: what is and isn't gated

Permissions restrict **what a model's tools can access**, not your application code:

- **Gated:** `@Use` fields on `@Tool` classes.
- **Not gated:** `@Use` fields on `@FlowStep` or run components (including capabilities taken by another capability), and all `@Inject` singletons. A flow step that wants to branch on permissions reads `this.run.grant` or checks in `WorkflowBase.admit()`.

### Checklist for adding a new permission

1. Declare `permission: "area:action"` in `@Capability({ ... })`.
2. Add `"area:action"` to `permissions` on every `@Harness` whose tools `@Use` that capability.
3. Add `"area:action"` to the `PermissionGroupSet` groups that should allow it.
