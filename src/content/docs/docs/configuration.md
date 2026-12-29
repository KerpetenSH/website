---
title: Configuration
description: "The settings in .kerpeten.yml: models, keys, other endpoints, the platform, limits, scoring and thresholds; kerpeten init and the log."
---

Kerpeten reads `.kerpeten.yml` (max 1 MiB) from the repository root. Only `models` is required:

```yaml
models:
  reviewer:
    provider: openrouter
    model: <model-id>
  judge:
    provider: openrouter
    model: <model-id>
```

Run `kerpeten init` to generate it interactively, then commit `.kerpeten.yml` so the team shares one configuration.

### ChatGPT example

Kerpeten uses this pairing for its own reviews. Run `kerpeten auth login` and check `kerpeten auth status --models` for availability before choosing these models. The [benchmark](https://kerpeten.sh/benchmarks/) reports the cost and accuracy of each judge separately.

```yaml
models:
  reviewer:
    provider: chatgpt
    model: gpt-6.3-astra
  judge:
    provider: chatgpt
    model: gpt-6-luna
    effort: max
limits:
  max_judge_parallel: 3
```

## Settings overview

| Key | Purpose | Default |
| --- | --- | --- |
| [`models`](#models) | Reviewer and judge models, and an optional `guide` model | *(required)* |
| [`platform`](#platform) | `github` or `gitlab` for `--mr` | Auto-detected from `origin` |
| [`comment_language`](#comment-language) | Language tag for finding text | `en` |
| [`ignore`](#skipped-files) / [`include`](#skipped-files) | Extra skipped files or forced-included files | Built-in skip rules only |
| [`skills`](#skills) | `paths` holding repository [skills](/docs/skills/) | `[".kerpeten/skills"]` |
| [`mcp`](#mcp-servers) | [MCP servers](/docs/mcp/) whose skills and tools a review may use | *(none)* |
| [`guide`](#review-guide) | `enabled`: write a [review guide](/docs/review-guide/) on the PR or MR | `false` |
| [`extra_reviews`](#extra-reviews) | Up to three [extra reviews](/docs/extra-reviews/) with a prompt of your own | *(none)* |
| [`limits`](#limits) | Tool call, duration, parallelism, and line-comment caps | Unlimited calls, 60m, 4/1 parallel, 10 inline |
| [`scoring`](#scoring) | Weights for impact, trigger, hard fix, and unverified penalty | See [Scoring](#scoring) |
| [`thresholds`](#thresholds) | Minimum scores for `inline` and `summary` | `60` / `30` |
| [`openrouter`](#openrouter) | `zdr`: zero data retention on OpenRouter | `zdr: true` |

## Which file a review reads

:::note[Read from the base branch]
A review reads `.kerpeten.yml` from `--base` (or the PR/MR base commit) rather than the change itself, preventing a PR from ignoring files, raising thresholds, or redirecting API keys.
:::

- **Edits to `.kerpeten.yml`:** Take effect after merge (logged as `"configuration of the change not in force"` and noted in the summary comment).
- **First-time setup:** If the base branch has no valid `.kerpeten.yml`, Kerpeten falls back to the working copy (`config_from=change`).
- **With a backend:** The settings of your [organization](/docs/api/#settings-rules-and-skills-of-an-organization) stand under those of the file. The address of the backend is never read from the file.
- **One exception:** [`platform`](#platform) is read from the working copy because the PR is fetched before its base commit is known.

## `kerpeten init`

Prompts for reviewer/judge providers, models, and `comment_language`, writes `.kerpeten.yml` (never overwriting an existing file), and checks `rg` and credentials. Can be scripted via stdin:

```sh
printf '%s\n' 4 "<model-id>" y en | kerpeten init
```

<details>
<summary>kerpeten init validation and error cases</summary>

- Exits `2` without writing if `.kerpeten.yml` already exists, cwd is not a git work tree, or stdin ends/fails before all answers are read.
- Answers are capped at 1,000 characters. Does not configure local models or custom `base_url`s (write those by hand).

</details>

## Requirements

- [ripgrep](https://github.com/BurntSushi/ripgrep) (`rg`) on `PATH`.
- Provider API key (`OPENROUTER_API_KEY`, `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`) or `kerpeten auth login` for [`chatgpt`](/docs/chatgpt-plan/). Local models take any non-empty key.

Keys and trusted endpoints are verified before any model is called.

## Models

| Field | Values |
| --- | --- |
| `provider` | `openrouter`, `anthropic`, `openai` (also for [local models](#local-models)), or `chatgpt` |
| `model` | Provider model ID |
| `max_output_tokens` | Optional, `1–1000000` (not allowed for `chatgpt`) |
| `context_window` | Optional, `16000–10000000` tokens (overrides provider lookup / 200k default) |
| `effort` | Optional: `low`, `medium`, `high` (`chatgpt` and Anthropic `claude-haiku-5-5` also accept `xhigh`, `max`) |
| `profile` | Reviewer only, optional: `normal` (default: concise prompt, skips follow-up, defaults `max_tool_calls` to `24`) or `heavy` (deeper multi-pass prompt, follow-up pass, unlimited default `max_tool_calls`) |
| `base_url`, `api_key_env` | Optional, for [another endpoint](#another-endpoint) (not allowed for `chatgpt`) |

- **Omitting `max_output_tokens`:** OpenAI/OpenRouter send no cap; Anthropic uses its known model limit (required when using a custom `base_url` or unknown Anthropic model ID).
- **Choosing `models.reviewer.profile`:** Kerpeten defaults to `normal`, which delivers high precision and lower cost across both frontier and smaller models (see the [benchmark](https://kerpeten.sh/benchmarks/)). Override its 24-call default with `limits.max_tool_calls`, or set `profile: heavy` for deeper multi-pass recall with the follow-up pass and no default tool-call cap.

### The context window

Diff part sizes follow the smaller of the reviewer's and judge's context window; compaction follows each session's own model window:

1. `context_window` in `.kerpeten.yml` (`from=config`)
2. Provider lookup (`anthropic` / `openrouter`; `from=provider`)
3. `200,000` tokens fallback (`openai` / `chatgpt` / local / failed lookup; `from=default`)

### The prompt cache

Both models write findings and verdicts via notebook tools with no separate final JSON request, keeping the prompt prefix cacheable:

- **`anthropic`:** Places 4 cache breakpoints (instructions, change description, open diff part, latest message).
- **`chatgpt` / `openai`:** Sends session cache keys/headers (or a shared system-message breakpoint on GPT-5.6+ via OpenAI's endpoint).
- **`openrouter`:** Sends `x-session-id` for sticky routing and keeps at most one cache mark per tool message on its own endpoint.

## Another endpoint

Point `anthropic`, `openai`, or `openrouter` at a compatible endpoint using `base_url` (`https://`, or `http://` on localhost) and `api_key_env`:

```yaml
models:
  reviewer:
    provider: openai
    model: <model-id>
    base_url: https://llm.example.com/v1
    api_key_env: EXAMPLE_API_KEY
  judge:
    provider: openai
    model: <model-id>
    base_url: https://llm.example.com/v1
    api_key_env: EXAMPLE_API_KEY
```

```sh
export EXAMPLE_API_KEY="<your key>"
export KERPETEN_TRUSTED_ENDPOINTS=EXAMPLE_API_KEY=https://llm.example.com/v1
```

<details>
<summary>api_key_env and KERPETEN_TRUSTED_ENDPOINTS rules</summary>

- `KERPETEN_TRUSTED_ENDPOINTS` (comma- or space-separated `<KEY_NAME>=<base_url>` or `<KEY_NAME>=<provider>`) prevents a repo config from exfiltrating keys to untrusted hosts.
- `api_key_env` must match `^[A-Z][A-Z0-9_]*_API_KEY$` (max 128 chars) and cannot start with `CI_`, `GITHUB_`, `GITLAB_`, `GLAB_`, `GH_`, `KERPETEN_`, `ACTIONS_`, or `RUNNER_`.

</details>

## Local models

Use `provider: openai` with any OpenAI-compatible local server (`http://localhost`, `127.0.0.1`, or `[::1]`):

```yaml
models:
  reviewer:
    provider: openai
    model: qwen3-coder
    base_url: http://localhost:11434/v1
    api_key_env: LOCAL_API_KEY
  judge:
    provider: openai
    model: qwen3-coder
    base_url: http://localhost:11434/v1
    api_key_env: LOCAL_API_KEY
```

```sh
export LOCAL_API_KEY=local
export KERPETEN_TRUSTED_ENDPOINTS=LOCAL_API_KEY=http://localhost:11434/v1
```

| Server | Default `base_url` |
| --- | --- |
| Ollama | `http://localhost:11434/v1` |
| LM Studio | `http://localhost:1234/v1` |
| llama.cpp `llama-server` | `http://localhost:8080/v1` |
| vLLM | `http://localhost:8000/v1` |

Pick a model that reliably supports tool calling and structured outputs.

## OpenRouter

`openrouter.zdr` defaults to `true`, requesting zero-data-retention endpoints on OpenRouter's own API. Set `openrouter: { zdr: false }` to disable it.

## Platform

Set `platform: github` or `platform: gitlab` for self-hosted/Enterprise `origin` hosts when running `kerpeten review --mr` (auto-detected for `github.com` and `gitlab.com`).

## Comment language

`comment_language` sets the finding language via a BCP-47 tag (e.g. `en`, `tr`, `pt-BR`; defaults to `en`). Fixed UI headings (`Fix`, summary header) remain English.

## Skipped files

Built-in rules automatically exclude mechanical files from the diff:

| Rule | Examples |
| --- | --- |
| `lockfile` | `*.lock`, `package-lock.json`, `pnpm-lock.yaml`, `bun.lockb`, `go.sum`, `Cargo.lock` |
| `minified` | `*.min.{js,mjs,cjs,css}`, `*.map` |
| `snapshot` | `__snapshots__/`, `*.snap` |
| `generated` | `generated/`, `*.generated.*`, `*.pb.go`, `*_pb2.py`, `*_pb2_grpc.py` |
| `binary` | Any file git treats as binary |

Extend or override with `ignore` and `include` (up to 200 patterns each, matched case-sensitively from repo root; no leading `/`, `./`, or `!`):

```yaml
ignore:
  - "vendor/**"
  - "db/migrations/**"
include:
  - "**/bun.lock"   # include wins over built-in rules, binary, and ignore
```

Use `include: ["**"]` to review every changed file. (In 0.3.0+, `ignore` appends to built-in rules rather than replacing them.)

## Test code

Test code is reviewed alongside implementation files in folder order. Only meaningless assertions or tests that fail to verify what they claim are flagged (`bug`); missing tests are never reported. (The old `tests` config key was removed in `0.11.0`.)

## Skills

`skills.paths` lists folders containing repository [skills](/docs/skills/) (defaults to `[".kerpeten/skills"]`; pass `[]` to disable). Up to 10 relative folder paths; missing folders are ignored, and earlier entries win on name collisions.

```yaml
skills:
  paths:
    - .kerpeten/skills
    - .claude/skills
```

## MCP servers

`mcp` lists up to five HTTP [MCP servers](/docs/mcp/). Each needs its entry in `KERPETEN_TRUSTED_ENDPOINTS` (`<token_env>=<url>`, or `MCP=<url>` without a token).

```yaml
mcp:
  - name: acme
    url: https://mcp.acme.internal/mcp
    token_env: ACME_MCP_TOKEN
    tools: [search_docs]
```

## Review guide

`guide.enabled` turns on the [review guide](/docs/review-guide/), a comment that says in which order to read the change. `models.guide` takes the same fields as `models.reviewer`; without it the reviewer's model writes the guide.

```yaml
guide:
  enabled: true
models:
  guide:            # optional, next to reviewer and judge
    provider: openrouter
    model: <model-id>
```

## Extra reviews

`extra_reviews` adds up to three [reviews of your own](/docs/extra-reviews/), each with a name and a `prompt`. The judge only says whether their findings are valid: [scoring](#scoring) and [thresholds](#thresholds) do not apply to them. Each one costs about as much as another normal review.

```yaml
extra_reviews:
  performance:
    prompt: |
      You review only performance. Look for queries inside loops,
      lists without a limit, and work repeated for every request.
```

## Limits

All limits are optional:

```yaml
limits:
  max_tool_calls: 40                  # per diff part (1-1000; default 24 on normal profile, unlimited on heavy)
  max_duration_minutes: 60            # whole reviewer stage (1-360; default 60)
  max_reviewer_parallel: 4            # concurrent part sessions (1-16; 1 = single session)
  max_judge_tool_calls: 15            # per finding (1-1000; default unlimited)
  max_judge_parallel: 1               # concurrent judge sessions (1-16; 1 = one cached session)
  max_judge_duration_minutes: 60      # whole judge stage (1-360; default 60)
  max_inline_comments: 10             # max inline PR/MR comments (0-100; default 10)
```

### One session or many

- **`max_reviewer_parallel: 4` (default):** Reviews parts concurrently. Set `1` for [one sequential session](/docs/output/#a-large-diff-in-parts) that carries repository context across parts.
- **`max_judge_parallel: 1` (default):** Runs all findings through [one prompt-cached session](/docs/output/#the-judge), isolating each finding cleanly. Raise to parallelize many findings at higher token cost.
- **On limit hit:** Models exhausting `max_tool_calls` / `max_judge_tool_calls` get one extra notebook-only step; time limits end the stage as `PARTIAL` and keep already-written notes. Git commands have a fixed 120s timeout.

## Scoring

```text
score = impact − trigger_penalty − hard_fix_penalty   (halved if unverified)
```

```yaml
scoring:
  impact:
    security_vuln: 100
    data_loss: 100
    broken_core: 90
    broken: 75
    security_hardening: 45
    degraded: 45
    cosmetic: 15
  trigger_penalty:
    unusual: 20
    unknown: 5
  hard_fix_penalty: 10       # skipped for security_vuln, data_loss, broken_core
  convention: 45             # minimum starting score for verified rule violations
  unverified_multiplier: 0.5
```

- `refuted` and unverified `cosmetic` findings score `0`. Final scores clamp to `0–100`.
- Examples: verified `broken` + `normal` + `easy` = `75` (`inline`); verified `broken` + `unusual` + `hard` = `45` (`summary`); unverified `data_loss` + `normal` = `50` (`summary`).

## Thresholds

```yaml
thresholds:
  inline: 60     # >= inline becomes a line comment
  summary: 30    # >= summary goes in the summary comment; lower is stored only
```

Precedence rules applied before thresholds:
- Unverified findings never post inline (`broken`+ with `open_question` go to `summary`; others stay `stored`).
- `pre_existing` or `unknown`-origin defects go to `summary` at most.
- `refuted` findings are always `stored`.

## The log

Logs go to stderr (findings go to stdout). Control verbosity with `KERPETEN_LOG_LEVEL` (`debug`, `info` [default], `warn`, `error`):

```text
2026-11-29T10:00:00.000Z INFO "review started" command=review mode=local-branch provider=anthropic ...
```
