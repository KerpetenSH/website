---
title: Kerpeten in a pipeline
description: "What a pipeline job needs to run a Kerpeten review, what the job prints, writes and returns."
---

Run `kerpeten review` in CI for every pull request or merge request to log findings, save JSON artifacts, or post PR/MR comments.

Start from a ready template:
- [GitHub Actions](/docs/ci/github-actions/)
- [GitLab CI](/docs/ci/gitlab-ci/)

:::note[Status]
Kerpeten posts comments to GitHub pull requests and GitLab merge requests. ChatGPT plan logins do not run in CI (they require a local browser); use an API key provider.
:::

## Job requirements

| Requirement | Setup |
| --- | --- |
| **OS & binary** | `npm install -g kerpeten` on Linux `x64`/`arm64` glibc (Debian/Ubuntu; no Alpine/musl build). Pin versions with `kerpeten@0.11.0`. |
| **ripgrep** | `rg` on `PATH` (e.g. `apt-get install -y ripgrep`). |
| **`.kerpeten.yml`** | Generated via `kerpeten init` and committed (read from the [base branch](/docs/configuration/#which-file-a-review-reads)). |
| **Provider key** | `OPENROUTER_API_KEY`, `ANTHROPIC_API_KEY`, or `OPENAI_API_KEY` as a CI secret. |
| **Full git history** | Unshallow clone (`fetch-depth: 0` / `GIT_DEPTH: 0`) checked out at the PR/MR head commit with a clean tree. |

## `--base` vs. `--mr`

| | `--base <sha>` | `--mr <n>` *(auto-detected in GitHub/GitLab CI)* |
| --- | --- | --- |
| **Needs** | `git` only | `gh` or `glab` + token (`pull-requests: write` / `api`) |
| **Reviewer sees** | Commit messages | PR/MR title and description |
| **Comments** | Dry-run only (no comments) | Generates [comment plan](/docs/comments/#the-comment-plan) & posts unless `--dry-run` |

```sh
kerpeten review --dry-run --base <base-commit>   # dry run with git only
kerpeten review --mr <number>                    # review & comment (omit --mr in GitHub/GitLab MR jobs)
```

## Output and exit codes

Findings go to stdout (text or `--json`); logs and errors go to stderr.

| Exit code | Meaning |
| --- | --- |
| `0` | Review finished and all planned comments were written. |
| `1` | Model/platform failure or a comment failed to write (findings still print to stdout). |
| `2` | Fixable config/input issue (missing key, missing `.kerpeten.yml`, dirty tree, wrong `HEAD`). |

## Fail the job on a strong finding

Findings do not fail the job on their own. To fail CI when any finding qualifies for an inline comment:

```sh
kerpeten review --dry-run --base <base-commit> --json > review.json
jq -e '[.findings[] | select(.action == "inline")] | length == 0' review.json
```

## Cost, forks & security

- **Cost:** Reviewer runs once per diff part; judge runs once per surviving finding. Empty diffs make zero model calls.
- **Forks:** Most CI platforms withhold secrets on fork PRs; the example workflows skip fork runs so jobs don't fail on missing keys.
- **Read-only models:** Models only receive read/search tools and never see CI env vars, edit files, or post comments directly.
