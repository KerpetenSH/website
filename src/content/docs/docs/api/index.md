---
title: API
description: "The Kerpeten backend for teams: run records, findings your team turned down, and the settings, review rules and skills of an organization. It is not open yet."
---

The Kerpeten API is the backend for teams. It keeps the reviews of all their repositories in one place.

> **Status:** The API is being built and is not open yet. The command line tool can already talk to it, as described here.

Kerpeten works without it. The command line tool reviews on your machine or [in your pipeline](/docs/ci/).

## Connect Kerpeten

Set the address of the backend and a token of the role `harness`:

```sh
export KERPETEN_BACKEND_URL="https://kerpeten.example.com"
export KERPETEN_BACKEND_TOKEN="<your token>"
```

In CI, set both as secrets. On your own machine you can write them into `~/.config/kerpeten/backend.json` instead and run `chmod 600` on it:

```json title="~/.config/kerpeten/backend.json"
{ "url": "https://kerpeten.example.com", "token": "<your token>" }
```

Address and token always come from the same place, and never from the repository.

:::note[A backend that is set has to answer]
When Kerpeten cannot reach it, the review ends before any model is called. You do not pay for a review whose result would be lost.
:::

## What a review sends

A review that writes its comments keeps a record of the run in `~/.config/kerpeten/runs/` and sends it to the backend: the findings with their labels and scores, the models, the token usage and the time. A dry run leaves no record.

If the backend goes away during the review, the record stays in its file. Send it later:

```sh
kerpeten send-run --file ~/.config/kerpeten/runs/<run id>.json
```

## Findings your team turned down

A 👎 on a comment of Kerpeten says that the finding is not wanted. With the backend this holds for the next pull requests of the project too: the same finding is not written again, and the reviewer has to read what was turned down in a file before it writes a new finding there.

For that the backend has to know how each pull request ended. Run this on a schedule:

```sh
kerpeten collect --pending
```

It reads the merged and closed ones and sends what became of each finding: fixed, turned down, or left without an answer. Only a 👎 on a merged pull request is remembered. `kerpeten collect --mr 12` does it for one.

```yaml title=".github/workflows/collect.yml"
name: collect

on:
  schedule:
    - cron: "17 * * * *"

permissions:
  contents: read
  pull-requests: read

jobs:
  collect:
    runs-on: ubuntu-24.04
    steps:
      - uses: actions/checkout@v7
      - run: npm install -g kerpeten
      - run: kerpeten collect --pending
        env:
          GH_TOKEN: ${{ github.token }}
          KERPETEN_BACKEND_URL: ${{ secrets.KERPETEN_BACKEND_URL }}
          KERPETEN_BACKEND_TOKEN: ${{ secrets.KERPETEN_BACKEND_TOKEN }}
```

## Move a project to another platform

When a project goes from GitHub to GitLab, or the other way, an admin gives it its new identity in the backend. The findings your team turned down go with it, and its earlier runs stay in its list. Do this before the first review on the new platform.

```sh
curl -X POST "$KERPETEN_BACKEND_URL/v1/projects/<project id>/move" \
  -H "Authorization: Bearer <admin token>" \
  -H 'Content-Type: application/json' \
  -d '{"platform_kind":"gitlab","platform_host":"gitlab.com","external_project_id":"4242"}'
```

A review can then be written again to the merge request of the same commits:

```sh
kerpeten replay --run <run id> --mr 12
```

- No model is called. The comments are the ones of the first time, and the summary says that it is a replay.
- The merge request has to contain the commit the run reviewed, and it has to be checked out.
- A finding that already has a comment there is not written twice. One in a file that changed since goes to the summary.
- `--dry-run` shows the comments and writes nothing.

## Settings, rules and skills of an organization

An organization can set these once for all its projects. A review of a pull request asks for them before it starts; a review of a local branch does not.

| What | With the repository's own |
| --- | --- |
| Configuration | The repository's [`.kerpeten.yml`](/docs/configuration/) stands over it, except for the settings the organization locked. The log names the ones it left out. |
| Review rules | They come before the `REVIEW.md` of the repository. |
| Skills | Both are listed, as `org:<name>` and `repo:<name>`. When both have the same name, the organization's holds. See [Skills](/docs/skills/). |

A repository without a `.kerpeten.yml` can be reviewed with the organization's configuration alone. With the mode `backend_only`, the configuration and the rules of the repository do not count.
