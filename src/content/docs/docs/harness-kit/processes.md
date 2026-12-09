---
title: Subprocesses
description: "Run external commands safely from capabilities with ProcessCapability: no shell, stdin piping, streaming output and enforced timeouts."
---

Subprocesses live in `ProcessCapability` subclasses, giving every external command strict timeouts, zero shell interpolation, and easy test doubles.

```ts title="Git.ts"
const repoKey = runKey<string>("repo");

@Capability({ description: "Runs git in the repository of the run.", scope: "run" })
export class Git extends ProcessCapability {
  private static readonly LOG_TIMEOUT_MS = 10_000;

  @Use(repoKey)
  private readonly repo!: string;

  public async head(): Promise<string> {
    const result = await this.collect(["rev-parse", "HEAD"]);

    if (result.exitCode !== 0) throw new Error(`git rev-parse failed: ${result.stderr.trim()}`);

    return result.stdout.toString().trim();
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
    if (outcome.kind === "exited" && outcome.exitCode !== 0) throw new Error(`git log failed: ${outcome.stderr.trim()}`);

    return text.split("\n").filter((line) => line !== "").slice(0, max);
  }

  protected processSettings(): ProcessSettings {
    return { command: "git", fixedArgs: ["--no-pager"], cwd: this.repo, env: "inherit" };
  }
}
```

## `processSettings()`

Evaluated per spawn (so `scope: "run"` capabilities can read `@Use(runKey)` fields). Arguments pass directly to `Bun.spawn` (`[...fixedArgs, ...args]`) with no shell:

| Field | Type | Description |
| --- | --- | --- |
| `command` | `string` | Executable name or path. |
| `fixedArgs` | `readonly string[]` | Arguments prepended before every call's `args`. |
| `cwd` | `string` | Working directory. |
| `env` | `"inherit" \| Readonly<Record<string, string>>` | Inherit process env or supply an explicit allowlist. |

## `collect` vs. `stream`

Both are `protected` methods on `ProcessCapability`:

- **`collect(args, timeoutMs?, input?)`:** Buffers `stdout`/`stderr` until exit (bounded in duration by `timeoutMs`, default `ProcessCapability.MAX_RUN_MS`) and returns `{ exitCode, stdout, stderr }`. Non-zero exit codes resolve normally; exceeding `timeoutMs` sends `SIGKILL` and throws `ProcessTimeoutError`; spawn failures reject directly.
- **`stream(args, take, timeoutMs, input?)`:** Streams `stdout` chunks to `take(chunk)` (`timeoutMs` required). Returning `false` kills the process cleanly; throwing in `take` kills and rethrows. Returns `ProcessOutcome`:

| `outcome.kind` | Meaning | Extra fields |
| --- | --- | --- |
| `"exited"` | Process exited normally | `exitCode`, `stderr` |
| `"stopped"` | `take` returned `false` and killed process | — |
| `"timed_out"` | Exceeded `timeoutMs` and was killed | `timeoutMs` |
| `"not_started"` | Spawn failed (e.g. missing binary) | `error`, `code?` |

### Piping `stdin`

Pass `input: Uint8Array` as the third argument to `collect` (pass `undefined` for `timeoutMs` to keep the default limit) or fourth argument to `stream`:

```ts
const body = new TextEncoder().encode(commentMarkdown);
const result = await this.collect(["api", "--input", "-", path], 120_000, body);
```

## Timeouts and limits

- **`ProcessCapability.MAX_RUN_MS` (`300_000` ms / 5 min):** Hard cap for both `collect` and `stream`; values `<= 0`, `NaN`, `Infinity`, or `> MAX_RUN_MS` throw `RangeError`.
- **Timer scope:** Runs until the child exits **and** `stdout`/`stderr` reach EOF. `SIGKILL` targets only the direct child process, not forked grandchildren.
- **Safe error messages:** `ProcessTimeoutError` omits arguments from `.message` so external inputs never leak into logs.
- **Independent from `stepDeadline`:** Harness `stepDeadline` stops waiting for a tool call without killing the subprocess — always bound `collect`/`stream` timeouts explicitly.

:::caution[Reserved `private` method names]
`ProcessCapability` declares `private` methods `finish`, `text`, and `spawn`. Never reuse those names in a subclass (run `tsc --noEmit` to catch `TS2415` clashes).
:::
