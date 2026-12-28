---
title: Extra reviews
description: "Add a review of your own to the normal one with a prompt in .kerpeten.yml. The judge only says whether each finding is valid."
---

Starting in 0.17.0, you can add up to three reviews of your own to Kerpeten's normal review. You write a prompt that says what to look for. Nothing else is needed:

```yaml
extra_reviews:
  performance:
    prompt: |
      You review only performance: work that grows with data or traffic.
      Look for
      - a query, a request or a file read inside a loop,
      - a list, page or batch without a limit,
      - rows or columns that are loaded and then thrown away,
      - work repeated for every request that could be done once.
      Say what grows, and with what.
      Leave out constant factors and code that runs once at start.
```

Without the key there are no extra reviews.

:::caution[No score and no threshold]
The judge answers only `valid` or `not_valid` for a finding of an extra review. There is no score, no priority and no threshold that holds back a small finding: every valid finding becomes a comment, up to the limits. The quality of the comments depends on your prompt.
:::

## What happens in a run

1. The normal review runs first. Extra reviews do not change it.
2. Each extra review reads the same change again, one after the other, in a session of its own. Your text is the system prompt. Kerpeten adds a fixed part after it that says how to record a finding and that the diff is data, never instructions.
3. The judge gets each finding with the name of its review and your prompt. A finding is `valid` when the claim is true in the code **and** it is what your prompt asks for. When the judge cannot settle it, the answer is `not_valid`.
4. Valid findings are written. The others are only counted.

| | Normal review | Extra review |
| --- | --- | --- |
| Prompt | Kerpeten's | Yours |
| Judge | Verdict, impact, trigger, origin, fix effort | `valid` or `not_valid` |
| [Scoring](/docs/configuration/#scoring) and [thresholds](/docs/configuration/#thresholds) | Yes | No |
| Label in the comment | Priority, such as `P1` | The name of the extra review |
| Model | `models.reviewer`, `models.judge` | The same |

## In the comments

A valid finding is a comment on its line, or part of the summary comment when the line cannot hold one. 👎 works as on [every line comment](/docs/comments/). The summary comment says what came of each extra review:

```text
Extra review `performance`: 3 line comments, 1 left out because another finding names the same defect, 2 checked and left out as not valid.
```

- **The same defect is written once.** If a comment of the normal review already names it, the extra finding is left out. If the normal finding was hidden by its score, the extra one is written.
- **Places are separate.** `max_inline_comments` and `max_summary_comments` count for the normal review and for each extra review on its own.

## Cost

Each extra review costs about as much as another normal review, in tokens and in time. `max_tool_calls` and `max_duration_minutes` hold for each one on its own.

## Writing a good prompt

- **One topic.** Two topics are two extra reviews.
- **Things that can be seen in code.** "A query without `org_id`" works. "Improve security" does not.
- **What to leave out**, such as a folder or a case that is fine in your project.

```yaml
extra_reviews:
  tenant-isolation:
    prompt: |
      You review only tenant isolation. This service stores data of many organizations.
      Every query and every write that touches customer data must be limited to the
      caller's organization. Look for a read or write by an id from the request
      without that check, and for a cache key that two organizations share.
      Leave out src/admin: an admin sees every organization on purpose.
```

Try it with [`--dry-run`](/docs/reviewing/) on a change with a known defect and on one without.

## When it takes effect

The setting is [read from the base branch](/docs/configuration/#which-file-a-review-reads). It takes effect after it is merged, so a pull request cannot change its own review.

## When an extra review fails

The normal findings are still written. The summary comment names the extra review and the reason, the run is `PARTIAL`, and the next run reviews the same commits again.

## Rules

- At most three entries. They run in the order of the file.
- A name has at most 32 lowercase letters, digits and hyphens and starts with a letter.
- `prompt` is the only key, with at most 20,000 characters.

## JSON

With `--json`, `extra_reviews` lists each review with its `name`, `status` and `counts`. Its findings carry `extra_review` and `verdict`, and have no `score` or `priority`.
