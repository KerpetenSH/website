---
title: GitLab CI
description: "A job that runs a Kerpeten review on every merge request, keeps the findings with the pipeline and can write them to the merge request as comments."
---

Add this job to `.gitlab-ci.yml` to review merge requests with git only (`--dry-run` + `--base`) and save `review.txt` as an artifact:

```yaml
kerpeten:
  image: node:24-bookworm
  rules:
    - if: $CI_PIPELINE_SOURCE == "merge_request_event" && $CI_MERGE_REQUEST_SOURCE_PROJECT_ID == $CI_PROJECT_ID
  variables:
    GIT_DEPTH: 0
  before_script:
    - apt-get update && apt-get install -y ripgrep
    - npm install -g kerpeten
  script:
    - kerpeten review --dry-run --base "$CI_MERGE_REQUEST_DIFF_BASE_SHA" > review.txt
    - cat review.txt
  artifacts:
    when: always
    paths:
      - review.txt
```

## Setup

1. Run `kerpeten init` locally and commit `.kerpeten.yml` ([Getting started](/docs/)).
2. Add your provider key (`OPENROUTER_API_KEY`, `ANTHROPIC_API_KEY`, or `OPENAI_API_KEY`) in **Settings → CI/CD → Variables** with **Masked** enabled and **Protect variable** disabled (MR branches are unprotected).

- **`node:24-bookworm`:** Debian glibc image (Alpine/musl is not supported).
- **`GIT_DEPTH: 0`:** Ensures the base commit and prior reviewed commits are in the clone.
- **Merged results pipelines:** Use `--base "$CI_MERGE_REQUEST_TARGET_BRANCH_SHA"` so `HEAD` isn't flagged as a synthetic merge commit.

## Writing comments to the merge request

Install `glab` and set a masked, unprotected `GITLAB_TOKEN` project access token with the **`api`** scope (`CI_JOB_TOKEN` is insufficient; `read_api` works with `--dry-run`):

```yaml
kerpeten:
  image: node:24-bookworm
  rules:
    - if: $CI_PIPELINE_SOURCE == "merge_request_event" && $CI_MERGE_REQUEST_SOURCE_PROJECT_ID == $CI_PROJECT_ID
  allow_failure: true
  variables:
    GIT_DEPTH: 0
    GLAB_VERSION: "1.132.0"
  before_script:
    - apt-get update && apt-get install -y ripgrep
    - curl -fsSL -o glab.deb "https://gitlab.com/gitlab-org/cli/-/releases/v${GLAB_VERSION}/downloads/glab_${GLAB_VERSION}_linux_amd64.deb"
    - dpkg -i glab.deb && rm glab.deb
    - npm install -g kerpeten
  script:
    - kerpeten review > review.txt
    - cat review.txt
  artifacts:
    when: always
    paths:
      - review.txt
```

- For self-hosted GitLab, add `- glab auth login --hostname "$CI_SERVER_HOST" --token "$GITLAB_TOKEN"` before `kerpeten review`.
- Later pushes automatically run [incremental reviews](/docs/comments/#incremental-reviews-a-later-run).

## Fail on strong findings & custom endpoints

- **Fail job:** Install `jq` in `before_script`, pass `--json > review.json`, and run `jq -e '[.findings[] | select(.action == "inline")] | length == 0' review.json`.
- **Custom `base_url`:** Set `KERPETEN_TRUSTED_ENDPOINTS` ([Configuration](/docs/configuration/#another-endpoint)).
