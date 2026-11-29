---
title: Configuration
description: "The settings in .kerpeten.yml: models, keys, other endpoints, the platform, limits, scoring and thresholds."
---

Kerpeten reads its settings from `.kerpeten.yml` in the root of the repository you review. Only `models` is required:

```yaml
models:
  reviewer:
    provider: anthropic
    model: <model-id>
  judge:
    provider: anthropic
    model: <model-id>
```

- `kerpeten init` writes the file for you from a few questions, or you write it by hand. `init` never changes a `.kerpeten.yml` that is already there.
- Commit the file, so that everyone on the project reviews with the same settings.

## The settings

| Key | What it sets | Left out |
| --- | --- | --- |
| [`models`](#models) | The reviewer model and the judge model | Required |
| [`platform`](#platform) | `github` or `gitlab`, for `kerpeten review --mr` | The host of `origin` decides |
| [`comment_language`](#comment-language) | The language of the findings | `en` |
| [`ignore`](#skipped-files) | More changed files to leave out of the diff | Only the built-in rules apply |
| [`include`](#skipped-files) | Changed files that are always reviewed | None |
| [`limits`](#limits) | Tool calls, time and line comments | No tool call limit, 60 minutes, 10 line comments |
| [`scoring`](#scoring) | The points each label of the judge gives a finding | See [Scoring](#scoring) |
| [`thresholds`](#thresholds) | The scores for the actions `inline` and `summary` | 60 and 20 |

## Requirements

- [ripgrep](https://github.com/BurntSushi/ripgrep) (`rg`) on `PATH`.
- A key for the reviewer's provider and one for the judge's provider: `OPENROUTER_API_KEY`, `ANTHROPIC_API_KEY` or `OPENAI_API_KEY`. When both models share a provider, one key serves both.
- For a `chatgpt` model, a sign-in in place of the key; see [ChatGPT plan](/docs/chatgpt-plan/).

The command checks the key and the endpoint of both models before it calls either one. When one is missing or not trusted, it stops with a usage error:

```text
kerpeten review: the reviewer API key is missing; set ANTHROPIC_API_KEY
```

## Models

| Field | What it is |
| --- | --- |
| `provider` | `anthropic`, `openai`, `openrouter` or `chatgpt` |
| `model` | The model id as the provider writes it |
| `max_output_tokens` | Optional, 1-1000000 |
| `effort` | Optional, `low`, `medium` or `high`. A `chatgpt` model also takes `xhigh` and `max` |
| `base_url`, `api_key_env` | Optional, for [another endpoint](#another-endpoint) |

A `chatgpt` model takes no `max_output_tokens`, no `base_url` and no `api_key_env`. [ChatGPT plan](/docs/chatgpt-plan/) tells what it takes.

### Without max_output_tokens

Left out, Kerpeten sets no limit of its own:

| Model | What happens |
| --- | --- |
| OpenAI, OpenRouter | The request has no limit |
| Anthropic | The request gets the limit of the model. Anthropic's API needs one on every request |
| Anthropic behind another `base_url` | The limit of that model is not known, so the setting is required. Without it the review stops before any model is called |
| A model on Anthropic's own API that the SDK does not know yet | The first request fails with an error that asks for the setting |

### Answers that come back wrong

When the final answer of the reviewer or the judge comes back empty or does not fit the expected form, the same request is sent again, up to three times in all. If all three fail:

- a reviewer without an answer ends the review with an error,
- a judge without an answer leaves a `judge_error` on that finding.

## Another endpoint

A model of `anthropic`, `openai` or `openrouter` can send its requests to another address that speaks the same API.

1. Give the model a `base_url` and an `api_key_env`:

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

2. Set the key, with your key in the place of `<your key>`, and list the pair as trusted:

   ```sh
   export EXAMPLE_API_KEY="<your key>"
   export KERPETEN_TRUSTED_ENDPOINTS=EXAMPLE_API_KEY=https://llm.example.com/v1
   ```

| Setting | Rule |
| --- | --- |
| `base_url` | Must start with `https://` |
| `api_key_env` | The variable that holds the key for the address. Its name must end in `_API_KEY` |
| `KERPETEN_TRUSTED_ENDPOINTS` | Lists each pair as `<KEY_NAME>=<base_url>`. Several entries are separated by a comma or a space |

The list is there so that a `.kerpeten.yml` in a repository cannot send your key to an address you did not choose.

A model that only has a key name other than the provider default, and no `base_url`, is listed as `<KEY_NAME>=<provider>`.

## Platform

`platform` names the kind of platform of the repository, `github` or `gitlab`, for [`kerpeten review --mr`](/docs/reviewing/#reviewing-a-pull-request-or-merge-request).

```yaml
platform: gitlab
```

- Left out, the host of the `origin` remote decides: `github.com` is GitHub and `gitlab.com` is GitLab.
- Any other host needs the key, for example a GitLab of your own or GitHub Enterprise.
- The key decides the kind of platform only. The host and the project always come from `origin`; see [Which platform](/docs/reviewing/#which-platform).
- A review without `--mr` does not need the key.
- Kerpeten [writes comments](/docs/reviewing/#writing-the-comments-to-a-pull-request) on both platforms: to a GitHub pull request and to a [GitLab merge request](/docs/reviewing/#on-gitlab).

## Comment language

`comment_language` is the language the findings are written in, as a language tag such as `en`, `tr` or `pt-BR`. It is `en`, English, when left out.

```yaml
comment_language: tr
```

The fixed texts of a comment, such as the heading of the summary, are Turkish for `tr`, with or without a region, and English for every other language.

## Skipped files

Kerpeten leaves mechanical files out of the diff the models read: files a tool writes and nobody reads line by line. These rules are always on:

| Rule | Files |
| --- | --- |
| `lockfile` | `*.lock` files such as `yarn.lock`, `bun.lock` and `Cargo.lock`, and `package-lock.json`, `npm-shrinkwrap.json`, `pnpm-lock.yaml`, `bun.lockb`, `go.sum`, `go.work.sum`, `packages.lock.json`, `gradle.lockfile`, `.terraform.lock.hcl`, `Package.resolved` |
| `minified` | `*.min.js`, `*.min.mjs`, `*.min.cjs`, `*.min.css`, and the source maps of scripts and style sheets, such as `app.js.map` |
| `snapshot` | `__snapshots__/` folders and `*.snap` files |
| `generated` | `generated/` folders, `*.generated.*`, `*.pb.go`, `*_pb2.py`, `*_pb2_grpc.py` |
| `binary` | Every file git calls binary |

- The rules match in any folder.
- Not in the list: `dist/`, `build/`, `vendor/`, `node_modules/` and database migrations. Add them with `ignore` when your project needs it.

Two lists change what is skipped:

```yaml
ignore:
  - "vendor/**"
  - "db/migrations/**"
include:
  - "**/bun.lock"
```

- **`ignore` skips more files.** It adds to the built-in rules and never replaces them.
- **`include` brings a file back.** A changed file that matches `include` is always reviewed. It wins over the built-in rules, over binary and over `ignore`.
- `include` is not a list of the only files to review. A file that matches no pattern is reviewed as before.
- `include: ["**"]` reviews every changed file.

How a pattern is read:

- It is matched against the path from the repository root. Upper and lower case differ.
- `**/` also matches in the root: `**/*.lock` matches `bun.lock` and `apps/web/yarn.lock`. `*.lock` alone matches only in the root.
- It must not start with `/`, `./` or `!`. There is no negation; use `include`.
- A renamed file is matched by its new path.

A review [lists every skipped file](/docs/reviewing/#skipped-files) with its rule.

> **Upgrading from 0.3.0:** `ignore` used to replace a default of two patterns. Now it adds to the built-in rules, so `ignore: []` no longer means "review everything". Write `include: ["**"]` for that.

## Limits

All limits are optional:

```yaml
limits:
  max_tool_calls: 40                  # tool calls of the reviewer, 1-1000; left out, there is no limit
  max_duration_minutes: 60            # time for the reviewer, 1-360; 60 when left out
  max_judge_tool_calls: 15            # tool calls per judge call, 1-1000; left out, there is no limit
  max_judge_parallel: 4               # judge calls at the same time, 1-16; 1 runs them one after another
  max_judge_duration_minutes: 60      # time for the whole judge stage, 1-360; 60 when left out
  max_inline_comments: 10             # comments on lines per review, 0-100; 10 when left out
```

- Neither model has a tool call limit unless one is set.
- Both time limits are 60 minutes when left out. They are there to end a stuck run.
- The judge has its own limits beside the reviewer's, so neither model can spend the other's share.
- The judge's time starts when the judge stage starts. So the longest run is the reviewer's time plus the judge's.

### When a limit is reached

| What happens | What Kerpeten does |
| --- | --- |
| A judge limit ends the judge stage | The review counts as partial. The findings left unjudged keep a `judge_error` |
| A tool call is still running when a model's time is up | Kerpeten stops waiting for it and asks the model for its answer with what it has. The review counts as partial and keeps its findings |

### Line comments

`max_inline_comments` is the most line comments one run writes, and the most [the comment plan](/docs/reviewing/#the-action-of-each-finding) of a dry run has. When more findings qualify, the ones with the highest score keep their lines and the others go to the summary comment. With `0`, every finding that would be written goes there.

### The fixed limit for git

A git command that Kerpeten runs gets two minutes. This limit cannot be set. A git that takes longer is stopped, and the command ends with exit code 1 and one line:

```text
kerpeten review: git log did not finish within 120 s and was stopped
```

`kerpeten init` reports a stuck git the same way and asks no question.

## Scoring

The judge gives every finding four labels. `scoring` sets the points of each label, and the score of a finding comes from them:

```text
score = (priority + nature + fix_effort) × verdict
```

The score is rounded to two decimals and is at most 100. A finding the judge `refuted` always scores 0 and is only stored.

```yaml
scoring:
  priority:
    P0: 60            # 60 when left out
    P1: 35            # 35 when left out
    P2: 10            # 10 when left out
  nature:
    critical: 25      # 25 when left out
    edge_case: 5      # 5 when left out
  fix_effort:
    easy: 10          # 10 when left out
    hard: 0           # 0 when left out
  verdict:
    verified: 1       # 1 when left out
    unverified: 0.5   # 0.5 when left out
```

| Label | Values | Range of the points |
| --- | --- | --- |
| `priority` | `P0`, `P1`, `P2` | 0-100 |
| `nature` | `critical`, `edge_case` | 0-100 |
| `fix_effort` | `easy`, `hard` | 0-100 |
| `verdict` | `verified`, `unverified` | 0-1, a multiplier |

- Every value is optional. A value left out keeps its default, so you can set only the ones you change.
- Points take at most two decimals.
- No other key is allowed in the block.

With the defaults, a verified `P0` `critical` finding that is `easy` to fix scores 60 + 25 + 10 = 95 and becomes a line comment. The same finding `unverified` scores 47.5 and goes to the summary.

## Thresholds

The `thresholds` set the scores for the actions `inline` and `summary` (see [the output](/docs/reviewing/#output)). [Scoring](#scoring) tells how the score of a finding comes about.

```yaml
thresholds:
  inline: 60     # 60 when left out
  summary: 20    # 20 when left out
```

| Score | What happens to the finding |
| --- | --- |
| `inline` or more | It becomes a comment on its line |
| `summary` or more | It goes into the summary comment |
| Lower | It is only stored |

`summary` must not be above `inline`.
