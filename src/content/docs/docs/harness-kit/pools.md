---
title: Parallel pools
description: "Run a harness across many jobs with bounded concurrency, one shared deadline, order-preserving results, aggregated UsageTally and circuit-breaking stop probes."
---

Use `HarnessPool<Job, Result>` to fan out independent jobs concurrently with bounded parallelism and one shared deadline.

`HarnessPool` is a **single-use value object**: construct it inside a flow step when jobs are known, call `pool.run(jobs)` once, and never store it on a singleton.

## Example

```ts title="ReviewPartsStep.ts"
@Service()
export class ReviewPartsStep {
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

          return run.value === undefined
            ? { part: job.part, ok: false, error: run.error ?? run.partialReason ?? "no result" }
            : { part: job.part, ok: true, summary: run.value.summary };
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
      { parallel: state.maxParallel, deadline, now: Date.now, stop: () => state.stopProbe() },
    );

    const poolRun = await pool.run(state.jobs);

    return { results: poolRun.results, totals: poolRun.usage.totals, stoppedBy: poolRun.stopped };
  }
}
```

## API reference

### `PoolOptions`

| Option | Type | Description |
| --- | --- | --- |
| `parallel` | `number` | Max concurrent workers (`>= 1` integer; invalid throws `RangeError`). |
| `deadline` | `number` | Shared start deadline in `now()` ms (`NaN` throws `RangeError`; skips at `now() >= deadline`). In-flight jobs finish on their own harness deadlines; unstarted jobs get `skipped({ kind: "deadline" })`. |
| `now` | `() => number` | Clock function (`NaN` throws `RangeError`). |
| `run` | `Run` (optional) | `Run` captured in constructor and entered around the worker run (`RunScope.enter`); defaults to `RunScope.find()`. |
| `stop` | `() => Error \| undefined` (optional) | Checked before launching each job; returning an `Error` routes remaining jobs to `skipped({ kind: "stopped", error })`. |

### `PoolWork<Job, Result>` & `PoolRun<Result>`

- `run(job, task)` executes one job asynchronously (`task` gives `{ index, usage }`).
- `failed(job, error, task)` synchronously handles a thrown job error while other jobs continue.
- `skipped(job, why, task)` synchronously handles jobs skipped by `deadline` or `stop()`.
- `await pool.run(jobs)` returns `{ results, usage, stopped }` — `results` preserves exact input `jobs` order, `usage` is the summed `UsageTally`, and `stopped` is the first `Error` from `stop()`.

## Circuit-breaking with `stop`

With shared rate-limited providers like [`ChatGptAdapter`](/docs/harness-kit/models/#chatgpt-plan-chatgptadapter), wire `stop` to `adapter.failure` so queued jobs halt on the first refusal while completed results are kept:

```ts
const pool = new HarnessPool(work, {
  parallel: 4,
  deadline,
  now: Date.now,
  stop: () => chatGptAdapter.failure,
});
```

## Aggregating usage (`UsageTally`)

`UsageTally` sums `CallUsage[]` across runs into `tally.totals` (`inputTokens`, `outputTokens`, `cacheReadTokens`, `cacheWriteTokens`, `calls`, `unknownCounts`). Cache fields remain `undefined` until at least one call reports them.

<details>
<summary>Pool error semantics</summary>

| Failure source | Pool behavior |
| --- | --- |
| `work.run` throws | Calls `work.failed(job, error, task)`; other jobs continue. |
| `deadline` or `stop()` | Calls `work.skipped(job, why, task)` for unstarted jobs; sets `stopped` only when `stop()` returned an `Error`. |
| `run.failure` (broken run component) | Stops launches, skips `work.failed`, awaits in-flight jobs, rethrows `run.failure.error`. |
| `work.failed`/`skipped` throws, or `now()` is `NaN` | Stops launches, awaits in-flight jobs, and rethrows that error. |

</details>

## `HarnessPool` vs. multi-assignment sessions

| Need | Use |
| --- | --- |
| Independent jobs running concurrently for lower latency | `HarnessPool` |
| Sequential tasks sharing context, prompt cache, and compaction | [`runWithNotes(..., { assignments })`](/docs/harness-kit/sessions/#multi-assignment-sessions-assignments) |
