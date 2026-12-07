---
title: GitHub Actions
description: "A workflow that runs a Kerpeten review on every pull request, writes the findings to it as comments and shows them on the page of the run."
---

Save as `.github/workflows/review.yml` to review every pull request, post comments, and print findings to the job summary:

```yaml
name: review

on:
  pull_request:

permissions:
  contents: read
  pull-requests: write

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
        continue-on-error: true
        env:
          OPENROUTER_API_KEY: ${{ secrets.OPENROUTER_API_KEY }}
          GH_TOKEN: ${{ github.token }}
        run: |
          code=0
          kerpeten review > review.txt || code=$?
          cat review.txt
          { echo '```text'; cat review.txt; echo '```'; } >> "$GITHUB_STEP_SUMMARY"
          exit "$code"
```

## Setup

1. Run `kerpeten init` locally and commit `.kerpeten.yml` ([Getting started](/docs/)).
2. Add your provider key (`OPENROUTER_API_KEY`, `ANTHROPIC_API_KEY`, or `OPENAI_API_KEY`) under **Settings → Secrets and variables → Actions**.

## How the workflow works

- **`ref: ...head.sha` + `fetch-depth: 0`:** Checks out the exact PR head commit with full git history (required for the base commit and [incremental reviews](/docs/comments/#incremental-reviews-a-later-run)).
- **`kerpeten review`:** Reads the PR number from `GITHUB_EVENT_PATH` and posts as `github-actions[bot]` via `GH_TOKEN`.
- **`continue-on-error: true`:** Surfaces failures as warnings without blocking merges (remove it to block on errors).
- **`code=0` wrapper:** Ensures findings print to the job summary even if comment posting exits `1`.
- **Dry-run only:** Change `pull-requests: write` to `read` and pass `kerpeten review --dry-run`.

## Common variations

### Cancel older runs on new pushes

Prevent stale runs from failing with [`moved to commit ...`](/docs/comments/#exit-codes) or racing on comments:

```yaml
concurrency:
  group: kerpeten-${{ github.event.pull_request.number }}
  cancel-in-progress: true
```

### Without `gh` (`--base` dry run)

```yaml
      - name: Review
        env:
          OPENROUTER_API_KEY: ${{ secrets.OPENROUTER_API_KEY }}
        run: kerpeten review --dry-run --base ${{ github.event.pull_request.base.sha }}
```

### Upload JSON & fail on inline findings

```yaml
      - name: Review
        env:
          OPENROUTER_API_KEY: ${{ secrets.OPENROUTER_API_KEY }}
          GH_TOKEN: ${{ github.token }}
        run: kerpeten review --json > review.json
      - uses: actions/upload-artifact@v7
        if: ${{ !cancelled() }}
        with:
          name: kerpeten-review
          path: review.json
      - name: Fail on strong findings
        run: jq -e '[.findings[] | select(.action == "inline" or .action == "suppressed_duplicate")] | length == 0' review.json
```

<details>
<summary>Posting from a custom bot account &amp; other endpoints</summary>

- **Custom bot `GH_TOKEN`:** Create a fine-grained PAT on the bot account with **Pull requests: Read & write** and **Contents: Read-only**, and pass it as `GH_TOKEN: ${{ secrets.KERPETEN_BOT_TOKEN }}`. Org settings may require token approval, bounded expiry, and matching resource owner.
- **Custom `base_url`:** Also set `KERPETEN_TRUSTED_ENDPOINTS` in `env` ([Configuration](/docs/configuration/#another-endpoint)).

</details>
