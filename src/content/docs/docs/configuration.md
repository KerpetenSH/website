---
title: Configuration
description: "The settings in .kerpeten.yml: models, keys, other endpoints, the platform, limits, scoring and thresholds; kerpeten init and the log."
---

Kerpeten reads its settings from `.kerpeten.yml` in the root of the repository you review. Only `models` is required:

```yaml
models:
  reviewer:
    provider: openrouter
    model: <model-id>
  judge:
    provider: openrouter
    model: <model-id>
```

- The models can be any you like: a [local model](#local-models), a model on OpenRouter, Anthropic, OpenAI, your [ChatGPT plan](/docs/chatgpt-plan/) or [another endpoint](#another-endpoint). With the default `openrouter.zdr: true`, only OpenRouter models that have an endpoint with zero data retention run; see [OpenRouter](#openrouter).
- [`kerpeten init`](#kerpeten-init) writes the file for you from a few questions, or you write it by hand. `init` never changes a `.kerpeten.yml` that is already there.
- Commit the file, so that everyone on the project reviews with the same settings.
- The file may be at most 1,048,576 bytes (1 MiB).

Without the file, a review stops with exit code 2. It names both places it looked in, your working copy and [the base commit](#which-file-a-review-reads):

```text
kerpeten review: invalid configuration: /path/to/your-repository/.kerpeten.yml: not found; models.reviewer and models.judge must be configured
kerpeten review: invalid configuration: <commit>:.kerpeten.yml: not found
```

## Which file a review reads

A review reads `.kerpeten.yml` from the branch the change goes into, not from the change: the commit of `--base`, or the base commit of the pull request or merge request. So a pull request cannot weaken its own review: it cannot ignore its own files, raise the thresholds or send a model key to another endpoint.

- **A change that edits the file.** It is reviewed with the file of the base branch, and its settings are in force once it is merged. The log warns `"configuration of the change not in force" file=.kerpeten.yml base=<commit>`, the [summary comment](/docs/reviewing/#the-summary-comment) says so, and [`config.change_differs`](/docs/reviewing/#json) is `true` in the JSON output.
- **A base branch without the file.** When that commit has no `.kerpeten.yml`, or one that cannot be used (not valid, not UTF-8 or larger than 1 MiB), the review takes the file of your working copy. The first pull request that adds the file needs that. The log warns `"configuration taken from the change" file=.kerpeten.yml base=<commit> reason=<why>`, and the summary comment says so.
- **The same settings in other words.** A change that only reorders or reformats the file changes no setting, and nothing is said.
- **`platform` is the one exception.** The [`platform`](#platform) key is read from your working copy, because the pull request is read before its base commit is known. A wrong value there makes the review fail; it cannot make it weaker.
- **Trying a setting.** A setting you change in your working copy is not in force while the base branch has a usable file. Merge the change of `.kerpeten.yml` first.
- **Which commit.** The same one [`REVIEW.md`](/docs/reviewing/#reviewmd) is read from. For a pull request it is the commit the platform names as the base, which can be older than the last commit of the base branch.
- **A repository git cannot read.** When git cannot read the base commit, the review stops with exit code 1. It does not take the file of the change for that.
- **In the log.** The `"review started"` line has `config_from=base` or `config_from=change`.

## kerpeten init

`kerpeten init` asks a few questions on standard output and writes `.kerpeten.yml` to the root of the git repository:

1. The provider of the reviewer, as a number: ChatGPT plan, Anthropic, OpenAI or OpenRouter.
2. The model of the reviewer. For a ChatGPT plan you pick it by number from the models of your plan when you are signed in; otherwise you type the model id.
3. Whether the judge uses the same provider and model, `y` or `n`. With `n` it asks the provider and the model of the judge too.
4. The comment language, as a tag such as `en`, `tr` or `de`.

An answer that is not valid gets a short reason, and the question is asked again. Then `init` checks the setup, prints `ok:` or `missing:` for ripgrep and for each key or sign-in, and ends with exit code 0, also when something is missing.

It reads the answers line by line from standard input, so it can be scripted. This sets up OpenRouter for both models, with English comments:

```sh
printf '%s\n' 4 "<model-id>" y en | kerpeten init
```

`init` does not ask about a local model or another endpoint. For those, write `.kerpeten.yml` by hand as [Local models](#local-models) shows.

It stops with exit code 2 and writes nothing when:

| Case | Message |
| --- | --- |
| `.kerpeten.yml` is already there | `` <path> already exists; init does not change it. Edit it by hand, or remove it and run `kerpeten init` again `` |
| The directory is not in a git repository | `` <directory> is not inside a git work tree; run `kerpeten init` inside the repository you want to review `` |
| Standard input ends before the last answer | `standard input ended before every question was answered; no file was written` |
| Standard input cannot be read or is not UTF-8 | The reason, then `; no file was written` |

An answer may be at most 1,000 characters. A longer one is refused with `The answer is too long.` and the question is asked again.

## The settings

| Key | What it sets | Left out |
| --- | --- | --- |
| [`models`](#models) | The reviewer model and the judge model | Required |
| [`platform`](#platform) | `github` or `gitlab`, for `kerpeten review --mr` | The host of `origin` decides |
| [`comment_language`](#comment-language) | The language of the findings | `en` |
| [`ignore`](#skipped-files) | More changed files to leave out of the diff | Only the built-in rules apply |
| [`include`](#skipped-files) | Changed files that are always reviewed | None |
| [`skills`](#skills) | `paths`: the folders that hold the project's [skills](/docs/skills/) | `.kerpeten/skills` |
| [`limits`](#limits) | Tool calls, time and line comments | No tool call limit, 60 minutes, 10 line comments |
| [`scoring`](#scoring) | The points behind the score of a finding | See [Scoring](#scoring) |
| [`thresholds`](#thresholds) | The scores for the actions `inline` and `summary` | 60 and 30 |
| [`openrouter`](#openrouter) | `zdr`: zero data retention for OpenRouter models | `zdr: true` |
| `backend` | `url`: the address of the [backend](/docs/api/) | None |

`backend.url` is accepted and checked: an `http://` or `https://` URL of at most 2,048 characters, without a user or a password. Nothing uses it yet.

## Requirements

- [ripgrep](https://github.com/BurntSushi/ripgrep) (`rg`) on `PATH`.
- A key for the reviewer's provider and one for the judge's provider: `OPENROUTER_API_KEY`, `ANTHROPIC_API_KEY` or `OPENAI_API_KEY`. When both models share a provider, one key serves both. A [local model](#local-models) takes any value that is not empty.
- For a `chatgpt` model, a sign-in in place of the key; see [ChatGPT plan](/docs/chatgpt-plan/).

The command checks the key and the endpoint of both models before it calls either one. When one is missing or not trusted, it stops with a usage error:

```text
kerpeten review: the reviewer API key is missing; set OPENROUTER_API_KEY
```

## Models

| Field | What it is |
| --- | --- |
| `provider` | `openrouter`, `anthropic`, `openai` or `chatgpt`. A [local model](#local-models) uses `openai` |
| `model` | The model id as the provider writes it |
| `max_output_tokens` | Optional, 1-1000000 |
| `context_window` | Optional, 16000-10000000: the size of the model's [context window](#the-context-window) in tokens |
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

### The context window

The context window is how many tokens a model can read in one request. Kerpeten uses its size for two things: how much diff [one part](/docs/reviewing/#a-large-diff-in-parts) holds, and when a long session is [compacted](/docs/reviewing/#when-a-session-fills-its-context-window). A part must fit the reviewer and the judge, so its size follows the smaller of the two windows. Each session is compacted by the window of its own model.

The size comes from the first of these that gives one:

| Where it comes from | When |
| --- | --- |
| `context_window` of the model in `.kerpeten.yml` | Always, when it is set. The provider is then not asked |
| The provider | `anthropic` and `openrouter` say the size for a model. Kerpeten asks once per model, before the model's first session |
| 200,000 tokens | `openai`, `chatgpt` and a [local model](#local-models) do not say it. So does a model the provider does not know, and a request that failed |

```yaml
models:
  reviewer:
    provider: openai
    model: <model-id>
    context_window: 400000
```

- The log line `context window` says the size and where it came from: `from=config`, `from=provider` or `from=default`.
- Set `context_window` when the log says `from=default` and the window of your model is not 200,000 tokens. With a number that is too high, a part can be larger than the model reads, and a session is compacted only when the provider has refused a request as too long. With one that is too low, the parts are smaller and a session is compacted earlier than it must be.
- A request to the provider that fails does not stop the review. The log has the warning `context window not read from the provider` with the error, and the 200,000 tokens count.

### Answers that come back wrong

Both the reviewer and the judge write their findings or labels to a notebook with tool calls (`write_note`, `list_notes`, `remove_note`), rather than sending a separate final JSON request.

- If a model calls `write_note` with invalid fields, the tool returns the validation error in the same conversation so the model can fix the call and try again.
- If a reply is cut off at `max_output_tokens`, the step fails with `model_error`.
- A reviewer that ends with no findings after a failure stops the review with an error; a judge that ends without writing labels leaves a `judge_error` on that finding.

### The prompt cache

Each reviewer session and each judge session sends its requests so that the provider can read the repeated start of the prompt from its cache, and notebook tools keep the prompt prefix cacheable with no separate final request:

| Provider | What the requests carry |
| --- | --- |
| `chatgpt` | The session's own cache key (`prompt_cache_key`) and session headers (`session-id`, `thread-id`) on every request |
| `openai` on OpenAI's own endpoint | GPT-5.6 and later: a cache breakpoint after the system message, so parallel sessions share it. Earlier models: the session's own cache key on every request |
| `openrouter` | The session's id in the `x-session-id` header on every request, so that OpenRouter keeps the session on one upstream provider. On OpenRouter's own endpoint, at most one cache mark per tool message |
| `openai` behind another `base_url` | Nothing for the cache |

An `anthropic` session marks four places for the cache: the end of its instructions, the description of the change, the diff of the part it is on, and its newest message. What a [compaction](/docs/reviewing/#when-a-session-fills-its-context-window) drops comes after the diff, so the request after it reads the diff from the cache. So does every [finding of one judge session](/docs/reviewing/#the-judge).

The usage lines show `cache read` and `cache write` when the provider reports them; see [Usage](/docs/reviewing/#usage).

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
| `base_url` | Must start with `https://`. Plain `http://` is allowed only for this machine: `localhost`, `127.0.0.1` or `[::1]`. No user or password in it, and at most 2,048 characters |
| `api_key_env` | The variable that holds the key for the address. See the rule for its name below |
| `KERPETEN_TRUSTED_ENDPOINTS` | Lists each pair as `<KEY_NAME>=<base_url>`. Several entries are separated by a comma or a space |

The list is there so that a `.kerpeten.yml` in a repository cannot send your key to an address you did not choose.

A model that only has a key name other than the provider default, and no `base_url`, is listed as `<KEY_NAME>=<provider>`.

The name in `api_key_env`:

- matches `^[A-Z][A-Z0-9_]*_API_KEY$`: upper case letters, digits and `_`, starting with a letter and ending in `_API_KEY`,
- has at most 128 characters,
- does not start with `CI_`, `GITHUB_`, `GITLAB_`, `GLAB_`, `GH_`, `KERPETEN_`, `ACTIONS_` or `RUNNER_`, so that it cannot name a variable of the pipeline, the platform or Kerpeten.

## Local models

A model server on your own machine works when it speaks the OpenAI API: [Ollama](https://ollama.com), [LM Studio](https://lmstudio.ai), the `llama-server` of [llama.cpp](https://github.com/ggml-org/llama.cpp), [vLLM](https://docs.vllm.ai) and others. No account is needed. When the reviewer and the judge are both local, no model request leaves your machine; with a remote judge, the findings and the code the judge reads go to that judge. A review that writes its comments to a pull request or merge request still sends them to GitHub or GitLab; `--dry-run` writes nothing. A plain `http://` address is accepted for `localhost`, `127.0.0.1` and `[::1]`; this needs Kerpeten 0.6.0 or later.

1. Start the server and pull a model. For Ollama:

   ```sh
   ollama pull qwen3-coder
   ```

2. Point both models at it with `provider: openai`:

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

3. Set a key and list the pair as trusted. The server does not check the key, but Kerpeten needs one that is not empty:

   ```sh
   export LOCAL_API_KEY=local
   export KERPETEN_TRUSTED_ENDPOINTS=LOCAL_API_KEY=http://localhost:11434/v1
   ```

| Server | `base_url` |
| --- | --- |
| Ollama | `http://localhost:11434/v1` |
| LM Studio | `http://localhost:1234/v1` |
| llama.cpp `llama-server` | `http://localhost:8080/v1` |
| vLLM | `http://localhost:8000/v1` |

- `model` is the name the server knows the model by, for Ollama the name you pulled.
- The models call tools and must answer in a fixed form, so pick a model that supports tool calls. A small model may give weak findings or fail to answer in that form.
- The reviewer and the judge can be different: for example a local reviewer and a judge on OpenRouter.
- A server on another machine needs `https://`, as in [Another endpoint](#another-endpoint).

## OpenRouter

`openrouter.zdr` is `true` when left out. Then each request of a model with `provider: openrouter` asks OpenRouter to use only endpoints with zero data retention (OpenRouter's `provider.zdr` option).

- It applies to an `openrouter` model without a `base_url`. A model behind another `base_url`, and the other providers, send no such option.
- It holds for the reviewer and the judge alike.
- To turn it off:

  ```yaml
  openrouter:
    zdr: false
  ```

- The block takes no other key.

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

The fixed texts of a comment, such as the heading of the summary and the word `Fix`, are English for every language.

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

Each list holds at most 200 patterns. A pattern has 1 to 512 characters and no control characters.

How a pattern is read:

- It is matched against the path from the repository root. Upper and lower case differ.
- `**/` also matches in the root: `**/*.lock` matches `bun.lock` and `apps/web/yarn.lock`. `*.lock` alone matches only in the root.
- It must not start with `/`, `./` or `!`. There is no negation; use `include`.
- A renamed file is matched by its new path.

A review [lists every skipped file](/docs/reviewing/#skipped-files) with its rule.

> **Upgrading from 0.3.0:** `ignore` used to replace a default of two patterns. Now it adds to the built-in rules, so `ignore: []` no longer means "review everything". Write `include: ["**"]` for that.

## Test code

The reviewer reads changed test code like any other code, wherever it stands: in a test file, or beside the code as in Rust or Zig. A test with an assertion that cannot fail, or a test that never checks what its name says, is a finding of the category `bug`. A test that could be stricter or cover more cases is not reported, and neither is a missing test.

Test files are filled into the [parts](/docs/reviewing/#a-large-diff-in-parts) of a review together with the code, in folder order.

> **Upgrading from 0.11.0:** test files used to go into parts of their own, and a `tests` key marked more files as tests. Both are gone. A `.kerpeten.yml` that still has `tests` stops the review: `/tests: this key is no longer read; test files are reviewed in the same parts as the code, so remove the key`.

## Skills

`skills.paths` names the folders of the repository that hold your [skills](/docs/skills/):

```yaml
skills:
  paths:
    - .kerpeten/skills
    - .claude/skills
```

- **Left out.** The one folder `.kerpeten/skills`.
- **`paths: []`.** The repository gives no skills.
- **How many.** At most 10 folders.
- **How a folder is written.** As a directory from the repository root, with 1 to 512 characters: no `/` at the start or the end, no `.` or `..` part, no backslash, no `~` at the start, no drive letter and no `.git` part. Any other text stops the review with exit code 2.
- **A folder that does not exist.** It gives no skill and is no error.
- **The same name twice.** When two folders hold a skill of one name, the skill of the folder that is written first is used.
- **Which file.** The key is read from [the base commit](#which-file-a-review-reads) like the rest of the file, so a change cannot name other folders for its own review.

## Limits

All limits are optional:

```yaml
limits:
  max_tool_calls: 40                  # tool calls of the reviewer for each part of the diff, 1-1000; left out, there is no limit
  max_duration_minutes: 60            # time for the whole reviewer stage, 1-360; 60 when left out
  max_reviewer_parallel: 4            # 1-16; reviewer sessions at the same time, one for each part; 1 reviews all parts in one session
  max_judge_tool_calls: 15            # tool calls of the judge for each finding, 1-1000; left out, there is no limit
  max_judge_parallel: 1               # 1-16; 1 labels all findings in one session, more gives each finding its own session
  max_judge_duration_minutes: 60      # time for the whole judge stage, 1-360; 60 when left out
  max_inline_comments: 10             # comments on lines per review, 0-100; 10 when left out
```

- Neither model has a tool call limit unless one is set.
- Both time limits are 60 minutes when left out. They are there to end a stuck run.
- The judge has its own limits beside the reviewer's, so neither model can spend the other's share.
- The judge's time starts when the judge stage starts. So the longest run is the reviewer's time plus the judge's.

### One session or many

A large diff is [split into parts](/docs/reviewing/#a-large-diff-in-parts). By default each part is reviewed in a session of its own, four at the same time, and one judge session labels all the findings.

- `max_reviewer_parallel` is the most reviewer sessions that run at the same time, 4 when left out. The others wait for a free place. A lower number is slower and puts less load on the provider at once.
- `max_reviewer_parallel: 1` is another way of work: [one session reviews the whole change](/docs/reviewing/#one-session-for-the-whole-change). It gets the parts one after the other, and what it has read of the repository helps it with the next part. The description of the change is sent once. The parts are worked through in order, so a large review takes longer: raise `max_duration_minutes` when it ends as partial with `time_budget`.
- `max_judge_parallel: 1`, the default, is one judge session. [Every finding starts from the start of that session](/docs/reviewing/#the-judge), so the judge sees a finding as a session of its own would, and reads the change and the diff from the prompt cache.
- A higher `max_judge_parallel` gives each finding a judge session of its own, and at most that many run at the same time. That is faster with many findings and costs more: sessions that start at the same time each pay for the change and the diff, since none of them can read what another is still writing to the cache.
- With one judge session the findings are worked through in order. Raise `max_judge_duration_minutes` when the judge stage ends as partial with `time_budget`.

> **Upgrading from 0.11.0:** `max_judge_parallel` was 4 when left out, and every finding had a judge session of its own. Set it to 4 to keep that. `max_reviewer_parallel` is 4 as before.

### Limits of a review in parts

- `max_tool_calls` holds for each part on its own, in one session and in many. A review of three parts can make three times as many tool calls. `max_judge_tool_calls` holds for each finding in the same way.
- `max_duration_minutes` holds for the whole reviewer stage. It counts from the start of the review. A part that would start after the time is up is not started, and its files are listed as not reviewed.
- `max_reviewer_parallel` and `max_judge_parallel` count sessions, not requests: one session sends one request at a time.
- A diff that is one part runs one session.

### When a limit is reached

| What happens | What Kerpeten does |
| --- | --- |
| A judge limit ends the judge stage | The review counts as partial. The findings left unjudged keep a `judge_error` |
| The reviewer's time ends in a part of a review in parts, or before a part started | The review counts as partial. The files of that part, and of every part that was not started, are [listed as not reviewed](/docs/reviewing/#files-that-were-not-reviewed). The findings written until then are kept |
| A model uses up `max_tool_calls` or `max_judge_tool_calls` | The model gets one final step in which only notebook tools run so it can write what it has found |
| A tool call is still running when a model's time is up | Kerpeten stops waiting for it, ends the session at once as partial, and keeps any findings already written to the notebook |

### Line comments

`max_inline_comments` is the most line comments one run writes, and the most [the comment plan](/docs/reviewing/#the-action-of-each-finding) of a dry run has. When more findings qualify, the ones with the highest score keep their lines and the others go to the summary comment. With `0`, every finding that would be written goes there.

### The fixed limit for git

A git command that Kerpeten runs gets two minutes. This limit cannot be set. A git that takes longer is stopped, and the command ends with exit code 1 and one line:

```text
kerpeten review: git log did not finish within 120 s and was stopped
```

`kerpeten init` reports a stuck git the same way and asks no question.

## Scoring

The judge [marks facts](/docs/reviewing/#what-the-judge-marks) about each finding. Kerpeten turns them into a score with fixed rules:

```text
score = impact points − trigger penalty − hard fix penalty
```

then halved for a finding that is not verified.

```yaml
scoring:
  impact:
    security_vuln: 100       # 100 when left out
    data_loss: 100           # 100 when left out
    broken_core: 90          # 90 when left out
    broken: 75               # 75 when left out
    security_hardening: 45   # 45 when left out
    degraded: 45             # 45 when left out
    cosmetic: 15             # 15 when left out
  trigger_penalty:
    unusual: 20              # 20 when left out
    unknown: 5               # 5 when left out
  hard_fix_penalty: 10       # 10 when left out
  convention: 45             # 45 when left out
  unverified_multiplier: 0.5 # 0.5 when left out
```

- **Impact** gives the starting points.
- **Trigger** takes points off: 20 for an `unusual` trigger, 5 for an `unknown` one.
- **A hard fix** takes 10 off, except for `security_vuln`, `data_loss` and `broken_core`: a defect that is hard to fix is not less important.
- **Convention:** a verified finding that breaks a written project rule starts from at least 45.
- **Not verified:** the score is multiplied by 0.5 and rounded to a whole number. A `trigger: unknown` counts as not verified too, because the callers were not readable. A `cosmetic` finding that is not verified scores 0.
- **Refuted:** a `refuted` finding scores 0.
- The score is never below 0 or above 100. A verified score keeps up to two decimals.
- Every value is optional; a value left out keeps its default. No other key is allowed in the block.

| Values | Range |
| --- | --- |
| `impact`, `trigger_penalty`, `hard_fix_penalty`, `convention` | 0-100, with at most two decimals |
| `unverified_multiplier` | 0-1 |

Three examples with the defaults:

| Finding | Score | Action |
| --- | --- | --- |
| Verified, `broken`, `normal` trigger, easy fix | 75 | Line comment |
| Verified, `broken`, `unusual` trigger, hard fix | 75 − 20 − 10 = 45 | Summary |
| Unverified, `data_loss`, `normal` trigger | 100 × 0.5 = 50 | Summary, with its open question |

> **Upgrading from 0.3.0:** the old keys `scoring.priority`, `scoring.nature`, `scoring.fix_effort` and `scoring.verdict` stop the review with an error that names the new keys. The default of `thresholds.summary` moved from 20 to 30.

## Thresholds

The `thresholds` set the scores for the actions `inline` and `summary` (see [the output](/docs/reviewing/#output)). [Scoring](#scoring) tells how the score of a finding comes about.

```yaml
thresholds:
  inline: 60     # 60 when left out
  summary: 30    # 30 when left out
```

| Score | What happens to the finding |
| --- | --- |
| `inline` or more | It becomes a comment on its line |
| `summary` or more | It goes into the summary comment |
| Lower | It is only stored |

Both are 0-100, with at most two decimals. `summary` must not be above `inline`.

Three rules come before the thresholds:

- A finding that is not verified never gets a line comment. When its impact is `broken` or heavier and the judge named an open question, it goes to the summary, which shows the question. Every other one is only stored.
- A defect that was there before the change (`origin: pre_existing`), or whose origin is not known, goes to the summary at most: a score for a line comment takes it to the summary instead, never out of it.
- A `refuted` finding is only stored.

## The log

Kerpeten writes its log to standard error, one line per event. The result of a review goes to standard output.

```text
2026-11-29T10:00:00.000Z INFO "review started" command=review mode=local-branch provider=anthropic ...
```

`KERPETEN_LOG_LEVEL` sets the lowest level that is shown:

| Value | Shown |
| --- | --- |
| `debug` | Every line |
| `info` | `info`, `warn` and `error`. The default |
| `warn` | `warn` and `error` |
| `error` | `error` only |

Upper and lower case both work. Any other value counts as `info`.
