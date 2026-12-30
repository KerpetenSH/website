---
title: Getting started
description: "Install Kerpeten, set it up in a repository, run the first review and write its comments to a pull request or merge request."
---

Kerpeten reviews a code change with two models: a **reviewer** finds defects and a **judge** verifies each finding against the code. Use [local models](/docs/configuration/#local-models), OpenRouter, Anthropic, OpenAI, your [ChatGPT plan](/docs/chatgpt-plan/), or [another endpoint](/docs/configuration/#another-endpoint).

:::note[Status]
Kerpeten prints findings in your terminal or [pipeline](/docs/ci/) log and posts comments to GitHub pull requests and GitLab merge requests.
:::

To review pull requests in a desktop app instead of a terminal, see [Kerpeten Studio](/docs/studio/).

## First review

1. **Install Kerpeten** (also requires [ripgrep](https://github.com/BurntSushi/ripgrep) `rg` on `PATH`):

   ```sh
   npm install -g kerpeten
   ```

2. **Initialize in your repository** (`init` writes `.kerpeten.yml` and checks credentials):

   ```sh
   cd /path/to/your-repository
   kerpeten init
   ```

3. **Set your provider key** (e.g. `OPENROUTER_API_KEY`, `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`), or run `kerpeten auth login` for a ChatGPT plan:

   ```sh
   export OPENROUTER_API_KEY="<your key>"
   ```

4. **Commit your changes and run a dry run:**

   ```sh
   kerpeten review --dry-run
   ```

5. **Post comments to a PR or MR** (checks out the head commit first):

   ```sh
   gh pr checkout 12 && kerpeten review --mr 12     # GitHub
   glab mr checkout 12 && kerpeten review --mr 12   # GitLab
   ```

## Example output

```text
review: 524f2b14fb27..69435fefd9f2, 2 changed files, prompt reviewer v12
findings: 4
- src/flows/partialRefund.ts:10-10 [bug] The handling fee is not rounded down to whole cents.
  verdict verified, impact broken, trigger normal, fix_effort easy, origin introduced, priority P1, score 75, action inline
  For a request of 100 cents the 1.5% fee is taken as 1.5 cents instead of being rounded down to 1 cent. The flow returns 98.5 cents instead of 99.
  fix Round the handling fee down to whole cents before you take it from the refund.
```

See [Judge, output and large diffs](/docs/output/#output) for every output field and `--json` format.

## How a review works

1. **Diff:** Computes changes from `--base` (default: `origin`'s default branch) or `--mr <n>` to `HEAD`.
2. **Reviewer:** Reads the diff, [`REVIEW.md`](/docs/reviewing/#reviewmd) or rule files, and [skills](/docs/skills/), inspects files via read-only tools, and records suspected defects. [Large diffs](/docs/output/#a-large-diff-in-parts) split into parts.
3. **Filter:** Drops out-of-range findings and merges those that describe the same defect.
4. **Judge:** Verifies each finding independently (`verified`, `unverified`, `refuted`) and marks objective labels.
5. **Scorer:** Turns labels into a `0–100` score and action (`inline`, `summary`, `stored`).
6. **Comments:** Plans and writes line comments + one summary comment on `--mr` runs (unless `--dry-run`).

## Models

| Model | Auth / Config |
| --- | --- |
| Local (Ollama, LM Studio, llama.cpp, vLLM) | `provider: openai` + `base_url`; see [Local models](/docs/configuration/#local-models) |
| `openrouter` | `OPENROUTER_API_KEY` |
| `anthropic` | `ANTHROPIC_API_KEY` |
| `openai` | `OPENAI_API_KEY` |
| `chatgpt` | `kerpeten auth login` ([ChatGPT plan](/docs/chatgpt-plan/)) |

## Commands and flags

| Command | Purpose |
| --- | --- |
| `kerpeten init` | Interactively writes `.kerpeten.yml` and checks setup |
| `kerpeten review [flags]` | Reviews branch or PR/MR (`--dry-run` prints without writing) |
| `kerpeten auth login \| logout \| status [--models]` | Manages ChatGPT plan sign-in |
| `kerpeten self-check` | Offline check: prints prompt hashes and runs a scripted model round trip |
| `kerpeten capabilities` | Lists built-in capabilities, permission groups, and harness permissions |

| `review` flag | Effect |
| --- | --- |
| `--dry-run` | Prints findings and planned comments without writing |
| `--full` | On `--mr`, reviews the full PR/MR instead of only [new commits](/docs/comments/#incremental-reviews-a-later-run) |
| `--base <rev>` / `--mr <n>` | Sets review target ([Reviewing](/docs/reviewing/#what-is-reviewed)) |
| `--context-file <path>` | JSON list of [known findings](/docs/reviewing/#known-findings) to skip |
| `--extra-context <path or ->` | Attaches [external context](/docs/reviewing/#extra-context) as data |
| `--json` | Outputs structured JSON |
| `--read` / `--all` | Selects [permission group](/docs/reviewing/#permission-groups) (default `--all`) |

## Platforms

Prebuilt binaries ship via npm for **Linux (`x64` / `arm64`, glibc)** and **macOS (`arm64`)** (requires Node.js 18+ for the launcher). Windows, Intel Macs, and musl/Alpine are not supported yet.
