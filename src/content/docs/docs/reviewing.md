---
title: Reviewing
description: "How to review a branch, a pull request or a merge request, and how to read the result."
---

`kerpeten review --dry-run` reviews the change between a base and your last commit and prints the findings.

```sh
cd /path/to/your-repository
kerpeten review --dry-run
```

> **Status:** `review` needs `--dry-run`. Nothing is posted to a pull request or merge request, and nothing is sent to the backend yet.

## What is reviewed

The change between a base and `HEAD`. It starts where your branch left the base, so commits that came to the base later are not part of it.

| Flag | The base |
| --- | --- |
| None | The default branch of `origin`. When `origin` has none set, the review stops and asks for `--base` |
| `--base <branch or commit>` | That branch or commit |
| `--mr <n>` | The base of [pull request or merge request](#reviewing-a-pull-request-or-merge-request) `n` |

Commit your work first. The review is of `HEAD`, but the tools read the files on disk:

- A tracked file with uncommitted changes stops the review with an error that names the files. Commit or stash them.
- Untracked files do not matter. The tools only see files tracked at `HEAD`.

## Reviewing a pull request or merge request

```sh
gh pr checkout 12      # on GitHub
glab mr checkout 12    # on GitLab
kerpeten review --dry-run --mr 12
```

`--mr <n>` reviews pull request or merge request `n` of the project the `origin` remote names. On GitLab, `n` is the number inside the project, the one in `!12`.

What `--mr` changes:

- The reviewer gets the title and the description instead of the branch name and the commit messages. When the description is empty, it gets the commit messages. Both are data for the models, like the diff.
- The output shows a [comment plan](#the-comment-plan): what Kerpeten would write. Nothing is written yet, and `--dry-run` is still needed.
- Kerpeten reads through `gh` on GitHub and `glab` on GitLab. It uses the sign-in of that tool, holds no token of its own and only reads.

`--mr` and `--base` do not go together: the pull request or merge request names its own base.

### What it needs

| Need | How to get it |
| --- | --- |
| `gh` or `glab`, signed in to the host of `origin` | `gh auth login --hostname <host>` or `glab auth login --hostname <host>`. A public project on gitlab.com is read without a sign-in. `glab` does not send a `GITLAB_TOKEN` of the environment to a host it does not know, so sign in to that host |
| The working copy at the last commit of the pull request or merge request | `gh pr checkout <n>` or `glab mr checkout <n>`. `HEAD` at another commit stops the review |
| The base commit in the local repository | `git fetch origin`. On GitHub the base is the last commit of the branch the pull request goes into. On GitLab it is the commit where the branch of the merge request left that branch |

### Which project

Always the one the `origin` remote names. No other remote plays a part. Every review with `--mr` needs an `origin` remote, also when `.kerpeten.yml` has `platform`.

The address of `origin`:

- It is written as `https://host/path`, `ssh://git@host/path`, `git://host/path` or `git@host:path`.
- Git's remote helper form `<helper>::<address>` works when the address is itself a URL with a host.
- The host is the host name alone. A port in the address is not passed on to the tool.
- A name in the path is letters, digits, `.`, `_` and `-`. One `.git` at the end is dropped.
- On GitHub the path is an owner and a name. On GitLab it is a namespace and a name, with any groups between.

Not supported yet:

- **Forks.** A clone of a fork reviews the pull requests or merge requests of the fork. One of the project the fork was made from is not found there, and there is no setting to name another remote.
- **GitLab under a sub-folder** of its host, such as `https://host/gitlab/group/project`. The folder is taken for a part of the project path, and the merge request is not found.

When a repository was renamed or moved and `origin` still has the old address, the platform answers with the new name. The review stops and says to point `origin` at the new address:

```sh
git remote set-url origin <address>
```

### Which platform

| Host of `origin` | Platform |
| --- | --- |
| `github.com` | GitHub |
| `gitlab.com` | GitLab |
| Any other host, such as a GitLab of your own or GitHub Enterprise | Set [`platform`](/docs/configuration/#platform) in `.kerpeten.yml` |

```yaml
platform: gitlab
```

- Kerpeten does not guess the platform. For a host it does not know, `--mr` without the key stops with an error that asks for the key.
- The key names the kind of platform only. The host and the project still come from `origin`.

### The merge request in the output

The text output starts with one line for the pull request or merge request:

```text
merge request: #12 Add a division helper (open), github github.com, project 1296269, tenant default
```

`--json` has a `merge_request` object:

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

| Field | What it is |
| --- | --- |
| `tenant` | The environment variable `KERPETEN_TENANT`, and `default` when it is not set or empty |
| `platform.kind` | `github` or `gitlab` |
| `project.id` | The platform's id of the repository. On GitLab, of the project the merge request goes into |
| `state` | `open`, `closed` or `merged` |

### Order of the checks

The order is fixed, so that a review that cannot run costs nothing:

1. The platform is chosen and the project is read from `origin`.
2. The tool reads the pull request or merge request of that project.
3. `HEAD` is checked against its last commit, and the base commit is looked up.
4. The uncommitted changes are checked.
5. The diff is made.
6. The comments of the pull request or merge request are read with the same tool.

Only then is a model called.

### Errors

Each of these stops the review before any model is called.

Exit code 2: you can put it right, and the error says how.

| Error | What to do |
| --- | --- |
| The repository has no `origin` remote, or `origin` is a path on this machine | Add an `origin` remote with the address of the project on GitHub or GitLab. Setting `platform` does not replace it |
| `origin` names no project: a remote helper without a URL, a URL with a query or a fragment, a path with other characters, one name only, or more than an owner and a name on GitHub | Correct the address of `origin`. The message shows the host and the path, never a password |
| The host of `origin` is neither `github.com` nor `gitlab.com`, and `platform` is not set | Set `platform: github` or `platform: gitlab` in `.kerpeten.yml` |
| `gh` or `glab` is not found | Install the GitHub CLI from <https://cli.github.com>, or the GitLab CLI from <https://gitlab.com/gitlab-org/cli> |
| `gh` is not signed in to the host of `origin` | Run `gh auth login --hostname <host>` |
| GitLab at the host of `origin` does not accept the sign-in of `glab` | Run `glab auth login --hostname <host>`; when `GITLAB_TOKEN` is set, correct it there |
| The pull request or merge request was not found | The message names the project that was asked, `<host>/<path>` of `origin`. Check the number, and that the sign-in can read that project; GitLab gives this answer too for a private project that `glab` cannot read. A request of another project, such as the one a fork was made from, is not read |
| `HEAD` is not the last commit of the pull request or merge request | Run `gh pr checkout <n>` or `glab mr checkout <n>`, or push your commits |
| The base commit is not in the repository | Run `git fetch origin` |
| `--mr` is not a whole number of 1 or more, or `--base` is given too | Fix the command line |

Exit code 1: the platform failed at a read.

| Error | What to do |
| --- | --- |
| A server error of the platform, an answer that cannot be read, or any other failure of `gh` or `glab` | Run again; the error text says what the tool reported |
| The read took longer than two minutes, or the answer was larger than 20,000,000 bytes | Run again; the message names the limit that was reached |
| The platform answers with a pull request or merge request of another project | The repository was renamed or moved: point `origin` at its new address |
| The comments of the pull request or merge request cannot all be read, also when their list reaches one of the two limits | Run again. Without all comments the review cannot tell which findings are already written, and would write them a second time |
| GitLab is merging the merge request right now | Run again when the merge is done |
| The GitLab merge request has no diff yet | Push a commit to its branch, or wait until GitLab has made the diff |

## The comment plan

A review with `--mr` ends with a comment plan: what a posted review would do with each finding, and the exact text it would write. Nothing is posted yet.

The text output has one line for the plan after the `findings:` line:

```text
comment plan: 1 line comments, 2 in the summary, 0 already written, 1 stored
```

A review has no comment plan when:

- it runs without `--mr`,
- its change is empty, because no model reviewed anything,
- its reviewer gave no result. Such a review ends with an error and prints no result.

### The action of each finding

Each finding gets one action. The rules are applied in this order:

| Action | When |
| --- | --- |
| `stored` | The scorer stored the finding: the judge refuted it, could not judge it, or its score is under the `summary` threshold. It is never written. |
| `suppressed_duplicate` | A line comment of Kerpeten is already on the same lines of the same file, written for the same commit. The finding is not written again. |
| `inline` | The score reaches the `inline` threshold and the whole range of the finding lies inside one hunk of the diff, on the side of the new file. Changed lines and the context lines around them both count. The finding becomes a comment on its lines. |
| `summary` | Every other finding: its score is between the two thresholds, its lines are not in one hunk of the diff, or the review already has as many line comments as [`limits.max_inline_comments`](/docs/configuration/#limits) allows. It becomes an entry of the summary comment. |

When more findings qualify for a line comment than the limit allows:

- The ones with the highest score keep their lines.
- Findings with the same score are ordered by file, then first line, then title, so the same review always gives the same plan.
- Findings that are already written do not count against the limit.

### A line comment

```text
**Division by zero is not handled** · bug · P1

`div(a, b)` returns Infinity when b is 0.

**Fix:** Check b before dividing.

👎 If you do not want this finding again, react with 👎; you can reply with the reason.
<!-- kerpeten:finding v1 head=69435fefd9f2c0a4b4f4f6d0e3c1a2b3c4d5e6f7 file=c3JjL2EudHM lines=2-4 -->
```

The comment has the title with the category and the priority, the body, the fix, and a note that asks for a thumbs-down reaction on findings you do not want again. The title, the body and the fix are the reviewer's text, in the [comment language](/docs/configuration/#comment-language).

The last line is a marker, an HTML comment that the platform does not show:

| Part | What it is |
| --- | --- |
| `head` | The commit that was reviewed |
| `file` | The path of the file, written as base64url |
| `lines` | The first and the last line of the finding |

### The summary comment

A pull request or merge request has one summary comment. It:

- names the commit that was reviewed and the number of line comments of the run,
- lists the findings of the summary, the highest score first,
- says so when the review ended early,
- has one sentence that says so when the review has nothing to report,
- ends with a marker of its own, `<!-- kerpeten:summary v1 head=<commit> -->`.

### Which comments are already written

- The comments that are already there are read only to find the ones Kerpeten wrote. The models do not get them.
- Kerpeten knows its comments by the marker, never by the author: a local review writes from your own account.
- On GitLab a line comment is a note in the diff.
- A finding counts as already written only for the commit it was written for. After a new commit it is written again.
- A finding that an earlier summary comment lists does not count as written.

### Length limits

| Text | Limit |
| --- | --- |
| A whole comment | 60,000 characters |
| The title | 300 characters. A longer one is cut and ends with `…` |
| The fix | 10,000 characters. A longer one is cut and ends with a note that says so |
| The body | Cut when it does not fit, with a note that says so |
| The summary | When it would be too long, it lists the findings that fit and says how many it does not show |

### Text that cannot break a comment

- Outside code, a `<` that could start HTML gets a backslash. Markdown does not show the backslash, so the text reads the same but cannot hide what follows it or pass for a marker.
- A code block that is left open is closed. Code is left as it is.
- A title that ends in a backslash or in `#`, or that starts or ends with `*`, gets a backslash there too, so it is shown as written.

### The plan in JSON

`--json` has a `comment_plan` object after `findings`, with the whole text of every comment:

```json
{
  "comment_plan": {
    "line_comments": [
      { "file": "src/a.ts", "start_line": 2, "end_line": 4, "body": "**Division by zero is not handled** · bug · P1\n\n..." }
    ],
    "summary": { "body": "## Kerpeten review\n\n..." }
  }
}
```

In both outputs the `action` of each finding is the planned one.

## Extra context

`--extra-context` gives the reviewer and the judge text from outside the repository, such as a ticket, a design note or a team rule. It takes a path, or `-` for stdin:

```sh
kerpeten review --dry-run --extra-context ticket.txt
kerpeten review --dry-run --extra-context - < ticket.txt
```

- The text goes into the message of the reviewer and of every judge call as data, in a block of its own.
- It must be UTF-8 text of at most 20,000 characters. A source that cannot be read, is not text, is empty or is longer stops the review before any model is called. Nothing is cut.
- There is no `.kerpeten.yml` setting for it, so a reviewed change cannot pull a file into the review.

## Rule files

A change that breaks a rule in your `AGENTS.md` or `CLAUDE.md` is a finding with the category `convention`. Its evidence cites the rule line. Here `AGENTS.md` asks for snake_case and the change writes camelCase:

```text
- src/flows/partialRefund.ts:6-6 [convention] The id of the partial refund flow is not in snake_case.
  verdict verified, priority P2, nature critical, fix_effort easy, score 45, action summary
  The `id` of the new flow is `partialRefund`; the project rule says that flow ids are written in snake_case.
  fix Change the `id` to `partial_refund`.
  rationale `AGENTS.md` says that the ids of the flows under `src/flows/` are in snake_case; the `id` of the new flow is `partialRefund`, which is camelCase.
  evidence AGENTS.md:5: The `id` fields of the flows under `src/flows/` must be in snake_case.
  evidence src/flows/partialRefund.ts:6: The `id` of the new flow is `partialRefund`, in camelCase.
```

- **Which files.** An `AGENTS.md` or a `CLAUDE.md` in the repository root, tracked at `HEAD`. An untracked rule file is ignored.
- **Who gets them.** The reviewer gets the text in its message, as data. The judge does not: it reads the rule lines a finding cites with its tools.
- **Links.** A link that leaves the repository is not read, and that is reported on stderr.
- **The same text twice.** When both files have the same text, as when `CLAUDE.md` links to `AGENTS.md`, it is sent once.
- **Long files.** A rule file longer than 40,000 characters is cut, and the cut is reported on stderr like a cut diff.
- **Rules that are ignored.** Rules about how a person or an agent should work, such as which commands to run, are not code rules.

## The judge

1. The candidate filter drops findings whose file or lines do not exist at `HEAD`.
2. Each kept finding goes to the judge in its own call.

When no finding is left, because the reviewer reported none or the filter dropped them all, the judge is not called.

The judge has its own [limits](/docs/configuration/#limits) beside the reviewer's.

## Output

One block for each finding. This is the start of the output of a real run:

```text
review: 524f2b14fb27..69435fefd9f2, 2 changed files, prompt reviewer v4
findings: 4
- src/flows/partialRefund.ts:10-10 [bug] The handling fee is not rounded down to whole cents.
  verdict verified, priority P1, nature critical, fix_effort easy, score 70, action inline
  For a request of 100 cents the 1.5% fee is taken as 1.5 cents instead of being rounded down to 1 cent. The flow returns 98.5 cents instead of 99.
  fix Round the handling fee down to whole cents before you take it from the refund.
  rationale A request of 100 cents passes the check for a positive amount, and the fee of 1.5 cents is taken without rounding, so the flow returns 98.5 cents instead of 99.
  evidence src/flows/partialRefund.ts:10: The percentage is stored without rounding, so it can be a part of a cent.
  evidence src/flows/partialRefund.ts:12: The fee is taken from the requested amount as it is.
  evidence AGENTS.md:6: Money must be a whole number of cents.
```

| Field | From | What it is |
| --- | --- | --- |
| Place, category, title, body | Reviewer | The file and lines, the kind of defect and its description |
| `fix` | Reviewer | How to fix the finding, in one to three sentences, or what has to be checked or decided when the fix is not clear |
| `evidence` | Reviewer | The places the finding rests on |
| `verdict` | Judge | `verified`, `unverified` or `refuted` |
| `priority`, `nature`, `fix_effort` | Judge | The judge's labels |
| `rationale` | Judge | Why the judge decided so. It also says when the `fix` note is wrong; the note does not change the verdict or the score |
| `score` | Scorer | 0-100, from the judge's labels |
| `action` | Scorer | What a posted review would do: `inline` for a comment on its line, `summary` for the summary comment, `stored` for the run record only |

About the action:

- The [`thresholds`](/docs/configuration/#thresholds) in `.kerpeten.yml` set the scores for `inline` and `summary`.
- Nothing is posted in a dry run, so the action only tells what a posted review would do.
- With `--mr` the action is the one of [the comment plan](#the-comment-plan). The plan also knows the diff, the limit of line comments and what is already written, and its action can be `suppressed_duplicate` too.
- A finding the judge could not judge shows its `judge_error` instead of the labels and gets `stored`. The command still exits with 0.

### Usage

The usage is reported per role: a `reviewer` entry, and a `judge` entry only when the judge ran. The `judge` entry is the sum of all judge calls. When the change is empty, no model runs and the usage list is empty.

### JSON

`--json` prints the same fields:

| Key | When it is there |
| --- | --- |
| [`merge_request`](#the-merge-request-in-the-output) | With `--mr` |
| `findings` | Always |
| [`comment_plan`](#the-comment-plan) | When the review has a comment plan |
| `usage` | Always |

### Limits that end a review early

A limit that ends the reviewer early and a limit that ends the judge stage are reported on stderr as separate lines, each with its reason, also with `--json`.
