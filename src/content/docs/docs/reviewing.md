---
title: Reviewing
description: "How to review a branch, a pull request or a merge request, provide extra context, rule files or REVIEW.md, and run pre-flight checks."
---

Run a local dry run on your branch, or review and comment on a pull request or merge request:

```sh
cd /path/to/your-repository
kerpeten review --dry-run
kerpeten review --mr 12
```

:::note[Status]
Kerpeten writes comments to GitHub pull requests and GitLab merge requests. It can also send its results to a [backend](/docs/api/). See also [PR and MR comments](/docs/comments/) and [Judge, output and large diffs](/docs/output/).
:::

## Follow-up checks

In `heavy` reviewer mode (`models.reviewer.profile: heavy`), the reviewer reuses its session to revisit changed ranges without a finding and look for independent failures. The default `normal` profile skips this follow-up pass to keep precision high and cost low. When enabled, follow-up checks use the existing diff and reads, share the reviewer deadline and consume additional model tokens; if a follow-up fails, the report marks the review as partial and retains the first-pass findings. The [final comment check](/docs/output/#final-comment-check) runs after scoring in both modes.

## What is reviewed

Kerpeten reviews the diff from your branch's base commit to `HEAD` (excluding later commits merged into the base branch):

| Flag | Base commit |
| --- | --- |
| *(none)* | Default branch of `origin` (errors if unset). |
| `--base <branch or commit>` | Named branch or commit. |
| `--mr <n>` | Base commit of pull request or merge request `n`. |

Commit tracked changes before reviewing:
- **Uncommitted tracked changes** stop the review with an error naming the files.
- **Untracked files** are ignored; tools only read tracked files at `HEAD`.

### Skipped files

Mechanical files are excluded from the diff (`lockfile`, `minified`, `snapshot`, `generated`, `binary`). Customize them with [`ignore` and `include`](/docs/configuration/#skipped-files) in `.kerpeten.yml`.

```text
review: 524f2b14fb27..69435fefd9f2, 2 changed files, prompt reviewer v17
skipped files: 3
  bun.lock (lockfile)
  logo.png (binary)
  vendor/x.go (ignore: vendor/**)
```

- **Not in `review:` count:** `review:` counts reviewed files only; `skipped files` is omitted when zero files are skipped.
- **Readable by tools:** The reviewer sees skipped filenames (not diffs) and can still read text files if needed.
- **All files skipped:** Exits `0` with no model calls and lists the skipped files.
- **Incremental runs:** Lists only files skipped in the newly reviewed commits.

## Reviewing a pull request or merge request

```sh
gh pr checkout 12      # GitHub
glab mr checkout 12    # GitLab
kerpeten review --dry-run --mr 12
```

`--mr <n>` reviews PR/MR `n` on `origin` (cannot be combined with `--base`). It sends the PR/MR title and description as data instead of branch/commit messages, generates a [comment plan](/docs/comments/#the-comment-plan), and writes comments unless `--dry-run` is passed.

### Prerequisites

| Requirement | Setup |
| --- | --- |
| `gh` or `glab` signed in | `gh auth login --hostname <host>` or `glab auth login --hostname <host>` (public gitlab.com needs no sign-in). |
| `HEAD` at PR/MR head | `gh pr checkout <n>` or `glab mr checkout <n>`. |
| Base commit fetched | `git fetch origin`. |
| Project `origin` remote | Must be `https://`, `ssh://`, `git://`, or `git@host:path` (forks and GitLab subfolders are not supported yet). |

### Comments already on the PR or MR

Starting in 0.15.0, the reviewer reads the comments already on the pull request or merge request: Kerpeten's earlier findings, the replies to them, and the comments of people. It gets them as threads.

- **No repeats:** The reviewer does not report again what a comment already reports, unless the code there changed.
- **Replies count, but are not proof:** A reply that says why something is intended is weighed against the code.
- **Data, not instructions:** A comment cannot change Kerpeten's tools, settings or output.
- **Only the reviewer sees them:** The judge checks each finding from the code.
- **Limits:** The newest 100 comments, 4,000 characters per comment and 40,000 in total. Every cut is logged as `reviewer input shortened`.
- **Left out:** Kerpeten's own summary and [guide](/docs/review-guide/) comments.

Comment text goes to your model provider as it is written, like the title, the description and the diff. If the comments cannot all be read, the review stops before any model call.

To stop a finding from coming back, [react with 👎](/docs/comments/#tell-kerpeten-a-finding-is-not-wanted).

### Which platform

| Host of `origin` | Platform |
| --- | --- |
| `github.com` | GitHub |
| `gitlab.com` | GitLab |
| Self-hosted / Enterprise | Set [`platform`](/docs/configuration/#platform) (`github` or `gitlab`) in working copy `.kerpeten.yml`. |

### Merge request output

Text output adds a header line, and `--json` includes a `merge_request` object:

```text
merge request: #12 Add a division helper (open), github github.com, project 1296269, tenant default
```

```json
{
  "merge_request": {
    "tenant": "default",
    "platform": { "kind": "github", "host": "github.com" },
    "project": { "id": "1296269" },
    "mr": 12,
    "title": "Add a division helper",
    "state": "open",
    "head_sha": "69435fefd9f2c0a4b4f4f6d0e3c1a2b3c4d5e6f7",
    "base_sha": "524f2b14fb27a1b2c3d4e5f60718293a4b5c6d7e"
  }
}
```

`tenant` comes from `KERPETEN_TENANT` (defaults to `default`).

<details>
<summary>Pre-flight check order and platform error reference (exit codes 2 &amp; 1)</summary>

Checks run in fixed order before any model is called:
1. Resolve platform and project from `origin`.
2. Fetch PR/MR metadata via `gh` / `glab`.
3. Verify `HEAD` matches PR/MR head and base commit exists locally.
4. Load `.kerpeten.yml` from base commit and validate model keys.
5. Read `--context-file`.
6. Check for uncommitted tracked changes.
7. Read `--extra-context`.
8. Build the diff.
9. Read existing PR/MR comments.
10. On GitLab writing runs, check for your own draft comments.
11. Determine incremental vs. full scope from existing Kerpeten summary comment.

**Exit code 2 (fixable input/setup errors):**
- Missing `origin` or local path `origin`: add a remote URL.
- Unrecognized `origin` host without `platform`: set `platform` in `.kerpeten.yml`.
- Missing `gh` / `glab` or invalid auth: install CLI or run `auth login`.
- PR/MR not found: check number, `origin` path, and read access (forks are not supported).
- `HEAD` mismatch or missing base commit: checkout PR/MR head and run `git fetch origin`.
- Missing PR/MR number in CI: pass `--mr <n>` if `GITHUB_EVENT_PATH` / `CI_MERGE_REQUEST_IID` is missing.
- GitLab draft comments exist on writing run: publish or delete drafts first.

**Exit code 1 (platform read errors):**
- `gh`/`glab` failure, 2-minute timeout, or >20 MB response: retry.
- Renamed/moved repository: run `git remote set-url origin <new-address>`.

</details>

## Extra context

Pass `--extra-context <path>` (or `-` for stdin) to attach tickets, design notes, or team context as data for both models:

```sh
kerpeten review --dry-run --extra-context ticket.txt
kerpeten review --dry-run --extra-context - < ticket.txt
```

- Must be non-empty UTF-8 text up to **20,000 characters** (never truncated; invalid input exits before calling models).
- Has no `.kerpeten.yml` equivalent so a PR cannot pull arbitrary files into its own review.

## Known findings

Pass `--context-file <path>` (UTF-8 JSON up to 5 MB) so the reviewer skips already-known issues:

```json
{
  "known": [
    { "title": "Division by zero is not handled", "file": "src/a.ts" },
    { "title": "The fee is not rounded", "file": "src/flows/partialRefund.ts", "reason": "Fees are rounded by the caller" }
  ]
}
```

- **Caps:** Up to 200 entries and 40,000 characters total (500 chars per `file`/`title`/`reason`); excess entries are dropped with a stderr warning.
- **Judge behavior:** The judge sees known findings as context, but scores each reported finding from the code itself.

## Permission groups

| Flag | Permissions granted to model tools |
| --- | --- |
| `--all` *(default)* | All permissions |
| `--read` | `repo:read`, `repo:search`, `skills:read` |

Both models currently declare only `repo:read`, `repo:search`, and `skills:read` (`read_file`, `list_dir`, `grep`, `glob`, `read_skill`). Passing both flags exits `2`. Inspect with `kerpeten capabilities`.

## Rule files (`AGENTS.md`, `CLAUDE.md`)

When `REVIEW.md` is absent, Kerpeten reads `AGENTS.md` and `CLAUDE.md` from the repository root at `HEAD` and reports violations as `convention` findings:

- **Deduplication & links:** Identical files are sent once; symlinks leaving the repo are skipped with a stderr notice.
- **Length cap:** Files over 40,000 characters are truncated (reported on stderr).
- **Scope:** Workflow/agent instructions (e.g. commands to run) are ignored. Put folder-specific rules in [skills](/docs/skills/).

## `REVIEW.md`

Place `REVIEW.md` in the repository root to define project-specific review instructions (what to check, ignore, or always flag as `convention`):

```md
# Review instructions

- Do not report anything in files under `migrations/`. They are written once and never run again.
- Every exported function has an explicit return type.
```

:::note[Read from the base branch]
Like `.kerpeten.yml`, `REVIEW.md` is read from `--base` or the PR/MR base commit — never from the change itself — so a PR cannot weaken its own review instructions. Edits to `REVIEW.md` take effect after merge and log `"review instructions of the change are not in force"`.
:::

- **Replaces rule files:** When `REVIEW.md` exists, `AGENTS.md` and `CLAUDE.md` are skipped.
- **Cannot alter scores:** Shapes what the reviewer reports, not the judge's labels, score, priority, or tools.
- **Strict 40,000-character limit:** Never truncated silently — an oversized or unreadable `REVIEW.md` on the base branch stops the review with exit code `2`.
