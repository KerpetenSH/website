---
title: Reviewing
description: "How to review a branch, a pull request or a merge request, write the comments to the pull request or merge request, and read the result."
---

`kerpeten review --dry-run` reviews the change between a base and your last commit and prints the findings.

```sh
cd /path/to/your-repository
kerpeten review --dry-run
```

`kerpeten review --mr <n>` reviews a GitHub pull request or a GitLab merge request and [writes its comments to it](#writing-the-comments-to-a-pull-request):

```sh
kerpeten review --mr 12
```

> **Status:** Kerpeten writes comments to a GitHub pull request and to a GitLab merge request. Nothing is sent to the backend yet.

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

### Skipped files

Mechanical files are left out of the diff: lockfiles, minified files, snapshots, generated files and binary files. [`ignore` and `include`](/docs/configuration/#skipped-files) in `.kerpeten.yml` change the list.

The output names every skipped file with its rule:

```text
review: 524f2b14fb27..69435fefd9f2, 2 changed files, prompt reviewer v12
skipped files: 3
  bun.lock (lockfile)
  logo.png (binary)
  vendor/x.go (ignore: vendor/**)
```

- The `review:` line counts the reviewed files only. With no skipped file, the `skipped files` lines are not printed.
- The reviewer is told the names of the skipped files, never their diff. It can still read a skipped text file with its tools.
- A finding on a skipped file is kept. On a pull request it goes to the summary comment, not to a line.
- When every changed file is skipped, the review ends with exit code 0 and no model call, and lists the files.
- An [incremental run](#a-later-run) lists the skipped files of the commits it reviewed, not of the whole pull request.

## Reviewing a pull request or merge request

```sh
gh pr checkout 12      # on GitHub
glab mr checkout 12    # on GitLab
kerpeten review --dry-run --mr 12
```

`--mr <n>` reviews pull request or merge request `n` of the project the `origin` remote names. On GitLab, `n` is the number inside the project, the one in `!12`.

With `--dry-run` the review writes nothing. Without it, it [writes its comments to the pull request or merge request](#writing-the-comments-to-a-pull-request).

What `--mr` changes:

- The reviewer gets the title and the description instead of the branch name and the commit messages. When the description is empty, it gets the commit messages. Both are data for the models, like the diff.
- The output shows a [comment plan](#the-comment-plan): the comments Kerpeten writes, or with `--dry-run` would write.
- Kerpeten reads through `gh` on GitHub and `glab` on GitLab. It uses the sign-in of that tool and holds no token of its own. With `--dry-run` it only reads.

`--mr` and `--base` do not go together: the pull request or merge request names its own base.

### What it needs

| Need | How to get it |
| --- | --- |
| `gh` or `glab`, signed in to the host of `origin` | `gh auth login --hostname <host>` or `glab auth login --hostname <host>`. A public project on gitlab.com is read without a sign-in. `glab` does not send a `GITLAB_TOKEN` of the environment to a host it does not know, so sign in to that host |
| The working copy at the last commit of the pull request or merge request | `gh pr checkout <n>` or `glab mr checkout <n>`. `HEAD` at another commit stops the review |
| The base commit in the local repository | `git fetch origin`. The base is a commit of the branch the pull request goes into: on GitHub the one the pull request names as its base, on GitLab the last commit of the target branch when the branch of the merge request was last pushed |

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
- The key is read from the `.kerpeten.yml` of your working copy. Every other setting comes from [the base branch](/docs/configuration/#which-file-a-review-reads).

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
4. The configuration is read [from the base commit](/docs/configuration/#which-file-a-review-reads), and the keys of both models are checked.
5. The [`--context-file`](#known-findings) file is read.
6. The uncommitted changes are checked.
7. The [`--extra-context`](#extra-context) text is read.
8. The diff is made.
9. The comments of the pull request or merge request are read with the same tool.
10. On GitLab, a run that is to write checks for [draft comments of your own](#on-gitlab).
11. When a summary comment of Kerpeten is there, the account that runs the review is read, to choose [what a later run reviews](#a-later-run).

Only then is a model called. The comments are written last, after both models ran.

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
| In a CI job for a pull request or merge request, the number cannot be read: `GITHUB_EVENT_PATH` is missing or holds no `pull_request.number`, or `CI_MERGE_REQUEST_IID` is not a number | Give `--mr <n>` |
| `--mr` without `--dry-run` in a GitLab repository, and your account has draft comments on the merge request | [Publish or delete your drafts](#on-gitlab), or run with another account |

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

A review with `--mr` makes a comment plan: what happens to each finding, and the exact text of each comment.

- With `--dry-run` the plan is only shown.
- Without it, the plan is [written to the pull request or merge request](#writing-the-comments-to-a-pull-request).

The text output has one line for the plan after the `findings:` line:

```text
comment plan: 1 line comments, 2 in the summary, 0 already written, 1 stored
```

A review has no comment plan when:

- it runs without `--mr`,
- its change is empty, because no model reviewed anything,
- its reviewer gave no result, or the ChatGPT plan stopped it. Such a review ends with an error and prints no result,
- it is to write its comments and the judge could not judge any finding; see [When nothing is written](#when-nothing-is-written).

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
🟠 **P1** · 🐛 Bug

**Division by zero is not handled**

`div(a, b)` returns Infinity when b is 0.

---

**🔧 Fix**

Check b before dividing.

---

<sub>👎 If you do not want this finding again, react with 👎; you can reply with the reason.</sub>
<!-- kerpeten:finding v1 head=69435fefd9f2c0a4b4f4f6d0e3c1a2b3c4d5e6f7 file=c3JjL2EudHM lines=2-4 -->
```

The comment has the priority and the category, the title, the problem, the fix under a rule of its own, and a small note that asks for a thumbs-down reaction on findings you do not want again. The title, the problem and the fix are the reviewer's text, in the [comment language](/docs/configuration/#comment-language).

| Priority | Category |
| --- | --- |
| 🔴 P0 · 🟠 P1 · 🟡 P2 · ⚪ P3 | 🐛 Bug · 🔒 Security · 🔀 Concurrency · ⚠️ Error handling · 📜 Contract · ⚡ Performance · 📏 Convention |

A finding the judge could not judge has no priority, so its text has no priority badge. Such a finding is not written as a comment; the summary only counts it.

The last line is a marker, an HTML comment that the platform does not show:

| Part | What it is |
| --- | --- |
| `head` | The commit that was reviewed |
| `file` | The path of the file, written as base64url |
| `lines` | The first and the last line of the finding |

### The summary comment

A pull request or merge request has one summary comment. It:

- names the commit that was reviewed and the number of line comments of the run, and how many findings already had a line comment when there are any,
- lists the findings of the summary, the highest score first, each with its priority in its heading, its place and category below it and a rule before the next one,
- shows the open question of a finding that is not verified, marked with ❓,
- says so when the run was not whole, in a note that starts with ⚠️: the review ended early, changed files were [not reviewed](#files-that-were-not-reviewed), a comment could not be written, or the judge could not check a finding,
- says so, in a note that starts with ⚠️, when the change edits `.kerpeten.yml`, since [its settings are not in force](/docs/configuration/#which-file-a-review-reads), and when the base commit has no usable file, so that the review took the file of the change,
- has one sentence that says so when the review has nothing to report,
- ends with a marker of its own, `<!-- kerpeten:summary v1 head=<commit> -->`.

### Which comments are already written

- The comments that are already there are read only to find the ones Kerpeten wrote. The models do not get them.
- Kerpeten knows its comments by the marker, never by the author: a local review writes from your own account.
- On GitLab a line comment is a note in the diff.
- A finding counts as already written only for the commit it was written for. A [later run](#a-later-run) reviews only the new commits, so the finding does not come back. A full review at a new commit writes it again.
- A finding that an earlier summary comment lists does not count as written.

### Length limits

| Text | Limit |
| --- | --- |
| A whole comment | 60,000 characters |
| The title | 300 characters. A longer one is cut and ends with `…` |
| The fix | 10,000 characters. A longer one is cut and ends with a note that says so |
| The body of a line comment | Cut when it does not fit in the whole comment, with a note that says so |
| The body of a finding in the summary | 10,000 characters. A longer one is cut and ends with a note that says so |
| The open question | 1,000 characters, with its label. A longer one is cut and ends with a note that says so |
| The summary | When it would be too long, it lists the findings that fit and says how many it does not show |

### Text that cannot break a comment

- Outside code, a `<` that could start HTML gets a backslash. Markdown does not show the backslash, so the text reads the same but cannot hide what follows it or pass for a marker.
- A code block that is left open is closed. Code is left as it is.
- A title that ends in a backslash or in `#`, or that starts or ends with `*`, gets a backslash there too, so it is shown as written.

### Mentions and issue references

A comment is sent from your own account, and its text comes from a model. So outside code, Kerpeten writes these as code, in backticks:

| In the text of a model | Examples |
| --- | --- |
| A mention of a user or a team | `@name`, `@org/team` |
| A reference to an issue or a pull request | `#12`, `owner/repo#12`, `owner#12`, `GH-12` |
| A GitLab reference | `!12`, `&12`, `GL-12`, `~label`, `%milestone`, `$12`, `[issue:12]` |
| A line that starts with `/` and a word | `/close`, `/title New title`, `/usr/bin` |

They read the same, but nobody is notified and no issue is linked.

The last row matters on GitLab. There a line such as `/close` in a comment is a quick action: GitLab runs it with the rights of the account that wrote the comment. As code it does nothing. The rules are the same on both platforms, so a comment looks the same on GitHub and on GitLab.

- Text inside a code span or a code block is not changed.
- A character reference for `@` or `#`, such as `&#64;`, is shown as written, so it makes no mention.
- A backslash right before a reference that starts with a letter, as in `\GH-12`, is shown as a backslash, and the reference after it is written as code.
- In a text that holds a table, GitHub ends a code span where its cell ends. Backticks in two cells make no code there, so a mention between them is written as code like any other.
- Not covered: a plain URL of another issue or pull request. GitHub still adds a "mentioned" note there.

### The plan in JSON

`--json` has a `comment_plan` object after `findings`, with the whole text of every comment:

```json
{
  "comment_plan": {
    "line_comments": [
      { "file": "src/a.ts", "start_line": 2, "end_line": 4, "body": "🟠 **P1** · 🐛 Bug\n\n**Division by zero is not handled**\n\n..." }
    ],
    "summary": { "body": "## Kerpeten review\n\n..." }
  }
}
```

With `--dry-run` the `action` of each finding is the planned one. A run that wrote shows what was written, and adds a [`comment_ref`](#the-written-comments-in-the-output) to each written comment.

## Writing the comments to a pull request

`kerpeten review --mr <n>` without `--dry-run` reviews pull request `n` on GitHub and writes its comments to it:

```sh
gh pr checkout 12
kerpeten review --mr 12
```

The pull request then has:

| On the pull request | What it holds |
| --- | --- |
| One review | A [line comment](#a-line-comment) for each finding with the action `inline`. They are sent together, at the commit that was reviewed |
| One [summary comment](#the-summary-comment) in the conversation | The reviewed commit, the number of line comments of the run and the findings with the action `summary`. A later run updates it and adds no second one |

- The comments come from the account `gh` is signed in with on the host of `origin`. Kerpeten holds no GitHub token. The account needs the right to comment on the pull request.
- A review without findings writes or updates the summary comment too. It says that nothing was found.
- A pull request whose change is empty gets no comment.

The other forms of the command:

| Command | What happens |
| --- | --- |
| `kerpeten review --dry-run --mr 12` | Writes nothing and shows the comments it would write |
| `kerpeten review --mr 12` in a GitLab repository | Writes to merge request 12. [On GitLab](#on-gitlab) says what differs |
| `kerpeten review` in a CI job for a pull request or merge request | Takes the number from the job: from the event of a GitHub Actions `pull_request` or `pull_request_target` job, or from `CI_MERGE_REQUEST_IID` in GitLab CI. The `merge request:` line ends with `number from GITHUB_EVENT_PATH` or `number from CI_MERGE_REQUEST_IID` |
| `kerpeten review` without `--mr`, anywhere else | There is no pull request to write to. The review stops with exit code 2 and says to give `--mr <n>` or `--dry-run` |

### On GitLab

`kerpeten review --mr <n>` writes to a GitLab merge request in the same way:

```sh
glab mr checkout 12
kerpeten review --mr 12
```

| On the merge request | What it holds |
| --- | --- |
| One thread per line comment | Made as draft comments first and published together with one request, like a review you submit by hand |
| One summary comment | As on GitHub. A later run updates it |

- **The account.** The comments come from the account `glab` is signed in with, or from the token in `GITLAB_TOKEN`. The token needs the `api` scope. A project or group access token gives the comments a bot user of their own. `CI_JOB_TOKEN` is not enough.
- **Your own draft comments stop a writing run.** GitLab publishes all drafts of an account on a merge request at once, so the publish would also send a review you have not finished. When your account has such a draft, the run stops before any model is called, with exit code 2, and says how many there are. Publish or delete them, or run with another account. `--dry-run` is never stopped by them.
- **All or nothing.** When one draft cannot be made, Kerpeten deletes the drafts it made and publishes nothing. A merge request never gets half a review.
- **A line GitLab cannot place** moves its finding to the summary comment, and the run still ends with 0. The same happens for a file GitLab shows collapsed or as too large.
- **A draft an earlier run left behind** after a failure is deleted by the next run. Kerpeten knows it by its hidden marker.
- The error lines say `GitLab` where the GitHub ones say `GitHub`: `not written:` and `it is not known whether GitLab wrote it:`.

### A later run

The first run reviews the whole pull request. A later run reviews only the commits that came after the last reviewed one:

```text
review: 69435fefd9f2..a81c03e4d7b5, 1 changed files, prompt reviewer v12
scope: incremental, since last reviewed commit 69435fefd9f2
```

| Run | What it reviews |
| --- | --- |
| The first run | The whole pull request |
| A later run, after new commits | Only the commits after the last reviewed one |
| A later run, nothing new | Nothing. No model is called, nothing is written, exit code 0 |
| Any run with `--full` | The whole pull request again |

The `scope:` line after the `review:` line says which one it was:

| Run | `scope:` line |
| --- | --- |
| The first run, or a run with `--full` | `scope: full` |
| A later run, after new commits | `scope: incremental, since last reviewed commit 69435fefd9f2` |
| A later run, nothing new | `scope: nothing new since last reviewed commit a81c03e4d7b5; --full reviews the whole pull request again` |
| A later run that has to review everything | `scope: full, fallback: ...`, see [below](#when-a-later-run-reviews-everything) |

On GitLab the "nothing new" line ends with `the whole merge request again`.

- **Where the last reviewed commit lives.** In the hidden [marker](#the-summary-comment) of the summary comment, and nowhere else. Delete your summary comment and the next run reviews the whole pull request.
- **Only your own summary counts.** A summary comment of another account is ignored, whatever its marker says. So nobody else's comment can make your review skip commits.
- **In GitHub Actions, "your own" is `github-actions[bot]`.** The workflow's own token cannot read its account: GitHub answers HTTP 403. When that happens and the variable `GITHUB_ACTIONS` is `true`, as GitHub Actions sets it in every job, Kerpeten takes the name that token writes under and logs a warning. A job that uses the token of another app reviews the whole pull request each time.
- **The summary shows the latest run.** After an incremental run it lists only that run's findings and says so: "Reviewed only the commits after `<commit>`. Earlier findings are not listed again." The line comments of earlier runs stay.
- **A run that was not whole does not move the last reviewed commit.** That is a run a limit ended early, a run that left a changed file [not reviewed](#files-that-were-not-reviewed), a run where the judge could not judge a finding, or a run where a line comment could not be written. So the next run does not skip what this one missed.
- **`--dry-run --mr` chooses in the same way.** It writes nothing, so it never moves the last reviewed commit.
- **Nothing is fetched.** The last reviewed commit must be in your clone.

With `--full` at a commit that was reviewed before, no comment is written twice: a finding whose line comment is already there for the same commit gets the action `suppressed_duplicate`, and the summary comment is updated.

### When a later run reviews everything

Sometimes the last reviewed commit cannot be used. The run then reviews the whole pull request and says why:

```text
scope: full, fallback: the last reviewed commit is no longer part of the branch (last reviewed commit 69435fefd9f2)
```

| Reason in `--json` | What happened |
| --- | --- |
| `account_unknown` | The account that runs the review could not be read |
| `other_account` | The summary comment that is there was written by another account |
| `not_whole` | The last review was not whole |
| `commit_missing` | The last reviewed commit is not in your clone |
| `not_ancestor` | The last reviewed commit is no longer part of the branch, as after a rebase or a force-push |
| `base_moved` | The base branch was merged into the branch since the last review |

This works the same on GitLab.

### The written comments in the output

A run that wrote has one more line after the `comment plan:` line:

```text
comment plan: 1 line comments, 1 in the summary, 0 already written, 0 stored
comments written: 1 line comments, summary comment github:issue_comment/3051872264
```

The `verdict` line of each written finding ends with its `comment_ref`. Here `...` stands for the start of the line:

```text
  ... score 70, action inline, comment_ref github:review_comment/2284731095
  ... score 45, action summary, comment_ref github:issue_comment/3051872264
```

| Action | `comment_ref` |
| --- | --- |
| `inline` | Its own line comment, `github:review_comment/<id>` |
| `summary` | The summary comment, `github:issue_comment/<id>` |
| `stored`, `suppressed_duplicate` | None |

- In a dry run no finding has a `comment_ref`.
- The form is `<platform>:<kind>/<id>`, 1 to 256 characters. With the pull request known, it is enough to find the comment.
- The actions and the `comment plan:` line say what was really written. A finding whose lines GitHub did not take counts in the summary, and one whose write failed counts as stored.
- When the summary comment could not be written, the `comments written:` line ends with `summary comment not written`.

Two more kinds exist:

| `comment_ref` | When |
| --- | --- |
| `github:review/<id>` | The review. A line comment has this ref only when its own id could not be read back after the write |
| `gitlab:note/<id>` | A comment on a GitLab merge request: a line comment or the summary comment |

`--json` has the same refs. Each written finding has `comment_ref` as its last key, and so has each written comment of `comment_plan`:

```json
{
  "comment_plan": {
    "line_comments": [
      {
        "file": "src/a.ts",
        "start_line": 2,
        "end_line": 4,
        "body": "🟠 **P1** · 🐛 Bug\n\n**Division by zero is not handled**\n\n...",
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

### Exit codes

| Exit code | When |
| --- | --- |
| `0` | The review ran and every planned comment was written |
| `1` | A finding that was to be written is in no written comment, or [nothing was written](#when-nothing-is-written). Also, as in a dry run, when the platform failed or the reviewer gave no result. The line for that is `kerpeten review: the reviewer gave no result (<reason>): <error>`, with a [reason](#limits-that-end-a-review-early) such as `model_error` |
| `2` | A wrong input, as in a dry run. Also a review without `--dry-run` that has no `--mr`, or a GitLab merge request on which your account has [draft comments of its own](#on-gitlab) |

These count as written, so the exit code stays 0:

- a finding that went to the summary comment because GitHub did not take a comment on its lines,
- a new summary comment written beside the one of another account.

### When a comment cannot be written

| What happens | What Kerpeten does | Exit code |
| --- | --- | --- |
| GitHub does not take a comment on its lines: the lines are not in the diff as GitHub shows it, and it answers "Line could not be resolved" | The finding goes to the summary comment and its action becomes `summary`. This is no error | 0 |
| GitHub refuses the whole review for a reason that names no line, such as a pending review of your own | No line comment of that review is written, and nothing is sent again | 1 |
| Any other comment fails | The other comments are still written. The finding of the failed one gets the action `stored` | 1 |

A failed comment gives one line on stderr that says which comment was not written and why. The findings are printed either way.

For a token that may not write, the line is `kerpeten review: summary comment: not written: GitHub does not let the account gh is signed in to github.com with do this (HTTP 403): Resource not accessible by personal access token`.

The summary comment then counts the findings without a comment: `⚠️ Findings whose comment may be missing here, because writing it failed: 2. The output of the review run lists them.` It never says that the review found nothing while such a finding exists.

#### Written or not

The start of the message says whether GitHub wrote the comment:

| The message starts with | Meaning | When |
| --- | --- | --- |
| `not written:` | GitHub wrote nothing | GitHub refused the request with a status from 400 to 499, or `gh` is not signed in |
| `it is not known whether GitHub wrote it:` | The comment may be there | The call reached its time limit of two minutes, GitHub answered with a server error (500 and above), or the connection broke |

After either one, run again. What is already written is not written a second time.

#### Messages

Each line starts with the comment it is about: `line comment on <file>:<lines>:`, `summary comment:` or `finding on <file>:<lines>:`.

| Message on stderr | What to do |
| --- | --- |
| `not written: your account has a review on this pull request that is not submitted yet ...` | Open the pull request on GitHub, submit or delete your pending review, and run again |
| `not written: GitHub refused the request as invalid (HTTP 422): ...` | GitHub refused the whole review for a reason that names no line. The text after it is GitHub's own. Nothing was written |
| `not written: GitHub does not let the account gh is signed in to <host> with do this (HTTP 403): ...` | The account may not comment on the pull request. Check its rights, or sign in with another account |
| `not written: gh is not signed in to <host> ...` | Run `gh auth login --hostname <host>` and run again |
| `not written: GitHub did not find what the write is for (HTTP 404) ...` | The pull request or the summary comment was removed, or the account may not write to the repository. Check the rights of the account and run again |
| `not written: gh api failed (exit 1): ... (HTTP 4xx)` | GitHub refused the request, for example at a rate limit. The text is GitHub's own. Run again later |
| `it is not known whether GitHub wrote it: gh did not finish within 120 seconds ...`, `... gh api failed (exit 1): ... (HTTP 5xx)`, or an error of `gh` without a status | Look at the pull request, then run again. Nothing is written twice |
| `summary comment: not written: ...` | As the rows above. The findings of the summary stay `stored` in this run |
| `finding on <file>:<lines>: not written: ... the summary comment is too long to hold it` | The finding is in no comment, only in the output of the run. Fewer or shorter findings fit: fix some and run again |

### When nothing is written

In these cases the review writes no comment at all, and the summary comment that is on the pull request stays as it is. The command ends with exit code 1.

| Case | Line on stderr | The findings |
| --- | --- | --- |
| The judge could not judge any finding, for example because the judge model was down | `no comment was written: the judge could not judge any of the <n> findings; the output shows them with their judge_error`. With one finding it says `the judge could not judge the 1 finding; the output shows it with its judge_error` | Printed with their `judge_error`. The output has no comment plan |
| The pull request moved to another commit during the review | `no comment was written: pull request 12 moved to commit <new sha> during the review, which is of commit <reviewed sha>; run again to review the new commit` | Printed, all with the action `stored` and without a `comment_ref` |
| The pull request could not be read again before the write | `no comment was written: pull request 12 could not be read again before the write, so it is not known whether it is still at the reviewed commit: ...` | As in the row above |
| The ChatGPT plan stopped the review, in the reviewer or in the judge: a usage limit, or a sign-in that is not accepted | `the review stopped and gave no result: ...` | Not printed |

What to do:

- **The judge judged nothing.** Each `judge_error` says why. Fix the cause, such as the model, the key or a limit, and run again.
- **The pull request moved.** Somebody pushed while the review ran. Get the new commit with `gh pr checkout 12` or `git pull` and run again.
- **The ChatGPT plan stopped the review.** [ChatGPT plan](/docs/chatgpt-plan/#what-stops-a-review) lists the causes.

Not among these cases:

- With `--dry-run`, a review whose judge judged nothing prints the findings with their `judge_error`, has a plan that stores them all and ends with exit code 0.
- When the judge judged some findings and not others, the judged ones are written as always. The summary comment counts the others: `⚠️ Findings that could not be checked, so they are not written here: 2. The output of the review run lists them.`

Kerpeten sees a new commit because it reads the pull request once more, right before the first write.

### The summary comment of another account

The summary comment on a pull request may be one your account cannot change, because Kerpeten finds it by its marker and does not look at the author.

| Your account | What happens | Exit code |
| --- | --- | --- |
| May change the comments of others, as an account with write access to the repository usually may | The one summary comment is updated | 0 |
| May comment, but may not change that comment: GitHub answers 403 or 404 to the update | Kerpeten leaves that comment as it is, logs a warning and writes a summary comment of its own. The pull request then has one summary comment for each such account | 0 |
| May not write at all | The update and the new comment are both refused. The findings stay `stored`, and stderr has a `summary comment: not written: ...` line | 1 |

### Known limits

| Limit | What happens |
| --- | --- |
| Two runs for the same pull request at the same time | They are not kept apart. Both read the comments before either writes, so both can write the line comment of a finding and both can make a summary comment. A later run treats both line comments as written, updates the first summary comment and logs a warning that names the others. Delete the extra comments by hand |
| A partial run after a complete one | The summary comment always shows the latest run. A run that a limit ended early replaces the summary of a complete run of the same commit, so a finding that only the complete run had is no longer in it. The new summary says that the review is partial. The line comments of the earlier run stay |
| A commit that arrives after the last read of the pull request | It is not seen. The comments are written for the commit before it: the line comments are sent with the reviewed commit, and the summary names it |
| Several accounts on one pull request | Accounts with write access update the same summary comment. Only its author gets incremental reviews; every other account reviews the whole pull request each time |
| A summary comment written by Kerpeten 0.3.0 | It names the head commit also when that run was partial. The first run after the update trusts it. Use `--full` once when in doubt |
| A summary that would be too long | It shows the findings that fit and says how many it leaves out. A finding it leaves out gets the action `stored` and no `comment_ref`. When the plan was to write that finding, the command ends with exit code 1 |

## Extra context

`--extra-context` gives the reviewer and the judge text from outside the repository, such as a ticket, a design note or a team rule. It takes a path, or `-` for stdin:

```sh
kerpeten review --dry-run --extra-context ticket.txt
kerpeten review --dry-run --extra-context - < ticket.txt
```

- The text goes into the message of the reviewer and of the judge as data, in a block of its own.
- It must be UTF-8 text of at most 20,000 characters. A source that cannot be read, is not text, is empty or is longer stops the review before any model is called. Nothing is cut.
- There is no `.kerpeten.yml` setting for it, so a reviewed change cannot pull a file into the review.

## Known findings

`--context-file <path>` gives the reviewer findings that are already known, so that it does not report them again. The file is JSON:

```json
{
  "known": [
    { "title": "Division by zero is not handled", "file": "src/a.ts" },
    { "title": "The fee is not rounded", "file": "src/flows/partialRefund.ts", "reason": "Fees are rounded by the caller" }
  ]
}
```

| Key | What it is |
| --- | --- |
| `known` | Required. The list of known findings; it may be empty |
| `title`, `file` | Required in each entry: the title of the finding and its file |
| `reason` | Optional: why it is not a defect |

- **What the reviewer and the judge get.** One line per entry: the file, the title and, with a `reason`, "marked as not a defect" and the reason. Each of the three is cut to 500 characters and put on one line. The reviewer does not report them again. For the judge they are context: a finding gets its labels from the code.
- **How much.** At most 200 entries and 40,000 characters. The rest is left out, and a warning on stderr says how many.
- **The file.** UTF-8 JSON of at most 5,000,000 bytes. Other keys are ignored.
- **A bad file** stops the review with exit code 2 before any model is called. The message names the file and the problem: it cannot be read, is too large, is not valid JSON, or is `not a context pack` with the keys that are wrong.

## Permission groups

`--read` and `--all` choose the permission group of a review: which permissions the tools of the reviewer and the judge get.

| Flag | Permissions |
| --- | --- |
| `--all` | Every permission. The default when neither flag is given |
| `--read` | `repo:read`, `repo:search` and `skills:read`: read and search the files of the repository, and read its [skills](/docs/skills/) |

- Both models list only `repo:read`, `repo:search` and `skills:read` for their tools (`read_file`, `list_dir`, `grep`, `glob`, `read_skill`). So today both groups give them the same tools.
- Two at once is a usage error with exit code 2: `kerpeten review: give at most one permission group flag, not --all and --read`.
- `kerpeten capabilities` lists the groups and the permissions each model lists.

## Rule files

A change that breaks a rule in your `AGENTS.md` or `CLAUDE.md` is a finding with the category `convention`. Its evidence cites the rule line. Here `AGENTS.md` asks for snake_case and the change writes camelCase:

```text
- src/flows/partialRefund.ts:6-6 [convention] The id of the partial refund flow is not in snake_case.
  verdict verified, impact cosmetic, trigger n/a, fix_effort n/a, origin introduced, priority P2, score 45, action summary
  The `id` of the new flow is `partialRefund`; the project rule says that flow ids are written in snake_case.
  fix Change the `id` to `partial_refund`.
  rationale `AGENTS.md` says that the ids of the flows under `src/flows/` are in snake_case; the `id` of the new flow is `partialRefund`, which is camelCase.
  evidence AGENTS.md:5: The `id` fields of the flows under `src/flows/` must be in snake_case.
  evidence src/flows/partialRefund.ts:6: The `id` of the new flow is `partialRefund`, in camelCase.
```

- **Which files.** An `AGENTS.md` or a `CLAUDE.md` in the repository root, tracked at `HEAD`. An untracked rule file is ignored.
- **Who gets them.** The reviewer and the judge get the text in their message, as data.
- **Links.** A link that leaves the repository is not read, and that is reported on stderr.
- **The same text twice.** When both files have the same text, as when `CLAUDE.md` links to `AGENTS.md`, it is sent once.
- **Long files.** A rule file longer than 40,000 characters is cut, and the cut is reported on stderr like a cut diff.
- **Rules that are ignored.** Rules about how a person or an agent should work, such as which commands to run, are not code rules.
- **With a `REVIEW.md`.** The rule files are not read. See [REVIEW.md](#reviewmd).
- **Rules of one part of the project.** Put them into a [skill](/docs/skills/): the reviewer reads a skill only when the change touches the code it covers.

## REVIEW.md

A `REVIEW.md` in the repository root tells Kerpeten how this project wants to be reviewed: what to look at, what to leave out and what to report always. It can also hold rules for the code.

```md
# Review instructions

- Do not report anything in files under `migrations/`. They are written once and never run again.
- Every exported function has an explicit return type.
```

With this file, a defect in `migrations/002_orders.ts` is not reported, and an exported function without a return type is a `convention` finding whose evidence cites the line of `REVIEW.md`:

```text
- src/math.ts:5-5 [convention] The exported `average` function lacks an explicit return type.
  verdict verified, impact cosmetic, trigger n/a, fix_effort n/a, origin introduced, priority P2, score 45, action summary
  fix Declare `number` as the return type of `average`.
  evidence REVIEW.md:4: Every exported function must have an explicit return type.
  evidence src/math.ts:5: The exported declaration has no return type annotation.
```

- **It takes the place of the rule files.** When `REVIEW.md` is there, `AGENTS.md` and `CLAUDE.md` are not read. Put the code rules the reviewer should check into `REVIEW.md`.
- **Which file.** The `REVIEW.md` in the repository root of the branch the change goes into: the commit of `--base`, or the base commit of the pull request. On GitLab that is the last commit of the target branch when the branch of the merge request was last pushed, so a `REVIEW.md` that the target branch got later counts after the next push. It is never read from the change itself.
- **A pull request cannot change its own instructions.** A change that adds, edits or removes `REVIEW.md` is reviewed with the file of the base branch, and the new file is in force once it is merged. The log warns: `"review instructions of the change are not in force" file=REVIEW.md base=<commit>`. The reviewer sees the edit in the diff and reviews it like any other file.
- **Who gets it.** The reviewer gets the text in its message on every run. The judge gets the same text, as data: it cannot change a label.
- **What it can change.** What the reviewer reports. It cannot change the score, the priority or the action of a finding: those come from [what the judge marks](#what-the-judge-marks). It cannot change the reviewer's tools or the form of its findings either.
- **Long files.** A `REVIEW.md` can be up to 40,000 characters long. A longer one stops the review with exit code 2 and a message that says how long it is: Kerpeten never cuts it, since a cut would drop instructions without a word. Shorten the file on the base branch.
- **A file that cannot be read.** A `REVIEW.md` on the base branch that is not a regular file (a link, a submodule), is not UTF-8 text or is too large to read stops the review with exit code 2 before any model call. Kerpeten does not go on without it and does not fall back to the rule files.
- **In the log.** `"review instructions read" file=REVIEW.md base=<commit> chars=<n>`.
## The judge

1. The candidate filter checks each finding against the files at `HEAD`. It drops a finding that does not point at real lines, and clips a long one. In a [review in parts](#a-large-diff-in-parts) it then drops a finding that repeats one of an earlier part.
2. The kept findings go to the judge, which labels them one after the other in one session. The session starts with what the reviewer got about the change: the title and the description, the changed and the skipped files, the known findings, the rule files or `REVIEW.md`, the list of skills and the extra context. For each finding the judge then gets the diff and the finding. In a [review in parts](#a-large-diff-in-parts) that is the diff of the part the finding comes from, and in a [later run](#a-later-run) the diff holds the new commits.
3. Every finding starts from the start of the session. When a finding has its labels, the judge's work on it is taken out of the session: its tool calls, what they gave back and its replies. So for every finding the judge sees the change, the diff and that one finding, exactly as a session of its own would, and nothing it read for another finding can move a label. No summary is written for this and no model call is made.
4. The change is the same for every finding, and so is the diff while the next finding comes from the same part. The judge reads both from the [prompt cache](/docs/configuration/#the-prompt-cache) and pays the full price only for the finding and its own work.
5. The labels of a finding are final once they are written. A note under the key of another finding is refused, so the judge cannot change the labels of an earlier finding while it works on a later one.

With [`max_judge_parallel`](/docs/configuration/#one-session-or-many) above 1, each finding has a judge session of its own, which gets the change, the diff of the finding's part and that one finding.

A model call that fails ends the one judge session. The findings after it get a `judge_error` that says so: `the judge stopped before this finding: <error>`. The labels written until then are kept.

The filter drops a finding for one of these reasons:

| Reason | The finding |
| --- | --- |
| `bad_path` | Its path is empty, absolute, ends with `/` or has a `.` or `..` part |
| `no_file` | Its file is not in the commit `HEAD` |
| `unreadable_file` | Its file is larger than 20 MiB or is not UTF-8 text |
| `bad_range` | Its last line comes before its first line |
| `line_outside` | Its last line is after the end of the file |
| `blank_range` | All its lines are empty |
| `duplicate` | It repeats a finding of an earlier [part](#a-large-diff-in-parts): the same file, lines that overlap and the same category |

A finding of more than 50 lines is clipped to its first 50 lines. The text output counts both after the findings, only when there are any:

```text
dropped: no_file 1, line_outside 2
clipped to 50 lines: 1
```

Each dropped finding is also in the log, with its reason. A `duplicate` is logged with all its text and the part of the finding it repeats.

When no finding is left, because the reviewer reported none or the filter dropped them all, the judge is not called.

The judge has its own [limits](/docs/configuration/#limits) beside the reviewer's.

### What the judge marks

The judge asks one question of every finding, whether the defect is real, and then says what kind of defect it is. Every finding gets the same check: a finding does not say how sure the reviewer was. The judge marks facts about each finding. It never gives a priority or a score: Kerpeten works those out from the facts with [fixed rules](/docs/configuration/#scoring), so the same facts always give the same result.

| Label | The question | Values |
| --- | --- | --- |
| `verdict` | Is the defect real? | `verified`, `unverified`, `refuted` |
| `impact` | What goes wrong? | `security_vuln`, `data_loss`, `broken_core`, `broken`, `security_hardening`, `degraded`, `cosmetic` |
| `trigger` | When does it happen? | `normal`, `unusual`, `unknown` (`n/a` for `cosmetic`) |
| `fix_effort` | How big is the fix? | `easy`, `hard` (`n/a` for `cosmetic`) |
| `origin` | Did this change bring it? | `introduced`, `pre_existing`, `unknown` |

Three short sentences keep a label honest:

| Sentence | With |
| --- | --- |
| `trigger_condition` | `trigger: unusual`: the narrow condition it needs |
| `open_question` | `verdict: unverified`: the one question that would settle it |
| `origin_evidence` | `origin: pre_existing`: what shows the defect was there before |

A `verified` with `trigger: unknown` counts as `unverified`: the callers were not readable, so nothing is verified. The output then shows the verdict that counted and says why, and `--json` adds the judge's own word as `judge_verdict`:

```text
verdict unverified (the judge said verified, but the trigger is unknown), impact broken, ...
```

The priority follows from the impact and the trigger:

| Priority | Impact and trigger |
| --- | --- |
| P0 | `security_vuln` or `data_loss`; `broken_core` with a `normal` trigger |
| P1 | `broken_core` with another trigger; `broken` with a `normal` trigger |
| P2 | `broken` with another trigger; `degraded` or `security_hardening` with a `normal` trigger; a broken written project rule |
| P3 | Everything else |

## Output

One block for each finding. This is the start of the output of a run:

```text
review: 524f2b14fb27..69435fefd9f2, 2 changed files, prompt reviewer v12
findings: 4
- src/flows/partialRefund.ts:10-10 [bug] The handling fee is not rounded down to whole cents.
  verdict verified, impact broken, trigger normal, fix_effort easy, origin introduced, priority P1, score 75, action inline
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
| `verdict`, `impact`, `trigger`, `fix_effort`, `origin` | Judge | The facts the judge marks. [What the judge marks](#what-the-judge-marks) lists them |
| `trigger_condition`, `open_question`, `origin_evidence` | Judge | The sentences behind a label, when there are any |
| `priority` | Scorer | `P0` to `P3`, from the impact and the trigger |
| `rationale` | Judge | Why the judge decided so. The judge labels the finding itself, not the `fix` note; the note does not change the verdict or the score |
| `score` | Scorer | 0-100, from the judge's facts |
| `action` | Scorer | What happens to the finding: `inline` for a comment on its lines, `summary` for the summary comment, `stored` for the run record only |
| `comment_ref` | Platform | The [comment that holds the finding](#the-written-comments-in-the-output), in a run that wrote it |

About the action:

- The [`thresholds`](/docs/configuration/#thresholds) in `.kerpeten.yml` set the scores for `inline` and `summary`.
- With `--dry-run`, and without `--mr`, nothing is written. The action then tells what a review that writes would do.
- With `--mr` the action is the one of [the comment plan](#the-comment-plan). The plan also knows the diff, the limit of line comments and what is already written, and its action can be `suppressed_duplicate` too.
- A finding the judge could not judge shows its `judge_error` instead of the labels and gets `stored`. The command still exits with 0, except when it is to write and the judge could judge [no finding at all](#when-nothing-is-written).

### Usage

The usage is reported per role: a `reviewer` entry, and a `judge` entry only when the judge ran. The `reviewer` entry is the sum of all [reviewer sessions](#a-large-diff-in-parts), the `judge` entry the sum of all judge sessions. The calls that [compact a session](#when-a-session-fills-its-context-window) are counted in. When the change is empty, no model runs and the usage list is empty.

The text output ends with these lines:

```text
usage: reviewer anthropic/<model-id>: 12 calls, 184220 input tokens, 3150 output tokens, cache read 150000
usage: judge anthropic/<model-id>: 9 calls, 95410 input tokens, 2210 output tokens
tool calls: 14
judge tool calls: 22
```

- `cache read` and `cache write` are there only when the provider reports them.
- `tool calls:` counts the tool calls of the reviewer over all parts, `judge tool calls:` those of the judge over all findings. Both lines are always there, also with 0.

### JSON

`--json` prints the same fields:

| Key | When it is there |
| --- | --- |
| [`merge_request`](#the-merge-request-in-the-output) | With `--mr` |
| [`config`](#the-configuration-in-json) | Always: which `.kerpeten.yml` the review used |
| [`review_scope`](#a-later-run) | Always: `full` or `incremental` |
| `reviewed_from_sha` | With `incremental`: the last reviewed commit. When it is the head commit, nothing was new |
| [`full_fallback_reason`](#when-a-later-run-reviews-everything) | When a later run reviewed the whole pull request |
| [`parts`](#parts-in-json) | Always: one entry per part of the diff. Empty when no model ran |
| [`not_reviewed_files`](#parts-in-json) | Always. Empty when every changed file was reviewed |
| [`skipped_files`](#skipped-files) | Always. Each entry has `file`, `rule` and, for the rule `ignore`, `pattern` |
| [`skills`, `skipped_skills`, `unlisted_skill_sources`](/docs/skills/#in-the-output) | When the repository has skills or a configured skill source failed to list |
| `findings` | Always |
| [`comment_plan`](#the-comment-plan) | When the review has a comment plan |
| `usage` | Always |

One finding has these keys, in this order:

```json
{
  "file": "src/flows/partialRefund.ts",
  "start_line": 10,
  "end_line": 10,
  "category": "bug",
  "title": "The handling fee is not rounded down to whole cents.",
  "body": "For a request of 100 cents ...",
  "fix": "Round the handling fee down to whole cents before you take it from the refund.",
  "evidence": [{ "location": "src/flows/partialRefund.ts:10", "note": "The percentage is stored without rounding ..." }],
  "verdict": "verified",
  "impact": "broken",
  "trigger": "normal",
  "fix_effort": "easy",
  "origin": "introduced",
  "rationale": "A request of 100 cents passes the check ...",
  "priority": "P1",
  "score": 75,
  "action": "inline"
}
```

- `judge_verdict` comes after `verdict`, when the [verdict that counted](#what-the-judge-marks) is another.
- `trigger_condition`, `open_question` and `origin_evidence` come after `origin`, when the judge gave them.
- `comment_ref` comes last, in a run that wrote the finding.
- An `evidence` entry may have no `note`.

A finding the judge could not judge has the keys of the reviewer, then `judge_error` and `action`:

```json
{
  "file": "src/a.ts",
  "start_line": 2,
  "end_line": 4,
  "category": "bug",
  "title": "Division by zero is not handled",
  "body": "...",
  "fix": "...",
  "evidence": [],
  "judge_error": "time_budget: the judge time budget was used up before this finding",
  "action": "stored"
}
```

`judge_error` starts with its reason, such as `time_budget` or `model_error`. [Limits that end a review early](#limits-that-end-a-review-early) tells when the judge leaves one.

One entry of `usage`:

```json
{
  "role": "reviewer",
  "provider": "anthropic",
  "model": "<model-id>",
  "input_tokens": 184220,
  "output_tokens": 3150,
  "cache_read_tokens": 150000,
  "calls": 12
}
```

`cache_read_tokens` and `cache_write_tokens` are there only when the provider reports them. `role` is `reviewer` or `judge`.

### The configuration in JSON

`config` says [which `.kerpeten.yml`](/docs/configuration/#which-file-a-review-reads) the review used:

```json
"config": {
  "file": ".kerpeten.yml",
  "from": "base",
  "base_commit": "<commit>",
  "change_differs": true
}
```

- `from` is `base` for the file of the base commit, and `change` for the file of the working copy. With `change`, `reason` says why the file of the base commit could not be used.
- `change_differs` is `true` when the change holds other settings than the base commit. With `from: base` those settings are not in force.

### Limits that end a review early

A limit that ends the reviewer early and a limit that ends the judge stage are reported on stderr as separate lines, each with its reason, also with `--json`:

```text
kerpeten review: partial review (time_budget)
kerpeten review: partial judge stage (time_budget)
```

The text output has the same before the `findings:` line:

```text
review: PARTIAL (time_budget)
judge: PARTIAL (time_budget)
```

| Reason | Line | What happened |
| --- | --- | --- |
| `tool_call_budget` | `review:` | The reviewer used up [`limits.max_tool_calls`](/docs/configuration/#limits) and got one extra step with notebook tools only |
| `time_budget` | `review:`, `judge:` | The time was up: `max_duration_minutes` for the reviewer, `max_judge_duration_minutes` for the judge stage |
| `model_error` | `review:` | A model call of the reviewer failed (or was cut off at `max_output_tokens`). The session ends at once and keeps any findings already written to its notebook |

- The reviewer keeps the findings it wrote to its notebook. The judge stage is partial only when its time left a finding unjudged; that finding gets a `judge_error`.
- When the judge reaches `max_judge_tool_calls` on a finding, it gets one extra step with notebook tools only so it can write its verdict. That does not make the stage partial.
- A finding at which a model step of the judge failed (or ended without writing labels to its notebook) gets no verdict. It gets `judge_error: "<reason>: <error>"` (for example `model_error: <error>`) and `stored`, so it gets no line comment. In one judge session the findings after it are not judged either: `judge_error: "model_error: the judge stopped before this finding: <error>"`. That does not make the stage partial.
- When the reviewer gives no answer at all, there is no result: the command ends with exit code 1 and `kerpeten review: the reviewer gave no result (<reason>): <error>`, after one line for each [file that was not reviewed](#files-that-were-not-reviewed).

## A large diff in parts

Kerpeten splits a large diff into parts and reviews each part in a session of its own. At most [`max_reviewer_parallel`](/docs/configuration/#one-session-or-many) sessions run at the same time, four when the key is left out.

The size of a part follows the [context window](/docs/configuration/#the-context-window) of the reviewer model and of the judge model, the smaller of the two, since the judge gets the diff of a part too. What a session starts with, the instructions, the description of the change and the diff of one part, takes at most 45% of that window, counted at 3 characters a token. The rest is for the work: the files the model reads and its replies.

| Number | What it is | For a window of 200,000 tokens |
| --- | --- | --- |
| Input limit | The most diff a session is given: 45% of the window less the instructions and the description of the change, a tenth of the window at least, and 400,000 characters at most. A longer diff of one file [is cut](#a-file-longer-than-the-input-limit) | About 250,000 characters |
| Group budget | How full a part is made: 100,000 characters, or the input limit when that is less. It is no hard cap: a single file can be longer | 100,000 characters |

The log line `diff part size` has the numbers of a run: `start_chars` is the size of what comes before the diff, `part_chars` the group budget and `cut_chars` the input limit.

How the parts are made:

- A file is never split. All of its diff is in one part.
- Files are filled into parts in folder order, so the files of one folder stand together.
- A test file is filled in like any other file, in folder order with the code. The reviewer [reports a test that checks nothing](/docs/configuration/#test-code).
- A file whose diff alone is longer than the budget gets a part of its own. Only the input limit [cuts a diff](#a-file-longer-than-the-input-limit).
- A diff that fits one part runs one session, with no note about parts.

What each session gets:

- the title and description of the pull request, the rule files and the extra context,
- the list of every changed file, not only those of its part. The list holds at most 2,000 files or 100,000 characters. When it is cut, the session is told how many files are not listed, and stderr says so too, unless no session started: `kerpeten review: each reviewer session got 2000 of the 2400 changed files listed; a session did not see the paths of the other parts' files left out of the list`,
- the diff of its part alone, in a message of its own,
- a note that says which part of how many it is. Its tools read every file at the head commit all the time.

The sessions run side by side. Their findings are joined in part order. A finding that repeats one of an earlier part is [dropped as `duplicate`](#the-judge) before the judge sees it.

All sessions of a review begin with the same text up to the diff. A session that starts after another has ended reads that start from the [prompt cache](/docs/configuration/#the-prompt-cache).

### One session for the whole change

With [`max_reviewer_parallel: 1`](/docs/configuration/#one-session-or-many) one reviewer session reviews all parts:

- It gets the change once, and then the diff of each part in a message of its own, with the note that says which part it is. The next part comes when the reviewer ends the part before it.
- A part is filled up to the input limit, not to 100,000 characters, so there are fewer parts.
- The findings are kept in the reviewer's notebook over all parts. A finding is listed under the part that holds its file, also when the reviewer wrote it while a later part was open.
- The diff of an earlier part stays in the session while there is room for it. When the next part would not fit, the session is [compacted](#when-a-session-fills-its-context-window) first and goes on with the new part and a checkpoint of the work so far.
- A model call that fails ends the session. One new session then goes on from the part that was open: it gets the change again, the findings of that part as known findings, and the parts from that one on. This happens once in a review, and only while the reviewer's time is left. The log has the warning `reviewer session ended early, a new session goes on`.
- The stderr notice about the list of changed files is not printed: the one session gets the diff of every part.

### When a session fills its context window

A session that reads much of the repository fills the context window of its model. Kerpeten measures the session after every model step: the token counts the provider gave for the step, and the tool results the model has not seen yet, counted at 3 characters a token. Before a request that would not leave a reserve of the [window](/docs/configuration/#the-context-window) free, it compacts the session. The reserve is 15% of the window, and 16,000 tokens at least for a window of 32,000 tokens or more.

1. Kerpeten asks the model for a summary of its work, under fixed headings. The request holds the whole session unchanged, so the provider reads it from the prompt cache.
2. Everything after the diff of the open part is taken out of the session, and a checkpoint takes its place. The instructions, the description of the change and that diff stay where they are, so the next request reads them from the cache too.

The checkpoint of a reviewer session holds:

| Heading | Who writes it | What it holds |
| --- | --- | --- |
| `## Findings so far` | Kerpeten | The findings in the notebook, each with its key |
| `## Files read` | Kerpeten | The files and the lines the session read with `read_file`. Their text is gone from the session, so the model reads lines again only when it needs their text |
| `## Reviewed in this part` | The model | The files and hunks of the open part it is done with, and those it has still to look at |
| `## Ruled out` | The model | What it suspected and found to be no defect, with the place and the reason, so that it does not check it again |
| `## Open leads` | The model | What it still wants to check, the next step first |
| `## Facts for later parts` | The model | What it learned about the code that a later part may need |

After the headings come the last steps of the session as plain text, 30,000 characters at most, so the model does not lose what it was just looking at.

- In a session of one part the headings are `## Reviewed so far` and `## Facts about the code`.
- The findings are in the notebook, which is no part of the messages, so a compaction loses none of them.
- A second compaction asks for a new summary made from the checkpoint and the work since.
- A summary must hold the headings. One that holds none is asked for once more.
- [One judge session](#the-judge) drops its work after every finding, so it is compacted only when the work on a single finding fills the window. Its checkpoint has two headings, `## Checked` and `## Open`, and the labels it has written are kept.
- A request that the provider refuses as too long is answered with a compaction too, also when the count was under the reserve. The summary is then asked for with a shortened record of the session: 85% of it, then 70%, 50% and 35% while the provider still refuses. Old tool results are cut first, then left out, then the oldest steps go.
- The log has the line `session compacted` each time, with `cause` `size` or `refused` and the size of the session in `held_tokens`. The lines `reviewer ended` and `judge stage ended` count the compactions in `compactions`. The calls that write a summary are in the [usage](#usage).
- A compaction that gives no checkpoint ends the session with a model error. So does a session that does not leave the reserve free right after a compaction: what is kept does not fit the window. The parts or findings left are handled as after any [model error](#files-that-were-not-reviewed).

The text output lists the parts when there is more than one, or when a diff was cut:

```text
parts: 3
  part 1/3, 12 files: reviewed
    src/api/orders.ts
    ...
  part 2/3, 1 file, diff cut at 251400 characters: reviewed
    src/generated/schema.ts
  part 3/3, 4 files: reviewed
    src/web/cart.ts
    ...
```

The log lines that are written while a part is open carry it, such as `part=2/3`. In the judge stage they carry the number of the finding, such as `finding=4`.

### Files that were not reviewed

A part can end without reviewing its files. The run then lists them and counts as partial:

```text
review: PARTIAL (time_budget)
review: PARTIAL, not reviewed files: 2
  src/b.ts (part 2: time_budget)
  src/c.ts (part 2: time_budget)
```

| Reason | What happened |
| --- | --- |
| `failed` | The reviewer gave no result for the part, because its model failed or the session threw |
| `time_budget` | The reviewer ran out of [time](/docs/configuration/#limits-of-a-review-in-parts) in this part. Its findings are kept |
| `model_error` | A model call failed while this part was open. The findings written until then are kept |
| `not_started` | The part was never given to the reviewer: the time was up, the provider refused further requests, or [one session for the whole change](#one-session-for-the-whole-change) ended on a model error before it |
| `diff_unread` | The diff of the file was longer than the input limit, and the reviewer did not read the rest. See below |

- The findings of the other parts are kept.
- stderr has one line, also with `--json`: `kerpeten review: 2 changed files were not reviewed; the output lists them`.
- The summary comment counts the files that were not reviewed, so findings may be missing.
- The run is not whole, so the [last reviewed commit](#a-later-run) does not move, and the next run reads the same range again.
- When the reviewer gives a result for no part, the review has no result: the command ends with exit code 1. A part that ends with no findings is a result. So one such part and parts that ran out of time make a partial review, not exit code 1.
- With a session for each part, a model call that fails ends that one session and the others go on. In [one session for the whole change](#one-session-for-the-whole-change) a new session goes on once; when that one fails too, or no time is left, every part after the open one is `not_started`.
- A provider that refuses the plan stops the whole review, as before.
- A review with no result, and one the plan stopped, print nothing on stdout. stderr then lists each file that was not reviewed before the error, one line each: `kerpeten review: changed file not reviewed: src/b.ts (part 2: failed)`. Other runs that end with exit code 1, such as one where a comment [could not be written](#when-nothing-is-written), still print their output.

### A file longer than the input limit

A session is given at most the [input limit](#a-large-diff-in-parts) of one diff: about 250,000 characters for a window of 200,000 tokens, and never more than 400,000. A file whose diff alone is longer gets a part of its own, and its diff is cut there, so that the session has room left to work. Nothing more is cut silently:

- The note of the part names the lines of the file, at the head commit, that hold the rest of its changes. It asks the reviewer to read them with `read_file`, page by page, before it finishes.
- Kerpeten checks which lines the reviewer read. When it read all of them whole, the file counts as reviewed.
- When it did not, the file is listed as not reviewed with `diff_unread`, and the review is partial.
- `read_file` cuts a line longer than 2,000 characters and names it in `cut_lines`. Such a line is not read whole, so a file with one in the cut part is `diff_unread`.
- `read_file` shows the file as it is at the head commit. Lines the cut part removes are shown nowhere. So a cut part that removes lines, such as most of a deleted file or a rewritten file, is always `diff_unread`, however much of the file the session read.
- The log has one warning for the cut: `reviewer input shortened` with `diff cut at 251400 characters`. A diff that fits is never cut.

### Parts in JSON

`parts` has one entry per part, in order. A part that was never given to the reviewer has an entry too, with `status` `not_started`:

```json
{
  "part": 2,
  "files": ["src/generated/schema.ts"],
  "fit": "over_limit",
  "status": "partial",
  "reason": "diff_unread",
  "diff_cut_at": 251400,
  "findings": 0
}
```

| Key | What it is |
| --- | --- |
| `fit` | `within_budget`, `over_budget` for one file longer than the budget, or `over_limit` for one file longer than the input limit |
| `status` | `reviewed`, `partial`, `failed` or `not_started` |
| `reason` | Why a part is not `reviewed`: a limit, an error, or `diff_unread` |
| `diff_cut_at` | When the diff of the part was cut, the limit in characters |
| `findings` | How many findings the reviewer gave for the part, before the filter |

Each entry of `not_reviewed_files` has `file`, `part` and `reason`. Up to 0.6.0, `diff_cut_at` was a key of the whole output; it is now in the part whose diff was cut.

