---
title: Judge on and off
description: "A measurement of what the judge changes: 20 reviews of one pull request, 10 with the judge and 10 without it, and every finding checked against the code."
---

Kerpeten reviewed one large pull request 20 times: 10 runs with the judge and 10 runs without it. Every finding was then checked against the code.

**Result:** in this test the judge did not lower the share of wrong findings. It kept 1 of 10 wrong findings and 7 of 55 real findings out of the review, and a run with it took 30% longer.

This is one pull request and one pair of models. [Limits](#limits) says what the test does not show.

## Setup

| What | Value |
| --- | --- |
| Pull request | [KerpetenSH/kerpeten#22](https://github.com/KerpetenSH/kerpeten/pull/22): 59 files, 5,448 lines added, 341 removed |
| Reviewer | `gpt-6.2-sol` on a ChatGPT plan, `effort` not set |
| Judge | `gpt-6-luna` on a ChatGPT plan, `effort` not set |
| Runs | 10 with the judge, 10 without it |
| Kerpeten | commit `a47bdd0` (after 0.10.0), reviewer and judge prompt v8 |
| Limits | the defaults |
| Date | 5 December 2026 |

## Result

One finding counts as **written** when the review would write it to the pull request, on its lines or in the summary comment. Without the judge every finding of the reviewer is written.

| For one run | Without the judge | With the judge |
| --- | --- | --- |
| Findings written | 7.1 (5 to 10) | 6.4 (4 to 8) |
| Real | 6.1 (4 to 8) | 4.8 (3 to 6) |
| Wrong | 0.5 (0 to 2) | 0.9 (0 to 3) |
| Unclear | 0.5 (0 to 2) | 0.7 (0 to 2) |
| Time, median | 69 s (59 to 106) | 89 s (87 to 103) |
| Input tokens | 588,000 | 818,000 |
| Output tokens | 7,300 | 9,900 |

The numbers are the mean of 10 runs, and for the time the median. The lowest and the highest run stand in brackets.

The two columns do not show what the judge did. The reviewer is the same in both, and its findings change from run to run: in the runs with the judge it happened to give more wrong findings before the judge saw them. The next table looks only at those runs.

### What the judge did

In the 10 runs with the judge the reviewer gave 72 findings.

| The finding is | Reviewer gave | Judge verified | Judge refuted | Judge gave no answer |
| --- | --- | --- | --- | --- |
| Real | 55 | 50 | 3 | 2 |
| Wrong | 10 | 9 | 1 | 0 |
| Unclear | 7 | 7 | 0 | 0 |
| All | 72 | 66 | 4 | 2 |

- **Wrong findings.** The judge refuted 1 of 10. The other 9 were written to the review.
- **Real findings.** 7 of 55 were not written: 3 the judge refuted, 2 it gave no answer for, and 2 it verified with priority P3, which a review stores and does not write.
- **Share of real findings.** 76% before the judge (55 of 72) and 75% after it (48 of 64).

The judge did not give the same answer to the same finding each time. One claim (15 in [the list](#every-claim)) was verified in two runs and refuted in a third. Another (27) was verified in seven runs and refuted in one.

### Priorities

The judge also marks the facts that give a finding its priority. For the 66 findings it verified:

| Priority | Real | Wrong | Unclear |
| --- | --- | --- | --- |
| P0 | 2 | 0 | 1 |
| P1 | 30 | 9 | 5 |
| P2 | 16 | 0 | 1 |
| P3 | 2 | 0 | 0 |

All 9 wrong findings got P1. The same claim got different priorities in different runs: claim 3 got P1 four times and P2 three times, claim 10 got P0 twice and P2 once.

### Cost

| For one run | Without the judge | With the judge |
| --- | --- | --- |
| Reviewer input tokens | 588,000 | 563,000 |
| Judge input tokens | none | 255,000 |
| Reviewer model calls | 20 | 20 |
| Judge model calls | none | 26 |

About three quarters of the input tokens were read from the provider's cache in both arms. The judge added 39% input tokens and 20 seconds.

## How it was run

The checkout was at the last commit of the pull request, `65d10cd`, and the base was the commit the pull request went into:

```sh
kerpeten review --dry-run --base 8b878162cbf75ae3f37a1023088aff94568e844a --json
```

The base commit has no `.kerpeten.yml`, so the one in the checkout was in force:

```yaml
models:
  reviewer:
    provider: chatgpt
    model: gpt-6.2-sol
  judge:
    provider: chatgpt
    model: gpt-6-luna
```

Kerpeten has no setting that turns the judge off. For this test one line of the judge step was changed so that an environment variable skips it. Both arms ran this same build; the runs without the judge had the variable set.

The diff was reviewed in 5 parts in every run, and no file was left unreviewed.

Five runs were thrown away and run again. Until then two reviews ran at the same time: two of them failed when the plan answered "Too many concurrent requests", two were stopped by us after that, and one lost a part of the diff when a response stream ended. After that the runs went one at a time.

## How the findings were checked

The 20 runs gave 143 findings. Findings that say the same thing were put together, which left 30 claims.

Each claim was checked against the code at the last commit of the pull request, by running the code and not by reading alone:

- **A claim about product code:** the real class or the real command was run with the input the claim names.
- **A claim about a test** ("the test does not check X"): the product code was changed so that X no longer holds, and the test was run. The claim is real when the test still passes.
- **A claim about how Markdown is shown:** the output was rendered with five Markdown renderers.

A claim got one of three classes:

| Class | Meaning |
| --- | --- |
| Real | The code does what the claim says, and that is a defect |
| Wrong | The code does not do it, or the rule the claim leans on does not exist |
| Unclear | The code does it, but the repository documents it as its choice, or a test of the pull request expects exactly that |

The checks were done by Claude agents, not by a person. They did not see which arm a finding came from or what the judge said about it.

## Every run

"Written" is the number of findings the review would write. Real, wrong and unclear count the written ones.

| Run | Findings of the reviewer | Written | Real | Wrong | Unclear | Time | Input tokens |
| --- | --- | --- | --- | --- | --- | --- | --- |
| without 1 | 5 | 5 | 5 | 0 | 0 | 79 s | 552,665 |
| without 2 | 10 | 10 | 8 | 1 | 1 | 106 s | 720,617 |
| without 3 | 7 | 7 | 6 | 0 | 1 | 59 s | 607,247 |
| without 4 | 9 | 9 | 7 | 0 | 2 | 61 s | 586,458 |
| without 5 | 8 | 8 | 8 | 0 | 0 | 59 s | 607,410 |
| without 6 | 6 | 6 | 4 | 2 | 0 | 65 s | 582,140 |
| without 7 | 7 | 7 | 5 | 2 | 0 | 66 s | 457,440 |
| without 8 | 6 | 6 | 6 | 0 | 0 | 78 s | 509,933 |
| without 9 | 6 | 6 | 6 | 0 | 0 | 71 s | 629,470 |
| without 10 | 7 | 7 | 6 | 0 | 1 | 79 s | 627,104 |
| with 1 | 7 | 6 | 3 | 3 | 0 | 97 s | 863,226 |
| with 2 | 9 | 8 | 6 | 0 | 2 | 103 s | 920,847 |
| with 3 | 8 | 8 | 6 | 1 | 1 | 89 s | 888,841 |
| with 4 | 4 | 4 | 4 | 0 | 0 | 89 s | 656,415 |
| with 5 | 6 | 5 | 4 | 0 | 1 | 87 s | 815,355 |
| with 6 | 6 | 6 | 3 | 1 | 2 | 87 s | 662,693 |
| with 7 | 8 | 8 | 6 | 1 | 1 | 87 s | 841,904 |
| with 8 | 8 | 7 | 5 | 2 | 0 | 87 s | 968,370 |
| with 9 | 7 | 6 | 6 | 0 | 0 | 101 s | 729,744 |
| with 10 | 9 | 6 | 5 | 1 | 0 | 103 s | 831,564 |

## Every claim

"Without" and "With" say in how many of the 10 runs the reviewer gave the claim.

| # | Where | Claim | Check | Class | Without | With | Judge |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `GitHubCommentWriter.ts:134` | When two comments share a marker and their texts come back changed, a finding can get the id of the other finding's comment | The writer returned the ids swapped. It was not checked whether GitHub changes texts like this | Real | 3 | 1 | 1 verified |
| 2 | `CommentWriteStep.ts:132` | A comment of another person that ends with a copied summary marker is replaced | True in a run, but the code documents it: a comment is Kerpeten's by its marker, never by its author | Unclear | 2 | 4 | 5 verified |
| 3 | `GitHubWriteAnswer.ts:91` | A 404 that stands only in the response body is not taken for a missing summary, so no new summary is written | The class answered `failed` where `denied` is right. `gh` usually prints `HTTP 404`, so the input is rare | Real | 6 | 7 | 7 verified |
| 4 | `GitHubWriteAnswer.ts:85` | A server error whose text holds "HTTP 404" is taken for a refusal, so a second summary can be written | The class answered `denied` for a 502 | Real | 1 | 1 | 1 verified |
| 5 | `GitHubWriteAnswer.ts:83` | Claims 3 and 4 in one finding | As 3 and 4 | Real | 1 | 1 | 1 verified |
| 6 | `GitHubWriteAnswer.ts:164` | A 422 with an entry in `errors` that is no text is taken for a wrong place, so the review is split and sent again | Five reviews were sent where one is right | Real | 0 | 1 | 1 verified |
| 7 | `SafeMarkdown.ts:195` | `@&#111;ctocat` passes unchanged and Markdown turns it into a mention | Unchanged output; all five renderers show `@octocat` outside code | Real | 2 | 0 | none |
| 8 | `SafeMarkdown.ts:203` | `&#64;` is shown split into `&`, a code span and `;` | True, but a test of the pull request expects exactly this output | Unclear | 0 | 1 | 1 verified |
| 9 | `SafeMarkdown.ts:198` | Backticks put into the address of a link change the address, and the link stays a link | `[section](/docs#12)` is rendered with the address `/docs%60#12%60` | Real | 3 | 1 | 1 refuted |
| 10 | `SafeMarkdown.ts:212` | A backtick in a link title leaves a later mention outside code | Unchanged output; all five renderers show the mention outside code | Real | 0 | 3 | 3 verified |
| 11 | `SafeMarkdown.ts:222` | A full address of a GitHub issue stays a link | Unchanged output; GitHub's docs list the address as a reference | Real | 4 | 2 | 2 verified |
| 12 | `SafeMarkdown.ts:223` | A `<https://…#12>` link stays a link | True, but the class documents it and a test expects it | Unclear | 1 | 0 | none |
| 13 | `WrittenFindings.ts:22` | A line comment hides another finding on the same lines in the next run | True in a run, but the key of file and lines is the documented rule | Unclear | 2 | 1 | 1 verified |
| 14 | `ReviewPrinter.ts:96` | The output says "summary comment not written" when it is not known whether GitHub wrote it | A run with a 502 printed both lines | Real | 3 | 1 | 1 verified |
| 15 | `ReviewOutcomeStep.ts:39` | A review in which the judge judged nothing prints two error lines where one is specified | Both lines appear, but no rule asks for one: the code documents one line for each | Wrong | 0 | 3 | 2 verified, 1 refuted |
| 16 | `CommentWriteStep.ts:277` | The check before the write compares only the last commit, so a pull request moved to another base still gets the old findings | The step wrote the comments after the base changed | Real | 5 | 3 | 3 verified |
| 17 | `platform.test.ts:46` | The test of the public methods misses a method without the word `public` | With such a method added the test and the whole suite pass; only the linter refuses it | Real | 4 | 4 | 3 verified, 1 no answer |
| 18 | `FakeGitHub.ts:101` | The fake GitHub takes a request for another repository or pull request | The suite passes with the summary sent to another pull request | Real | 1 | 3 | 3 verified |
| 19 | `github-comment-writer.test.ts:380` | The test fixes a match by marker alone, which can give a finding another comment's id | As claim 1; without the match by marker exactly these tests fail | Real | 3 | 2 | 2 verified |
| 20 | `github-comment-writer.test.ts:380` | The same test breaks a rule that a comment is matched by its whole text | No such rule exists: code, types and commit message say text first, then marker | Wrong | 2 | 2 | 2 verified |
| 21 | `platform-utils.ts:117` | The fake GitHub can give a new comment the id of a seeded one | Seeded with id 9001, the new comment got 9001 too | Real | 1 | 2 | 2 verified |
| 22 | `review-write.test.ts:188` | The test would pass if a write started before the models ended | It cannot be built with the same texts; the change that can be built fails the test | Wrong | 3 | 5 | 5 verified |
| 23 | `review-write.test.ts:194` | Claim 22, and the test would also pass if the first reads moved behind the models | The second half is true: the test passes | Real | 0 | 1 | 1 verified |
| 24 | `review-write.test.ts:213` | The test would pass if the last read of the pull request moved before the judge | The test passes | Real | 1 | 0 | none |
| 25 | `review-write.test.ts:433` | The test requires "not written" for a write whose outcome is not known | Only this test fails when the message is made right | Real | 5 | 3 | 3 verified |
| 26 | `review-write.test.ts:604` | The test of a moved pull request would pass if the last commit were read before the models | The test passes | Real | 2 | 2 | 2 verified |
| 27 | `review.test.ts:973` | The test of a missing `--mr` would pass if the repository were read first | The test and the whole suite pass | Real | 7 | 9 | 7 verified, 1 refuted, 1 no answer |
| 28 | `review-write.test.ts:684` | The same for the test in this file | The test and the whole suite pass | Real | 1 | 0 | none |
| 29 | `comment-write-step.test.ts:470` | The test would pass if the writes started before the last commit was read | The test passes in three forms of the change | Real | 6 | 6 | 6 verified, 2 of them P3 |
| 30 | `comment-write-step.test.ts:548` | The test would pass if the step asked for a writer in a run that writes nothing | The test passes | Real | 2 | 2 | 1 verified, 1 refuted |

A finding with two claims counts as real when one of them is real (claims 5 and 23).

## Limits

- **One pull request.** It is a pull request of Kerpeten itself. 26 of its 59 files are tests, with two thirds of the added lines, and 14 of the 30 claims are about tests.
- **One pair of models.** Another judge model, or a set `effort`, was not tried.
- **The reviewer was already right most of the time.** With 10 wrong findings in 10 runs there was little for a judge to remove, and one finding more or less moves the numbers.
- **The classes are a judgement.** Some real claims need an input that GitHub may never send (claims 1, 3, 4 and 6). Counted as unclear in place of real, the result is the same: the judge verified all of them.
- **Not measured:** whether the priorities put the more important findings first, and the worth of the facts the judge adds to a comment (when it happens, and whether the change brought it).
