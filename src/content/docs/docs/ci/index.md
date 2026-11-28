---
title: Kerpeten in a pipeline
description: "What a pipeline job needs to run a Kerpeten review, and what the job prints and returns."
---

A pipeline can run `kerpeten review` for every pull request or merge request. The job prints the findings in its log and can keep them as a file.

Start from a ready example:

- [GitHub Actions](/docs/ci/github-actions/)
- [GitLab CI](/docs/ci/gitlab-ci/)

Other systems work the same way. This page lists what a job needs.

> **Status:** Kerpeten does not write comments on a pull request or merge request yet. In a pipeline the findings are in the job log, in a file the job keeps, or on the summary page of the run.

## What the job needs

| Need | How |
| --- | --- |
| Kerpeten | `npm install -g kerpeten`. Linux on x64 or arm64 with glibc, such as Debian or Ubuntu. There is no build for Alpine. |
| ripgrep | `rg` on `PATH`, for example `apt-get install -y ripgrep`. The models search your code with it. |
| The configuration | A `.kerpeten.yml` in the repository. Run `kerpeten init` once on your machine and commit the file. |
| A key | The API key of your provider, as a secret variable of the pipeline: `ANTHROPIC_API_KEY`, `OPENAI_API_KEY` or `OPENROUTER_API_KEY`. |
| The history | The last commit of the change and its base commit. A shallow clone does not have the base, so fetch the whole history. |
| A clean checkout | The working copy at the last commit of the change, with no changed tracked files. |

- A ChatGPT plan does not work in a pipeline: its sign-in needs a browser on the same machine. Use a model with an API key.
- Without a version after the name, npm installs the newest Kerpeten on every run. To install the same version on every run, name it: `npm install -g kerpeten@0.2.1`.

## Two ways to name the change

| | `--base` | `--mr` |
| --- | --- | --- |
| What is reviewed | The change between a base commit and the checked out commit | The pull request or merge request, which Kerpeten reads itself |
| The job needs | Only git | `gh` on GitHub or `glab` on GitLab, and a token that can read the pull request or merge request |
| The reviewer gets | The commit messages | The title and the description |
| [Comment plan](/docs/reviewing/#the-comment-plan) in the output | No | Yes |

With `--base`, give the base commit. Without it Kerpeten asks for the default branch of `origin`, which a pipeline checkout often does not set.

```sh
kerpeten review --dry-run --base <base commit>
```

With `--mr`, give the number:

```sh
kerpeten review --dry-run --mr <number>
```

[Reviewing](/docs/reviewing/#reviewing-a-pull-request-or-merge-request) lists what `--mr` reads and the errors it can end with.

## Output and exit codes

- The findings go to standard output, as text, or as JSON with `--json`.
- Messages about the run go to standard error. So standard output can be written to a file as it is.

The exit code tells whether the review ran. Findings do not change it:

| Exit code | Meaning |
| --- | --- |
| `0` | The review ran. It may have findings or none. |
| `1` | The review could not finish: a model or the platform failed. |
| `2` | Something you can put right: a missing key, a wrong flag, no `.kerpeten.yml`, a checkout at another commit. |

## Fail the job on a strong finding

A job with findings passes. To make it fail when a finding scores high enough for a comment on its line, check the JSON:

```sh
kerpeten review --dry-run --base <base commit> --json > review.json
jq -e '[.findings[] | select(.action == "inline")] | length == 0' review.json
```

`jq -e` ends with 1 when the answer is `false`. So the job fails when at least one finding has the action `inline`. The [thresholds](/docs/configuration/#thresholds) in `.kerpeten.yml` set the score a finding needs for that.

## Cost and time

- In each run the reviewer model goes through the change once, and the judge model is called once for every finding.
- The [limits](/docs/configuration/#limits) in `.kerpeten.yml` set how long each may run and how many tool calls it may make.
- A run that reviews an empty change calls no model.

## Secrets and pull requests from forks

The key is a secret. Most systems do not give secrets to a pipeline that runs for a pull request from a fork. Without the key Kerpeten stops with exit code 2 and says which variable is missing:

```text
kerpeten review: the reviewer API key is missing; set ANTHROPIC_API_KEY
```

The examples skip the job for forks.

## What the models can reach

- The title, the description and the diff of a change are data for the models.
- The models get tools that read and search the repository.
- They cannot change a file, run a command or read the variables of the job.
