---
title: PR and MR comments
description: "Comment plans, line vs. summary comments, marking a finding as not wanted with 👎, GitHub and GitLab writing, incremental reviews and write error handling."
---

When reviewing with `--mr <n>`, Kerpeten builds a **comment plan** deciding whether each finding becomes an inline comment, a summary entry, or stays stored only.

- With `--dry-run`, the plan is printed without writing anything.
- Without `--dry-run`, Kerpeten writes line comments and one summary comment to the PR or MR.

```text
comment plan: 1 line comments, 2 in the summary, 0 already written, 0 known from a thumbs-down, 1 stored
comments written: 1 line comments, summary comment github:issue_comment/3051872264
```

## The comment plan

### Actions per finding

Rules apply in this exact order:

| Action | When |
| --- | --- |
| `suppressed_known` | An earlier Kerpeten line comment with the same [fingerprint](/docs/output/#fingerprint) has a [👎](#tell-kerpeten-a-finding-is-not-wanted). Not judged, not written. |
| `stored` | Refuted by judge, unjudged (`judge_error`), or scored below `thresholds.summary`. Never written. |
| `suppressed_duplicate` | A Kerpeten line comment already exists on those exact lines for the same commit, or one without a 👎 has the same fingerprint. |
| `inline` | Score `>= thresholds.inline` and entire line range lies inside one diff hunk on the new file side. |
| `summary` | Score between thresholds, range spans outside one diff hunk, or `limits.max_inline_comments` was reached. |

When more findings qualify for `inline` than `max_inline_comments` allows, highest-scoring findings win (ties break deterministically by file, start line, title; already-written comments do not count against the limit).

### Line comment format

```text
🟠 **P1** · 🐛 Bug

**Division by zero is not handled**

`div(a, b)` returns Infinity when b is 0.

---

**🔧 Fix**

Check b before dividing.

---

<sub>👎 If you do not want this finding again, react with 👎; you can reply with the reason.</sub>
<!-- kerpeten:finding v2 head=69435fefd9f2c0a4b4f4f6d0e3c1a2b3c4d5e6f7 file=c3JjL2EudHM lines=2-4 fingerprint=<64 hex characters> -->
```

| Badges | Meaning |
| --- | --- |
| Priority | 🔴 P0 · 🟠 P1 · 🟡 P2 · ⚪ P3 |
| Category | 🐛 Bug · 🔒 Security · 🔀 Concurrency · ⚠️ Error handling · 📜 Contract · ⚡ Performance · 📏 Convention |

### Summary comment

One summary comment is created (and updated on later runs). It lists the reviewed commit, line-comment count, `summary`-action findings (highest score first), `❓` open questions for unverified findings, and `⚠️` warnings for partial runs, unreviewed files, unjudged findings, or `.kerpeten.yml` base-vs-change mismatches. It also counts the findings left out because of a 👎.

With [`guide`](/docs/review-guide/) on, a reading guide is written as a comment of its own.

## Tell Kerpeten a finding is not wanted

Starting in 0.15.0, react with 👎 to a Kerpeten line comment. When the same finding comes back in a later run on that PR or MR, Kerpeten leaves it out: no line comment, no summary entry, no judge call.

- **Give a reason:** Reply to the comment. The next review shows the finding to both models as [known](/docs/reviewing/#known-findings), with the replies as its reason.
- **Take it back:** Remove the 👎. The finding counts again in the next run.
- **What is the same finding:** One with the same [fingerprint](/docs/output/#fingerprint): file, category and text of the lines. It may move up or down in the file. When its lines change, it is a new finding.
- **Who can react:** Anyone who can react on the PR or MR. One 👎 is enough. On GitLab every skin tone counts.
- **Where it is kept:** Only on the platform, for this PR or MR. Kerpeten stores nothing and does not carry the 👎 to other PRs.

In `--json` the finding stays in `findings` with `"action": "suppressed_known"` and the `comment_ref` of the earlier comment.

:::note[Same lines twice in one file]
Two places in a file with the same text share one fingerprint when their findings have the same category. A 👎 on one covers the other too.
:::

<details>
<summary>Older comments, and a 👎 that cannot be read</summary>

- **Comments written before 0.15.0** carry no fingerprint. A 👎 on one still tells the models that the finding is known, but Kerpeten cannot leave the finding out by itself.
- **A 👎 that cannot be read** does not stop the review. Kerpeten warns (`thumbs-downs: ...` in the text, `thumbs_downs_unread` in JSON) and treats the findings of those comments as already written.

</details>

## Writing the comments

```sh
gh pr checkout 12 && kerpeten review --mr 12     # GitHub
glab mr checkout 12 && kerpeten review --mr 12   # GitLab
```

| Platform | How comments are written | Auth |
| --- | --- | --- |
| **GitHub** | One review containing all `inline` comments + one issue summary comment. | `gh` sign-in (`GH_TOKEN` in CI). |
| **GitLab** | Draft diff notes published together in one request + one MR summary note. | `glab` sign-in or `GITLAB_TOKEN` (`api` scope; `CI_JOB_TOKEN` insufficient). |

:::caution[GitLab draft comments]
GitLab publishes all draft notes of an account on an MR at once. If your account already has unpublished drafts, a writing run exits `2` before calling any model so it won't publish unfinished work. On failure mid-draft, Kerpeten cleans up its own drafts (`all or nothing`). Lines GitLab rejects as unplaceable fall back to the summary comment.
:::

In CI jobs (`pull_request` / `pull_request_target` on GitHub Actions, or MR pipelines with `CI_MERGE_REQUEST_IID` on GitLab), `--mr` can be omitted. Outside CI, running `kerpeten review` without `--mr` or `--dry-run` exits `2`.

### Written output & `comment_ref`

Findings written to a platform get a `comment_ref` (`<platform>:<kind>/<id>`):

| Platform & action | `comment_ref` format |
| --- | --- |
| GitHub `inline` | `github:review_comment/<id>` (or `github:review/<id>` if comment ID unreadable) |
| GitHub `summary` | `github:issue_comment/<id>` |
| GitLab `inline` / `summary` | `gitlab:note/<id>` |
| `suppressed_known` | The earlier line comment that has the 👎 |
| `stored` / `suppressed_duplicate` | *(none)* |

## Incremental reviews (a later run)

The first run reviews the whole PR/MR. Subsequent runs read the last reviewed commit from Kerpeten's own summary comment marker and review **only new commits**:

```text
review: 69435fefd9f2..a81c03e4d7b5, 1 changed files, prompt reviewer v12
scope: incremental, since last reviewed commit 69435fefd9f2
```

| Scenario | Behavior | `scope:` output |
| --- | --- | --- |
| First run or `--full` | Reviews whole PR/MR (suppresses duplicate line comments at same commit). | `scope: full` |
| Later run with new commits | Reviews only commits after last reviewed commit; earlier line comments remain. | `scope: incremental, since last reviewed commit <sha>` |
| Later run, no new commits | Exits `0` with no model calls or writes. | `scope: nothing new since last reviewed commit <sha>; ...` |
| Fallback needed | Reviews whole PR/MR and explains why. | `scope: full, fallback: <reason>` |

- **Incomplete runs don't advance the commit:** Partial runs, unreviewed files, unjudged findings, or failed line comments leave the marker unchanged so the next run won't skip missed code.
- **Only your account's summary counts:** Another account's summary comment is ignored for incremental tracking (except `github-actions[bot]` fallback when `GITHUB_ACTIONS=true` hits HTTP 403 reading account identity).

<details>
<summary>Full fallback reasons (JSON full_fallback_reason)</summary>

| `full_fallback_reason` | Cause |
| --- | --- |
| `account_unknown` | Active platform account could not be read. |
| `other_account` | Existing summary comment was written by another account. |
| `not_whole` | Previous review was partial or had write/judge failures. |
| `commit_missing` | Last reviewed commit is not in the local clone (`git fetch`). |
| `not_ancestor` | Branch was rebased or force-pushed. |
| `base_moved` | Base branch was merged into the PR/MR branch since last review. |

</details>

## Exit codes

| Exit code | Meaning |
| --- | --- |
| `0` | Review completed and all planned comments were written (or placed in summary if GitHub/GitLab rejected line placement). |
| `1` | Model/platform failure, a planned comment failed to write (findings still print), or nothing was written (`judge_error` on all findings, PR moved mid-run, or ChatGPT plan stop). |
| `2` | Fixable input/setup error, missing `--mr`/`--dry-run`, or unpublished GitLab drafts. |

## Reference & troubleshooting

<details>
<summary>Comment length limits, Markdown escaping, and mention / quick-action sanitization</summary>

- **Length caps:** Whole comment `60,000` chars; title `300` chars; fix `10,000` chars; summary entry `10,000` chars; open question `1,000` chars. Oversized summaries list as many findings as fit and mark dropped ones `stored` (exiting `1` if they were planned for writing).
- **Safe Markdown:** Unescaped `<` outside code gets `\*` / `\<`; unclosed code fences are auto-closed.
- **Mentions & GitLab quick actions:** Outside code blocks/spans, `@name`, `@org/team`, `#12`, `GH-12`, `!12`, `&12`, `GL-12`, `~label`, `%milestone`, `$12`, `[issue:12]`, and leading `/command` lines (which execute GitLab quick actions!) are wrapped in backticks so they cannot ping users or trigger actions.

</details>

<details>
<summary>Comment plan in JSON</summary>

```json
{
  "comment_plan": {
    "line_comments": [
      {
        "file": "src/a.ts",
        "start_line": 2,
        "end_line": 4,
        "body": "🟠 **P1** · 🐛 Bug\n\n...",
        "comment_ref": "github:review_comment/2284731095"
      }
    ],
    "summary": {
      "body": "## Kerpeten review\n\n...",
      "comment_ref": "github:issue_comment/3051872264"
    }
  }
}
```

</details>

<details>
<summary>Troubleshooting write errors, summary comments of other accounts, and known limits</summary>

- **`not written:` vs `it is not known whether GitHub wrote it:`** HTTP 4xx / missing auth means nothing was written (`not written:`). Timeouts (120s) or HTTP 5xx mean the comment may have landed (`it is not known...`). Re-running is safe: Kerpeten never duplicates existing marker comments.
- **Common write errors:** Pending unsubmitted review on GitHub (HTTP 422), missing token permissions (`pull-requests: write` / `api` scope, HTTP 403), missing/deleted PR (HTTP 404).
- **When nothing is written (exit `1`):** Happens when the judge fails on *every* finding, the PR/MR receives a new commit mid-review, or ChatGPT plan usage halts the run.
- **Summary comment of another account:** If writable (HTTP 200), Kerpeten updates it; if forbidden (HTTP 403/404), it posts a separate summary comment for its own account.
- **Known limits:** Concurrent runs on the same PR race and can post duplicate comments. A partial run replaces a complete summary from the same commit (previous line comments remain).

</details>
