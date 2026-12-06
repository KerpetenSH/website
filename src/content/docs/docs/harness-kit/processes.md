---
title: Subprocesses
description: "Run external commands safely from capabilities with ProcessCapability: no shell, stdin piping, streaming output and enforced timeouts."
---

In `harness-kit`, subprocesses live in one place: `ProcessCapability`. Keeping process spawning inside capabilities enforces bounded execution times, eliminates shell injection, and makes external commands trivial to swap in tests.

```ts title="Git.ts"
import {
  Capability,
  ProcessCapability,
  type ProcessSettings,
  ProcessTimeoutError,
  RunValue,
} from "@kerpetensh/harness-kit";

@Capability({ name: "git", description: "Runs git in the repository of the run.", scope: "run" })
export class Git extends ProcessCapability {
  private static readonly LOG_TIMEOUT_MS = 10_000;

  @RunValue("repo")
  private readonly repo!: string;

  public async head(): Promise<string> {
    const result = await this.collect(["rev-parse", "HEAD"]);

    if (result.exitCode !== 0) throw new Error(`git rev-parse failed: ${result.stderr.trim()}`);

    return result.stdout.toString().trim();
  }

  public async subjects(max: number): Promise<string[]> {
    try {
      const result = await this.collect(["log", `--max-count=${max}`, "--format=%s"], Git.LOG_TIMEOUT_MS);

      return result.stdout.toString().split("\n").filter((line) => line !== "");
    } catch (error) {
      if (error instanceof ProcessTimeoutError) return [];

      throw error;
    }
  }

  public async firstSubjects(max: number): Promise<string[]> {
    const decoder = new TextDecoder();
    let text = "";

    const outcome = await this.stream(
      ["log", "--format=%s"],
      (chunk) => {
        text += decoder.decode(chunk, { stream: true });

        return text.split("\n").length <= max;
      },
      Git.LOG_TIMEOUT_MS,
    );

    if (outcome.kind === "not_started") throw new Error(`git did not start: ${outcome.error}`);
    if (outcome.kind === "timed_out") throw new Error(`git did not finish within ${outcome.timeoutMs} ms`);
    if (outcome.kind === "exited" && outcome.exitCode !== 0) {
      throw new Error(`git log failed: ${outcome.stderr.trim()}`);
    }

    return text.split("\n").filter((line) => line !== "").slice(0, max);
  }

  protected processSettings(): ProcessSettings {
    return { command: "git", fixedArgs: ["--no-pager"], cwd: this.repo, env: "inherit" };
  }
}
```

## `processSettings()`

Implement `protected processSettings(): ProcessSettings` to configure the executable for every call:

| Field | Type | Description |
| --- | --- | --- |
| `command` | `string` | Executable name or path. |
| `fixedArgs` | `readonly string[]` | Arguments prepended before every invocation's `args`. |
| `cwd` | `string` | Working directory. |
| `env` | `"inherit" \| Readonly<Record<string, string>>` | Inherit process environment or pass an explicit variable allowlist. |

- **Evaluated per spawn:** Capabilities with `scope: "run"` can read `@RunValue` fields inside `processSettings()`.
- **No shell:** Arguments are passed directly to `Bun.spawn` (`[...fixedArgs, ...args]`) without shell interpolation.

## `collect` vs. `stream`

Both `collect` and `stream` are `protected` methods called only by methods of your `ProcessCapability` subclass.

### `collect(args, timeoutMs?, input?)`

Buffers all output and resolves to `ProcessResult` (`{ exitCode: number, stdout: Buffer, stderr: string }`):

- Non-zero `exitCode` resolves normally — your capability interprets exit codes.
- Exceeding `timeoutMs` (defaults to `ProcessCapability.MAX_RUN_MS`) kills the process and throws `ProcessTimeoutError`.
- Keep `collect` for bounded outputs; use `stream` when output size is unbounded.

### `stream(args, take, timeoutMs, input?)`

Streams `stdout` chunks to `take(chunk: Uint8Array): boolean`:

- `timeoutMs` is required.
- Return `false` from `take` to stop reading and kill the process cleanly (`{ kind: "stopped" }`).
- Throwing inside `take` kills the process and rethrows your error.
- Process failures return a `ProcessOutcome` instead of throwing:

| `outcome.kind` | Meaning | Extra fields |
| --- | --- | --- |
| `"exited"` | Process exited on its own | `exitCode`, `stderr` |
| `"stopped"` | `take` returned `false` and killed the process | — |
| `"timed_out"` | Exceeded `timeoutMs` and was killed | `timeoutMs` |
| `"not_started"` | Spawn failed (e.g. executable missing) | `error`, `code?` (`"ENOENT"`, etc.) |

## Piping standard input

Both `collect` and `stream` accept an optional `input: Uint8Array` written to the child's `stdin` and closed immediately (passing `undefined` closes `stdin` empty):

```ts
const body = new TextEncoder().encode(commentMarkdown);
const result = await this.collect(["api", "--input", "-", path], 120_000, body);
```

- Pass `undefined` as `timeoutMs` in `collect(args, undefined, body)` to keep the default `MAX_RUN_MS` limit.
- Piping large payloads over `stdin` avoids OS argument-length limits and keeps sensitive text out of process listings (`ps`).

## Timeouts and safety limits

- **`ProcessCapability.MAX_RUN_MS` (`300_000` ms / 5 minutes):** Hard upper bound for both `collect` and `stream`. Passing `<= 0`, `NaN`, `Infinity`, or `> MAX_RUN_MS` throws `RangeError` without spawning anything.
- **What the timer covers:** The clock runs until the child exits **and** both `stdout` and `stderr` reach EOF. On expiry, `ProcessCapability` sends `SIGKILL`, drops pending stream reads, and awaits exit.
- **Child-of-child caveat:** `SIGKILL` targets only the spawned process, not grandchildren it forked.
- **`ProcessTimeoutError`:** Exposes `command`, `timeoutMs`, and `message` (`"<command> did not finish within <timeoutMs> ms and was killed"`). Arguments are omitted from `message` so external inputs never leak into error logs.
- **Relationship to harness `stepDeadline`:** Reaching a harness's `stepDeadline` stops waiting for the tool call, **not** the subprocess. Always set an appropriate `timeoutMs` on `collect`/`stream` calls.

> **Caution — Reserved `private` method names:** `ProcessCapability` declares `private` methods `finish`, `text`, and `spawn`. Never name a field or method `finish`, `text`, or `spawn` in a subclass (run `tsc --noEmit` to catch `TS2415` clashes before Bun executes the code).
