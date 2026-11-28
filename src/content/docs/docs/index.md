---
title: Getting started
description: "Install Kerpeten, set it up in a repository and run the first review."
---

Kerpeten reviews a code change with two models. The reviewer model reports defects. The judge model checks each finding against the code.

> **Status:** Kerpeten is at an early stage. It prints the findings in your terminal or [in your pipeline](/docs/ci/) log. `review` needs `--dry-run`. It does not write comments on a pull request or merge request yet.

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

   `init` asks for the provider and the model of the reviewer and of the judge, and for the comment language. It writes `.kerpeten.yml` to the root of the repository and tells you what is still missing: ripgrep, a key or a sign-in.

3. Set the key of your provider, with your key in the place of `<your key>`:

   ```sh
   export ANTHROPIC_API_KEY="<your key>"
   ```

   For a ChatGPT plan, run `kerpeten auth login` instead.

4. Commit your work, then run the review from inside the repository:

   ```sh
   kerpeten review --dry-run
   ```

## What you get

One block for each finding. This is the start of the output of a real run on a small test repository:

```text
review: 524f2b14fb27..69435fefd9f2, 2 changed files, prompt reviewer v4
findings: 4
- src/flows/partialRefund.ts:10-10 [bug] The handling fee is not rounded down to whole cents.
  verdict verified, priority P1, nature critical, fix_effort easy, score 70, action inline
  For a request of 100 cents the 1.5% fee is taken as 1.5 cents instead of being rounded down to 1 cent. The flow returns 98.5 cents instead of 99.
  fix Round the handling fee down to whole cents before you take it from the refund.
```

The reviewer wrote the finding and the `fix`. The judge gave the `verdict`. The `score` goes from 0 to 100, and `action inline` means a posted review would comment on that line. [Reviewing](/docs/reviewing/#output) explains every field.

## What is reviewed

| Flag | The review covers |
| --- | --- |
| None | The commits of your branch that are not on the default branch of `origin` |
| `--base <branch or commit>` | The same, from another base |
| `--mr <n>` | GitHub pull request `n` or GitLab merge request `n` of the project the `origin` remote names, with its title and description. Kerpeten reads it through the GitHub CLI (`gh`) or the GitLab CLI (`glab`) |

[Reviewing](/docs/reviewing/#what-is-reviewed) has the details.

## Models

| `provider` | What it needs |
| --- | --- |
| `anthropic` | `ANTHROPIC_API_KEY` |
| `openai` | `OPENAI_API_KEY` |
| `openrouter` | `OPENROUTER_API_KEY` |
| `chatgpt` | A sign-in with `kerpeten auth login`; the requests count against your [ChatGPT plan](/docs/chatgpt-plan/) |

A model of `anthropic`, `openai` or `openrouter` can also send its requests to [another endpoint](/docs/configuration/#another-endpoint) that speaks the same API. A `chatgpt` model cannot.

## How it works

1. **Change.** Kerpeten takes the diff between the base and `HEAD`.
2. **Reviewer.** The reviewer model reads the diff and the rule files, looks into the repository with its read-only tools and reports findings.
3. **Filter.** Findings that point to a file or to lines that do not exist are dropped.
4. **Judge.** Each finding goes to the judge model in its own call. The judge checks it against the code and labels it `verified`, `unverified` or `refuted`.
5. **Scorer.** The labels become a score from 0 to 100. The score decides what a posted review would do with the finding: a comment on its line, a line in the summary, or nothing.
6. **Comment plan.** For a pull request or merge request, Kerpeten decides which findings would become comments on lines of the diff and which go to the one summary comment. Nothing is posted yet.

## Commands

| Command | What it does |
| --- | --- |
| `kerpeten init` | Asks for the models and the comment language, writes `.kerpeten.yml` and checks the setup |
| `kerpeten review --dry-run [--base <rev>] [--mr <n>] [--context-file <path>] [--extra-context <path or ->] [--json]` | Reviews the change and prints the findings |
| `kerpeten auth login \| logout \| status [--models]` | Signs in with ChatGPT for models with `provider: chatgpt` |
| `kerpeten self-check` | Checks the build without the network |
| `kerpeten capabilities` | Lists what the build can reach (git, the file system, other processes) with the permission each one needs, the permission groups, and the harnesses with the permissions they list |

## Platforms

npm picks the ready binary for your machine.

| System | Build |
| --- | --- |
| Linux, x64 and arm64, glibc | Yes |
| macOS, arm64 | Yes |
| Windows, Intel Macs, a musl Linux such as Alpine | Not yet. The `kerpeten` command stops with an error that says so |

Node.js 18 or later is needed only for the small launcher that starts the binary.
