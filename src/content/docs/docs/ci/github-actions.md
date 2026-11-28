---
title: GitHub Actions
description: "A workflow that runs a Kerpeten review on every pull request and shows the findings on the page of the run."
---

This workflow reviews every pull request. It prints the findings in the log and on the summary page of the run. Save it as `.github/workflows/review.yml`:

```yaml
name: review

on:
  pull_request:

permissions:
  contents: read
  pull-requests: read

jobs:
  kerpeten:
    if: github.event.pull_request.head.repo.full_name == github.repository
    runs-on: ubuntu-24.04
    steps:
      - uses: actions/checkout@v7
        with:
          ref: ${{ github.event.pull_request.head.sha }}
          fetch-depth: 0
      - run: sudo apt-get update && sudo apt-get install -y ripgrep
      - run: npm install -g kerpeten
      - name: Review
        env:
          ANTHROPIC_API_KEY: ${{ secrets.ANTHROPIC_API_KEY }}
          GH_TOKEN: ${{ github.token }}
        run: |
          kerpeten review --dry-run --mr ${{ github.event.pull_request.number }} > review.txt
          cat review.txt
          { echo '```text'; cat review.txt; echo '```'; } >> "$GITHUB_STEP_SUMMARY"
```

## Before the first run

1. Run `kerpeten init` in the repository on your machine and commit the `.kerpeten.yml` it writes. [Getting started](/docs/) shows how.
2. Add the key of your provider as a repository secret: **Settings → Secrets and variables → Actions → New repository secret**. The example uses `ANTHROPIC_API_KEY`; for another provider change the name in the workflow too.

## What each part is for

| Part | Why |
| --- | --- |
| `permissions` | The job only reads: the code, and the pull request with its comments. |
| `if: ...head.repo.full_name == github.repository` | Skips pull requests from forks. GitHub gives them no secrets, so the review could not run. |
| `ref: ...pull_request.head.sha` | Checks out the last commit of the pull request. Without it GitHub checks out a merge commit, and `--mr` stops because `HEAD` is another commit. |
| `fetch-depth: 0` | Fetches the whole history. The review needs the base commit, which a shallow clone does not have. |
| `ripgrep` | The models search the code with it. |
| `GH_TOKEN` | Kerpeten reads the pull request with `gh`, which is on the runner already and takes its sign-in from this variable. |
| `> review.txt` | The findings go to standard output. An error goes to standard error, so it shows in the log and the step fails. |

## Without the GitHub CLI

`--base` needs only git. Replace the review step with this one:

```yaml
      - name: Review
        env:
          ANTHROPIC_API_KEY: ${{ secrets.ANTHROPIC_API_KEY }}
        run: kerpeten review --dry-run --base ${{ github.event.pull_request.base.sha }}
```

- The reviewer gets the commit messages instead of the title and the description.
- There is no comment plan.
- `pull-requests: read` and `GH_TOKEN` are not needed.

## Keep the result as a file

`--json` prints the whole result as JSON. These steps upload it as an artifact of the run:

```yaml
      - name: Review
        env:
          ANTHROPIC_API_KEY: ${{ secrets.ANTHROPIC_API_KEY }}
          GH_TOKEN: ${{ github.token }}
        run: kerpeten review --dry-run --mr ${{ github.event.pull_request.number }} --json > review.json
      - uses: actions/upload-artifact@v7
        with:
          name: kerpeten-review
          path: review.json
```

## Fail the job on a strong finding

A review with findings ends with exit code 0. To make the job fail when a finding scores high enough for a comment on its line, add a step after the review that wrote `review.json`:

```yaml
      - name: No finding may be strong enough for a line comment
        run: jq -e '[.findings[] | select(.action == "inline")] | length == 0' review.json
```

## Another provider or endpoint

- The key variable follows the provider in `.kerpeten.yml`: `OPENAI_API_KEY` for `openai`, `OPENROUTER_API_KEY` for `openrouter`.
- A model with its own `base_url` also needs `KERPETEN_TRUSTED_ENDPOINTS` in `env`. [Configuration](/docs/configuration/#another-endpoint) says what to put there.
