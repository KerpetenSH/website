---
title: Kerpeten in a pipeline
description: "What a pipeline job needs to run a Kerpeten review, and what the job prints and returns."
---

A pipeline can run `kerpeten review` for every pull request or merge request. The job prints the findings in its log and can keep them as a file.

Examples:

- [GitHub Actions](/docs/ci/github-actions/)
- [GitLab CI](/docs/ci/gitlab-ci/)

Other systems work the same way. The table below lists what a job needs.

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

A ChatGPT plan does not work in a pipeline: its sign-in needs a browser on the same machine. Use a model with an API key.

Without a version after the name, npm installs the newest Kerpeten on every run. To install the same version on every run, name it: `npm install -g kerpeten@0.2.0`.

## Two ways to name the change

**With `--base`.** Kerpeten reviews the change between a base commit and the checked out commit. The job needs only git. Give the base commit: without `--base` Kerpeten asks for the default branch of `origin`, which a pipeline checkout often does not set.

```sh
kerpeten review --dry-run --base <base commit>
```

**With `--mr`.** Kerpeten reads the pull request or merge request itself, with `gh` on GitHub and `glab` on GitLab. The reviewer then gets its title and description, and the output has the [comment plan](/docs/reviewing/#the-comment-plan). The job needs the tool of the platform and a token that can read the pull request or merge request.

```sh
kerpeten review --dry-run --mr <number>
```

[Reviewing](/docs/reviewing/#reviewing-a-pull-request-or-merge-request) lists what `--mr` reads and the errors it can end with.

## Output and exit codes

The findings go to standard output, as text or with `--json` as JSON. Messages about the run go to standard error, so standard output can be written to a file as it is.

The exit code tells whether the review ran. Findings do not change it:

| Exit code | Meaning |
| --- | --- |
| `0` | The review ran. It may have findings or none. |
| `1` | The review could not finish: a model or the platform failed. |
| `2` | Something you can put right: a missing key, a wrong flag, no `.kerpeten.yml`, a checkout at another commit. |

A job with findings passes. To make a job fail when a finding scores high enough for a comment on its line, check the JSON:

```sh
kerpeten review --dry-run --base <base commit> --json > review.json
jq -e '[.findings[] | select(.action == "inline")] | length == 0' review.json
```

`jq -e` ends with 1 when the answer is `false`, so the job fails when at least one finding has the action `inline`. The [thresholds](/docs/configuration/#thresholds) in `.kerpeten.yml` set the score a finding needs for that.

## Cost and time

In each run the reviewer model goes through the change once, and the judge model is called once for every finding. The [limits](/docs/configuration/#limits) in `.kerpeten.yml` set how long each may run and how many tool calls it may make. A run that reviews an empty change calls no model.

## Secrets and pull requests from forks

The key is a secret. Most systems do not give secrets to a pipeline that runs for a pull request from a fork. Without the key Kerpeten stops with exit code 2 and says which variable is missing. The examples skip the job for forks.

The title, the description and the diff of a change are data for the models. The models get tools that read and search the repository. They cannot change a file, run a command or read the variables of the job.
