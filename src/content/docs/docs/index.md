---
title: Getting started
description: "Install Kerpeten, set it up in a repository, run the first review and write its comments to a pull request or merge request."
---

Kerpeten reviews a code change with two models. The reviewer model reports defects. The judge model checks each finding against the code.

The models are yours to pick: a [local model](/docs/configuration/#local-models) on your own machine, any model on OpenRouter, Anthropic, OpenAI, your ChatGPT plan, or [another endpoint](/docs/configuration/#another-endpoint) that speaks one of their APIs. [Models](#models) lists what each one needs.

> **Status:** Kerpeten is at an early stage. It prints the findings in your terminal or [in your pipeline](/docs/ci/) log, and writes them to a GitHub pull request or a GitLab merge request as comments.

## First review

1. Install Kerpeten:

   ```sh
   npm install -g kerpeten
   ```

   It also needs [ripgrep](https://github.com/BurntSushi/ripgrep) (`rg`) on your `PATH`. The models search your code with it.

2. Set it up in the repository you want to review:

   ```sh
   cd /path/to/your-repository
   kerpeten init
   ```

   `init` asks for the provider and the model of the reviewer and of the judge, and for the comment language. It writes `.kerpeten.yml` to the root of the repository and tells you what is still missing: ripgrep, a key or a sign-in. [kerpeten init](/docs/configuration/#kerpeten-init) has the details.

3. Set the key of each provider you picked, with your key in the place of `<your key>`. For OpenRouter:

   ```sh
   export OPENROUTER_API_KEY="<your key>"
   ```

   Anthropic needs `ANTHROPIC_API_KEY` and OpenAI `OPENAI_API_KEY`, as [Models](#models) lists. For a ChatGPT plan, run `kerpeten auth login` instead. A [local model](/docs/configuration/#local-models) needs no account and no paid key.

4. Commit your work, then run the review from inside the repository:

   ```sh
   kerpeten review --dry-run
   ```

   `--dry-run` prints the findings and writes nothing.

5. To write the findings to a GitHub pull request or a GitLab merge request as comments, check it out and name it:

   ```sh
   gh pr checkout 12      # on GitHub
   glab mr checkout 12    # on GitLab
   kerpeten review --mr 12
   ```

   The comments come from the account `gh` or `glab` is signed in with. [Reviewing](/docs/reviewing/#writing-the-comments-to-a-pull-request) says what is written.

## What you get

One block for each finding. This is the start of the output of a run on a small test repository:

```text
review: 524f2b14fb27..69435fefd9f2, 2 changed files, prompt reviewer v12
findings: 4
- src/flows/partialRefund.ts:10-10 [bug] The handling fee is not rounded down to whole cents.
  verdict verified, impact broken, trigger normal, fix_effort easy, origin introduced, priority P1, score 75, action inline
  For a request of 100 cents the 1.5% fee is taken as 1.5 cents instead of being rounded down to 1 cent. The flow returns 98.5 cents instead of 99.
  fix Round the handling fee down to whole cents before you take it from the refund.
```

The reviewer wrote the finding and the `fix`. The judge marked the facts, from `verdict` to `origin`. Kerpeten worked out the `priority` and the `score`, which goes from 0 to 100, and `action inline` means the finding scores high enough for a comment on its line. [Reviewing](/docs/reviewing/#output) explains every field.

## What is reviewed

| Flag | The review covers |
| --- | --- |
| None | The commits of your branch that are not on the default branch of `origin` |
| `--base <branch or commit>` | The same, from another base |
| `--mr <n>` | GitHub pull request `n` or GitLab merge request `n` of the project the `origin` remote names, with its title and description. Kerpeten reads it through the GitHub CLI (`gh`) or the GitLab CLI (`glab`). Without `--dry-run` it writes its comments to the pull request or merge request. In a CI job for a pull request or merge request it can be left out: Kerpeten takes the number from the job |

[Reviewing](/docs/reviewing/#what-is-reviewed) has the details.

## Models

| Model | What it needs |
| --- | --- |
| A local model: Ollama, LM Studio, llama.cpp, vLLM or another server on your machine | `provider: openai` with the server's `base_url`. See [Local models](/docs/configuration/#local-models) |
| `openrouter`: any model OpenRouter serves | `OPENROUTER_API_KEY` |
| `anthropic` | `ANTHROPIC_API_KEY` |
| `openai` | `OPENAI_API_KEY` |
| `chatgpt` | A sign-in with `kerpeten auth login`; the requests count against your [ChatGPT plan](/docs/chatgpt-plan/) |

A model of `anthropic`, `openai` or `openrouter` can also send its requests to [another endpoint](/docs/configuration/#another-endpoint) that speaks the same API. A `chatgpt` model cannot.

## How it works

1. **Change.** Kerpeten takes the diff between the base and `HEAD`.
2. **Reviewer.** The reviewer model reads the diff, the project's [`REVIEW.md`](/docs/reviewing/#reviewmd) or rule files, and any repository [skills](/docs/skills/), looks into the repository with its read-only tools and writes down every defect it suspects, also one it is not sure of: checking is the judge's work. A large diff is [split into parts](/docs/reviewing/#a-large-diff-in-parts), each reviewed in a session of its own.
3. **Filter.** Findings that point to a file or to lines that do not exist are dropped, and so are findings that repeat one of an earlier part.
4. **Judge.** The findings go to the judge model one after the other, and each one is judged by itself: the judge's work on one finding is no part of what it sees for the next. The judge asks of every finding whether the defect is real, checks it against the code and labels it `verified`, `unverified` or `refuted`.
5. **Scorer.** The labels become a score from 0 to 100. The score decides what happens to the finding: a comment on its line, a line in the summary, or nothing.
6. **Comment plan.** For a pull request or merge request, Kerpeten decides which findings become comments on lines of the diff, which go to the one summary comment and which are already written.
7. **Comments.** Without `--dry-run`, Kerpeten writes the plan to the pull request or merge request: the line comments together, then the summary comment. With `--dry-run` it only shows the plan.

## Commands

| Command | What it does |
| --- | --- |
| `kerpeten init` | Asks for the models and the comment language, writes `.kerpeten.yml` and checks the setup |
| `kerpeten review --dry-run [--full] [--base <rev>] [--mr <n>] [--context-file <path>] [--extra-context <path or ->] [--json] [--read \| --all]` | Reviews the change and prints the findings. Writes nothing |
| `kerpeten review --mr <n> [--full] [--context-file <path>] [--extra-context <path or ->] [--json] [--read \| --all]` | Reviews pull request or merge request `n`, writes its comments to it and prints the findings |
| `kerpeten auth login \| logout \| status [--models]` | Signs in with ChatGPT for models with `provider: chatgpt` |
| `kerpeten self-check` | Checks the build without the network: prints the version and hash of each prompt in the build and runs one scripted model round trip |
| `kerpeten capabilities` | Lists what the build can reach (git, the file system, other processes) with the permission each one needs, the permission groups, and the harnesses with the permissions they list |

The flags of `review`:

| Flag | What it does |
| --- | --- |
| `--dry-run` | Writes nothing; prints the findings and, with `--mr`, the comments it would write |
| `--full` | With `--mr`: reviews the whole pull request or merge request again, not only the [new commits](/docs/reviewing/#a-later-run). Without `--mr` a review always covers the whole change |
| `--base <rev>`, `--mr <n>` | [What is reviewed](/docs/reviewing/#what-is-reviewed) |
| `--context-file <path>` | Findings that are already known, which the reviewer does not report again. See [Known findings](/docs/reviewing/#known-findings) |
| `--extra-context <path or ->` | Text from outside the repository. See [Extra context](/docs/reviewing/#extra-context) |
| `--json` | Prints the result as JSON |
| `--read`, `--all` | The [permission group](/docs/reviewing/#permission-groups) of the models' tools. `--all` when neither is given |

`kerpeten self-check` prints one line per prompt and one for the round trip:

```text
self-check: reviewer prompt v12 embedded, sha256 <hash>
self-check: judge prompt v12 embedded, sha256 <hash>
self-check: model SDK round trip passed: tool call, tool result and structured output
```

When the round trip fails, it prints `self-check: model SDK round trip: <error>` on stderr and ends with exit code 1.

`kerpeten --help` or `-h` prints the usage of every command. `kerpeten --version` or `-v` prints the version.

## Platforms

npm picks the ready binary for your machine.

| System | Build |
| --- | --- |
| Linux, x64 and arm64, glibc | Yes |
| macOS, arm64 | Yes |
| Windows, Intel Macs, a musl Linux such as Alpine | Not yet. The `kerpeten` command stops with an error that says so |

Node.js 18 or later is needed only for the small launcher that starts the binary.
