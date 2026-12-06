---
title: ChatGPT plan
description: "How to review with your ChatGPT plan in place of an API key: the sign-in, the commands and what stops a review."
---

A model with `provider: chatgpt` uses your ChatGPT plan in place of an API key. Sign in once:

```sh
kerpeten auth login
```

Then name the models in `.kerpeten.yml`:

```yaml
models:
  reviewer:
    provider: chatgpt
    model: <model-id>
  judge:
    provider: chatgpt
    model: <model-id>
```

A `chatgpt` model takes a `model`, an optional `effort` (`low`, `medium`, `high`, `xhigh` or `max`) and an optional [`context_window`](/docs/configuration/#the-context-window). It takes no `api_key_env`, `base_url` or `max_output_tokens`.

## Commands

| Command | What it does |
| --- | --- |
| `kerpeten auth login` | Prints a sign-in address for your browser, waits for the browser to come back to `127.0.0.1` and saves the sign-in |
| `kerpeten auth status [--models]` | Shows the sign-in; `--models` lists the model ids of your plan |
| `kerpeten auth logout` | Revokes the sign-in at OpenAI and removes the tokens from this machine. When OpenAI does not confirm the revoke, it keeps the tokens and fails, so that you can run it again |

### auth status

`kerpeten auth status --models` prints the file of the sign-in, the sign-in, and one line for each model of your plan:

```text
file: /home/you/.config/kerpeten/auth.json
ChatGPT: signed in as you@example.com
plan usage: allowed
access token: valid until 2026-11-29T18:00:00.000Z
scopes: <scopes>
model: <model-id> (<model name>)
```

Without `--models` it prints the same without the `model:` lines and asks OpenAI nothing.

| Exit code | When |
| --- | --- |
| `0` | It printed the sign-in, and with `--models` the models. Without `--models` also when there is no sign-in |
| `1` | With `--models` and no sign-in: it prints ``ChatGPT: not signed in; run `kerpeten auth login` ``. Also when the sign-in file or the models cannot be read; stderr says why |
| `2` | The config directory cannot be used, such as one inside a git repository, or `--models` with `login` or `logout` |

## Where the sign-in is saved

In `$XDG_CONFIG_HOME/kerpeten/auth.json`, or `~/.config/kerpeten/auth.json` when `XDG_CONFIG_HOME` is not set.

- The directory and the file are readable by you only. The review refuses a file that others can read.
- Kerpeten refuses a config directory inside a git repository, because a repository's `.env` can set `XDG_CONFIG_HOME`.
- The access token is refreshed when it is close to expiry.
- Kerpeten signs in under its own name, Kerpeten.

## What stops a review

The review stops with an error, prints no findings and writes no comment when:

- there is no sign-in,
- the sign-in cannot be refreshed. Run `kerpeten auth login`,
- ChatGPT plan usage refuses a request, also in the middle of an answer. A usage limit points to [ChatGPT settings → Usage](https://chatgpt.com/settings/usage).

There is no fallback to another provider.

## How the requests are sent

- They go to the OpenAI Responses API with the token of your ChatGPT sign-in, so they count against your ChatGPT plan.
- Every request is streamed and sent with `store: false`.
- Plan usage does not accept an output token limit, so `max_output_tokens` does not apply to these models.
- Each session sends its own cache key and session headers on every request, so its requests can read the prompt cache it wrote. The answer's form goes with every step, and a fitting answer in the last step needs no final request; see [The prompt cache](/docs/configuration/#the-prompt-cache).
