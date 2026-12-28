---
title: Judge, output and large diffs
description: "Candidate filtering, how the judge checks each finding, text and JSON output, token usage, splitting large diffs into parts and context compaction."
---

After the reviewer finishes, Kerpeten filters invalid findings, checks each remaining finding with the judge model, computes scores/priorities, and formats text or `--json` output.

## The judge

1. **Candidate filter:** Drops findings targeting non-existent files/lines and clips findings over 50 lines. The judge model then merges findings that describe the same defect (`duplicate`); different defects on the same lines stay apart.
2. **Shared context, isolated verdicts:** One judge session (with `max_judge_parallel: 1`) receives the PR metadata, rule files/`REVIEW.md`, skills list, and the finding's diff part — **reading shared prefixes from the prompt cache**.
3. **Clean slate per finding:** After labeling a finding, the judge's tool calls and replies for that finding are stripped before the next finding starts, preventing cross-contamination.
4. **Separate sessions:** Raising [`max_judge_parallel`](/docs/configuration/#one-session-or-many) runs up to `N` findings in parallel, each in its own session.

When no findings survive the filter, the judge is skipped. If a single-session judge fails mid-run, remaining findings get `judge_error` while completed verdicts are kept.

### Final comment check

Starting in 0.13.0, the judge checks each claim without seeing the proposed fix. After scoring, the reviewer model checks the proposed comments together in a fresh session with no tools. It receives the change description, the verified reports, and the judge’s evidence and rationale. This adds a separate `judge` usage entry under the reviewer’s model. Add all usage entries when calculating cost.

A comment can move to `stored` with `audit_reason` set to `preference` or `incidental`. Scores, verdicts, verified rule violations, and questions for the author stay intact. The check skips incomplete reviews. If the check fails, exceeds its input limit or runs out of time, Kerpeten logs the reason and keeps the scored comments.

### What the judge marks

The judge marks objective facts; Kerpeten derives [`score`](/docs/configuration/#scoring) and `priority` deterministically:

| Label | Question | Values |
| --- | --- | --- |
| `verdict` | Is the defect real? | `verified`, `unverified`, `refuted` |
| `impact` | What breaks? | `security_vuln`, `data_loss`, `broken_core`, `broken`, `security_hardening`, `degraded`, `cosmetic` |
| `trigger` | When does it happen? | `normal`, `unusual`, `unknown` (`n/a` for `cosmetic`) |
| `fix_effort` | How big is the fix? | `easy`, `hard` (`n/a` for `cosmetic`) |
| `origin` | Introduced by this change? | `introduced`, `pre_existing`, `unknown` |

Supporting fields: `trigger_condition` (for `unusual`), `open_question` (for `unverified`), and `origin_evidence` (for `pre_existing`). A `verified` finding with `trigger: unknown` is downgraded to `unverified` (`judge_verdict` records the raw label in JSON).

| Priority | Impact and trigger |
| --- | --- |
| **P0** | `security_vuln`, `data_loss`, or `broken_core` with `normal` trigger |
| **P1** | `broken_core` (other trigger) or `broken` with `normal` trigger |
| **P2** | `broken` (other trigger), `degraded`/`security_hardening` with `normal` trigger, or `convention` rule violation |
| **P3** | Everything else |

<details>
<summary>Candidate filter drop reasons</summary>

| Reason | Meaning |
| --- | --- |
| `bad_path` | Empty, absolute, trailing `/`, or contains `.` / `..`. |
| `no_file` | File does not exist at `HEAD`. |
| `unreadable_file` | Larger than 20 MiB or non-UTF-8. |
| `bad_range` / `line_outside` | End line before start line, or past EOF. |
| `blank_range` | All targeted lines are empty. |
| `duplicate` | Merged into another finding with the same root cause and fix. The log holds it whole (`duplicate finding removed`). |

</details>

## Output

```text
review: 524f2b14fb27..69435fefd9f2, 2 changed files, prompt reviewer v17
findings: 4
- src/flows/partialRefund.ts:10-10 [bug] The handling fee is not rounded down to whole cents.
  verdict verified, impact broken, trigger normal, fix_effort easy, origin introduced, priority P1, score 75, action inline
  For a request of 100 cents the 1.5% fee is taken as 1.5 cents instead of being rounded down to 1 cent.
  fix Round the handling fee down to whole cents before you take it from the refund.
  rationale A request of 100 cents passes the check, and 1.5 cents is taken without rounding.
  evidence src/flows/partialRefund.ts:10: The percentage is stored without rounding.
```

| Field | Source | Role |
| --- | --- | --- |
| File, lines, category, title, body, `fix`, `evidence` | Reviewer | Defect location, description, and suggested fix. |
| `verdict`, `impact`, `trigger`, `fix_effort`, `origin`, `rationale` | Judge | Fact labels and reasoning (judge evaluates defect itself, not `fix`). |
| `fingerprint` | Kerpeten | Identifies the [same finding](#fingerprint) across runs (`--json` only). |
| `priority`, `score`, `action` | Scorer | Derived `P0`–`P3`, `0–100`, and the [action](/docs/comments/#actions-per-finding). |
| `comment_ref` | Platform | Written comment reference (non-dry `--mr` runs only). |

### Fingerprint

Starting in 0.15.0, every finding has a `fingerprint` that stays the same while its code does. It holds no line numbers. Kerpeten uses it to find the earlier comment of a finding, for example one [with a 👎](/docs/comments/#tell-kerpeten-a-finding-is-not-wanted).

| Change | Fingerprint |
| --- | --- |
| The lines move up or down in the file | Same |
| Only indentation, the width of whitespace, or LF / CRLF changes | Same |
| The text of a line changes, or a line is added or removed | New |
| The file is renamed, or the category differs | New |

<details>
<summary>How the fingerprint is computed</summary>

1. Take the finding's lines (`start_line` to `end_line`, at most 50) from the file at the head commit.
2. In each line, turn every run of whitespace into one space and trim both ends. Empty lines stay as empty strings.
3. Write `JSON.stringify([path, category, [line1, line2, ...]])`, with `path` relative to the repository root.
4. Take the SHA-256 of its UTF-8 bytes as 64 lowercase hexadecimal characters.

```text
["src/a.ts","bug",["if (y === 0) {","return x / y;","}"]]
```

</details>

:::caution[For people who change Kerpeten]
Changing this algorithm breaks the link to every comment already written: an old 👎 no longer matches its finding.
:::

### Usage and early stops

```text
usage: reviewer anthropic/<model-id>: 12 calls, 184220 input tokens, 3150 output tokens, cache read 150000
usage: judge anthropic/<model-id>: 9 calls, 95410 input tokens, 2210 output tokens
tool calls: 14
judge tool calls: 22
```

When a budget stops a stage early, stderr and stdout report `PARTIAL (<reason>)`:

| Reason | Meaning |
| --- | --- |
| `tool_call_budget` | Hit `limits.max_tool_calls`; got one extra notebook-only step to flush findings. |
| `time_budget` | Hit `max_duration_minutes` or `max_judge_duration_minutes`. |
| `model_error` | Model request failed or hit `max_output_tokens`; existing notebook notes are kept. |

If the reviewer produces zero results after a failure, the command exits `1`.

## A large diff in parts

Large diffs are split by folder order into parts sized to the smaller of the reviewer's and judge's [context window](/docs/configuration/#the-context-window) (so initial prompt + part diff never exceed 45% of the window at 3 chars/token):

| Budget | Calculation (200k-token window example) |
| --- | --- |
| **Input limit** | `clamp(45% window - prompt/description, 10% window, 400,000 chars)` (~250,000 chars). |
| **Group budget** | `min(100,000 chars, input limit)`. Single files are never split across parts. |

- **Parallel parts (default, `max_reviewer_parallel: 4`):** Each part runs in its own session with the full changed-file list (capped at 2,000 files / 100k chars) and shares prompt-cache prefixes.
- **Single-session mode (`max_reviewer_parallel: 1`):** One session walks parts up to the input limit sequentially, keeping prior discoveries and compacting between parts when full (with one automatic retry session if a model call fails).

### When a session fills its context window

Once held tokens + unseen tool chars leave less than `max(15%, 16,000)` reserve (or if a provider refuses for length), Kerpeten compacts the session:

1. Asks the model to summarize under fixed headings while preserving prompt cache.
2. Replaces messages after the open diff with a deterministic checkpoint (`## Findings so far`, `## Files read`, model summary headings) plus up to 30,000 chars of recent steps.

On provider overflow refusals, transcripts compress progressively (`85% → 70% → 50% → 35%`). Compaction calls are included in `usage`.

### Unreviewed & oversized files

Parts that fail or run out of time list their files under `review: PARTIAL, not reviewed files:` (`failed`, `time_budget`, `model_error`, `not_started`, `diff_unread`), keeping partial findings from completed parts without advancing the incremental commit marker.

A single file whose diff exceeds the **input limit** is cut there (`diff_cut_at`). The reviewer must read the remaining lines via `read_file`; otherwise (or if lines are >2,000 chars or deleted, or the cut hides the `\ No newline at end of file` marker), the file is marked `diff_unread` and the review is partial.

## JSON output schema

<details>
<summary>Full JSON structure (--json): top-level keys, finding, judge_error, usage, config, and parts</summary>

Top-level keys: `merge_request` (with `--mr`), `config`, `review_scope` (`full` | `incremental`), `reviewed_from_sha`, `full_fallback_reason`, `parts`, `not_reviewed_files`, `skipped_files`, `skills` / `skipped_skills` / `unlisted_skill_sources` (when present), `findings`, `comment_plan`, `thumbs_downs_unread` (when a 👎 could not be read), `guide` (when [on](/docs/review-guide/)), `extra_reviews` (when [set](/docs/extra-reviews/#json)), `usage`.

```json
{
  "config": { "file": ".kerpeten.yml", "from": "base", "base_commit": "<sha>", "change_differs": true },
  "parts": [{ "part": 2, "files": ["src/generated/schema.ts"], "fit": "over_limit", "status": "partial", "reason": "diff_unread", "diff_cut_at": 251400, "findings": 0 }],
  "findings": [
    {
      "file": "src/flows/partialRefund.ts", "start_line": 10, "end_line": 10,
      "category": "bug", "fingerprint": "<64 hex characters>", "title": "...", "body": "...", "fix": "...",
      "evidence": [{ "location": "src/flows/partialRefund.ts:10", "note": "..." }],
      "verdict": "verified", "impact": "broken", "trigger": "normal", "fix_effort": "easy", "origin": "introduced",
      "rationale": "...", "priority": "P1", "score": 75, "action": "inline"
    }
  ],
  "usage": [
    { "role": "reviewer", "provider": "anthropic", "model": "<id>", "input_tokens": 184220, "output_tokens": 3150, "cache_read_tokens": 150000, "calls": 12 }
  ]
}
```

Unjudged findings omit judge/scorer fields and include `"judge_error": "<reason>: <msg>"` with `"action": "stored"`.

</details>
