---
title: Review guide
description: "A comment on the pull request or merge request that says what the change does, in which order to read its files and what to check in each."
---

Starting in 0.15.0, Kerpeten can write a reading guide for the people who review the change. It is off by default:

```yaml
guide:
  enabled: true
```

The setting goes into `.kerpeten.yml` and, like every setting, is [read from the base branch](/docs/configuration/#which-file-a-review-reads): it takes effect after it is merged.

## What the guide holds

The guide is one comment, next to the [summary comment](/docs/comments/#summary-comment). Later guides update the same comment.

| Part | Content |
| --- | --- |
| Commit | The commit the guide describes. Later commits are not in it. |
| Summary | What the change does, in two to four sentences. |
| Flow | The stages of the change, each `new`, `changed` or `untouched`. |
| Stops | The files in reading order. Each stop says what to check, how closely to read, and which findings the review has there. |
| Not needing a read | Files [skipped](/docs/reviewing/#skipped-files) by rule, such as lockfiles. |
| Not reviewed whole | Files the review did not read to the end. |
| Findings outside the stops | Findings in a file that is in no stop. |

Every reviewed file is in exactly one stop. Kerpeten checks this and has the model correct a guide that misses a file or names one twice.

:::note
The guide never says a file is safe. A file without findings is only a file in which the review found nothing.
:::

## When it is written

| Review | Guide |
| --- | --- |
| First review of a PR or MR, or `--full` | Written or updated |
| [Later commits only](/docs/comments/#incremental-reviews-a-later-run) | The earlier guide stays as it is |
| A change reviewed [in several parts](/docs/output/#a-large-diff-in-parts) | Not written |
| No `--mr` | Not written |
| `--dry-run --mr <n>` | Printed, not written |

When there is no guide, the output gives the reason:

```text
guide: not written (this review covers only the commits after 69435fefd9f2c0a4b4f4f6d0e3c1a2b3c4d5e6f7; a guide is written only by a review of the whole change, and the one on the merge request stays)
```

A guide that fails does not change the review: its findings and comments are already done. Only a guide comment that the platform refuses makes the run exit `1`.

## Model and cost

The guide is one more model session after the review. The reviewer's model writes it, unless [`models.guide`](/docs/configuration/#review-guide) names another. It has the reviewer's tool call and time [limits](/docs/configuration/#limits), and its tokens are the `guide` entry in `usage`.

The fixed texts are English. The model's sentences follow [`comment_language`](/docs/configuration/#comment-language).

## JSON

`--json` has a `guide` field when the guide is on: the guide itself, or `{ "skipped": "<reason>" }`.

<details>
<summary>Fields of the guide</summary>

| Field | Content |
| --- | --- |
| `head` | Commit the guide describes |
| `summary` | What the change does |
| `stages` | Flow stages |
| `stops` | `title`, `files`, `check`, `depth`, `findings` |
| `mechanical` | Files skipped by rule |
| `not_reviewed` | Files not reviewed whole |
| `other_findings` | Findings outside the stops |
| `comment_ref` | The written comment |

</details>
