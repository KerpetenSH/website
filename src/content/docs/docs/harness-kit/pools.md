---
title: Parallel pools
description: "Run a harness across many jobs with bounded concurrency, one shared deadline, order-preserving results, aggregated UsageTally and circuit-breaking stop probes."
---

When a problem splits into many independent jobs — such as reviewing parts of a large diff or evaluating individual findings in parallel — use `HarnessPool<Job, Result>`.

A `HarnessPool` is a **single-use value object**: construct it with `new HarnessPool(work, options)` inside a flow step where the jobs are known, and call `pool.run(jobs)` once. Never store a pool on a program singleton.

## Example: running a harness over jobs

```ts title="ReviewPartsStep.ts"
import { Inject } from "@asenajs/ioc";
import { FlowStep, FlowStepBase, HarnessPool, type PoolSkip, type PoolTask } from "@kerpetensh/harness-kit";
import { ReviewHarness } from "./ReviewHarness";
import type { PartJob, PartResult, ReviewPartsInput } from "./types";

@FlowStep({ name: "review-parts", description: "Reviews all diff parts in parallel." })
export class ReviewPartsStep extends FlowStepBase {
  @Inject(ReviewHarness)
  private readonly harness!: ReviewHarness;

  public async execute(state: ReviewPartsInput) {
    const deadline = Date.now() + 180_000;

    const pool = new HarnessPool<PartJob, PartResult>(
      {
        run: async (job, task: PoolTask) => {
          const run = await this.harness.run(job.path, {
            llm: state.llm,
            limits: { maxToolCalls: 25, stepDeadline: deadline, finalizeDeadline: deadline + 30_000 },
            now: Date.now,
            log: state.log,
          });

          task.usage.add(run.usage);

          if (run.value === undefined) {
            return { part: job.part, ok: false, error: run.error ?? run.partialReason ?? "no result" };
          }

          return { part: job.part, ok: true, summary: run.value.summary };
        },
        failed: (job, error) => ({
          part: job.part,
          ok: false,
          error: error instanceof Error ? error.message : String(error),
        }),
        skipped: (job, why: PoolSkip) => ({
          part: job.part,
          ok: false,
          error: why.kind === "deadline" ? "not started before deadline" : why.error.message,
        }),
      },
      {
        parallel: state.maxParallel,
        deadline,
        now: Date.now,
        stop: () => state.stopProbe(),
      },
    );

    const poolRun = await pool.run(state.jobs);

    return {
      results: poolRun.results,
      totals: poolRun.usage.totals,
      stoppedBy: poolRun.stopped,
    };
  }
}
```

## API reference

### `PoolOptions`

| Option | Type | Description |
| --- | --- | --- |
| `parallel` | `number` | Maximum concurrent workers (integer `>= 1`; invalid values throw `RangeError`). |
| `deadline` | `number` | Shared start deadline in milliseconds on `now` (must not be `NaN`). Jobs already running when `deadline` passes continue until their own harness deadlines expire; unstarted jobs receive `skipped({ kind: "deadline" })`. |
| `now` | `() => number` | Clock function. Returning `NaN` stops launching jobs and throws `RangeError`. |
| `run` | `Run` (optional) | `Run` entered for every worker (`RunScope.enter`). Defaults to `RunScope.find()`. |
| `stop` | `() => Error \| undefined` (optional) | Checked before starting each job. Returning an `Error` halts new launches and routes remaining jobs to `skipped({ kind: "stopped", error })`. |

### `PoolWork<Job, Result>`

| Method | When called |
| --- | --- |
| `run(job, task)` | Executes one job. Add call usage via `task.usage.add(...)`. |
| `failed(job, error, task)` | Called when `run()` throws a regular error. Other jobs keep running. |
| `skipped(job, why, task)` | Called when a job is not started because of `deadline` or `stop()`. |

`PoolTask` provides `{ index, usage }` (`index` is the 0-based position in `jobs`, and `usage` is a per-job `UsageTally`).

### `PoolRun<Result>`

`await pool.run(jobs)` returns `{ results, usage, stopped }`:

- **`results`:** `readonly Result[]` — guaranteed to preserve the exact order of `jobs`, regardless of completion order.
- **`usage`:** `UsageTally` — sums every job's `task.usage` (including failed and skipped jobs).
- **`stopped`:** `Error | undefined` — the first error returned by `options.stop?.()`, or `undefined`.

## Circuit-breaking with `stop`

When using a shared rate-limited provider — notably [`ChatGptAdapter`](/docs/harness-kit/models/#chatgpt-plan-chatgptadapter) — the first plan refusal latches onto `adapter.failure`. Wire `stop` directly to that latch so the pool stops launching queued jobs immediately without losing results from jobs that already finished:

```ts
const pool = new HarnessPool(work, {
  parallel: 4,
  deadline,
  now: Date.now,
  stop: () => chatGptAdapter.failure,
});
```

## Error semantics

| Failure source | Pool behavior |
| --- | --- |
| Job `work.run` throws | Calls `work.failed(job, error, task)`; remaining jobs continue normally. |
| `deadline` reached or `stop()` returns an `Error` | Calls `work.skipped(job, why, task)` for each unstarted job; `pool.run()` returns normally with `stopped`. |
| `run.failure` (broken run-component build) | Stops launching new jobs, does **not** call `work.failed`, awaits in-flight jobs, and rethrows `run.failure.error`. Starting `pool.run()` in an already-failed `Run` throws immediately. |
| `work.failed` or `work.skipped` throws, or `now()` returns `NaN` | Stops launching new jobs, awaits in-flight jobs, and rethrows that error. |

## Aggregating usage (`UsageTally`)

`UsageTally` collects `CallUsage[]` records across one or more harness runs and computes `UsageTotals`:

```ts
const tally = new UsageTally();
tally.add(firstRun.usage);
tally.add(secondRun.usage);

const { inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens, calls, unknownCounts } = tally.totals;
```

- `cacheReadTokens` and `cacheWriteTokens` remain `undefined` unless at least one recorded call reported them.
- `unknownCounts` counts calls where the provider omitted `inputTokens` or `outputTokens`.

## `HarnessPool` vs. multi-assignment sessions

| Need | Use |
| --- | --- |
| Independent jobs that can run concurrently for lower wall-clock latency | `HarnessPool` |
| Sequential tasks in one conversation that share context, prompt cache, and compaction | [`runWithNotes(..., { assignments })`](/docs/harness-kit/sessions/#multi-assignment-sessions-assignments) |
