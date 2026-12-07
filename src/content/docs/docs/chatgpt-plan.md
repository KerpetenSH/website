---
title: ChatGPT plan
description: "How to review with your ChatGPT plan in place of an API key: the sign-in, the commands and what stops a review."
---

Use your ChatGPT subscription in place of an API key by signing in once and setting `provider: chatgpt`:

```sh
kerpeten auth login
```

```yaml
models:
  reviewer:
    provider: chatgpt
    model: <model-id>
  judge:
    provider: chatgpt
    model: <model-id>
```

Supports `model` and optional `effort` (`low`, `medium`, `high`, `xhigh`, `max`). Does not accept `api_key_env`, `base_url`, or `max_output_tokens`.

## Commands

| Command | Behavior |
| --- | --- |
| `kerpeten auth login` | Opens browser OAuth flow via `127.0.0.1` callback and saves tokens. |
| `kerpeten auth status [--models]` | Prints sign-in details (`--models` fetches model IDs in your plan). |
| `kerpeten auth logout` | Revokes sign-in at OpenAI and deletes local tokens (fails safely if revoke isn't confirmed). |

Tokens live in `$XDG_CONFIG_HOME/kerpeten/auth.json` (or `~/.config/kerpeten/auth.json`) with user-only permissions; config directories inside a git repository are rejected.

## What stops a review

A review aborts without printing findings or posting comments (with no fallback provider) if:
- There is no sign-in or refresh fails (re-run `kerpeten auth login`).
- Your ChatGPT plan usage limit rejects a request (even mid-review; check [ChatGPT settings → Usage](https://chatgpt.com/settings/usage)).

## Request behavior

- Calls stream to the OpenAI Responses API with `store: false` and no `max_output_tokens`.
- Sends per-session prompt cache keys and session headers, keeping prefixes cacheable ([Prompt cache](/docs/configuration/#the-prompt-cache)).
