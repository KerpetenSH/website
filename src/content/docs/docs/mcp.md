---
title: MCP servers
description: "How Kerpeten uses your MCP servers in a review: the mcp key in .kerpeten.yml, the trust entry, skills a server serves, tools the models may call, and what the output says."
---

Name your [MCP](https://modelcontextprotocol.io) servers in `.kerpeten.yml` and a review can use two things from them: the **skills** a server serves, and the **tools** you allow.

```yaml title=".kerpeten.yml"
mcp:
  - name: acme
    url: https://mcp.acme.internal/mcp
    token_env: ACME_MCP_TOKEN
    tools: [search_docs, get_api_contract]
  - name: docs
    url: https://docs.acme.internal/mcp
```

```sh
export ACME_MCP_TOKEN="<token>"
export KERPETEN_TRUSTED_ENDPOINTS="ACME_MCP_TOKEN=https://mcp.acme.internal/mcp MCP=https://docs.acme.internal/mcp"
```

| Key | Purpose |
| --- | --- |
| `name` | Lowercase letters, digits and hyphens, starting with a letter (max 32 chars). Not `repo`. Becomes the prefix of the server's skills. |
| `url` | The server's HTTP endpoint. `https`, or plain `http` for a loopback address only. No user info, query, fragment, comma or whitespace. |
| `token_env` | Optional. The environment variable holding the server's token, sent as `Authorization: Bearer <token>`. Must end in `_TOKEN`; reserved names such as `GITHUB_TOKEN` are refused. |
| `tools` | Optional. Up to 16 tool names the reviewer and judge may call. Without it the server offers no tool. |

Up to five servers. Only HTTP servers are supported: the configuration never starts a program.

## Trusting a server

Kerpeten connects only to a server named in `KERPETEN_TRUSTED_ENDPOINTS`, the same list that guards [model endpoints](/docs/configuration/#another-endpoint):

- with a token: `<token_env>=<url>`
- without a token: `MCP=<url>`

A server without its entry, or a `token_env` whose variable is empty, stops the review with exit code `2` before any request is sent. The message names the entry to add. Set the variable in the CI job, not in the repository: it is what keeps a pull request from pointing your token at a server of its choosing.

## Skills of a server

A server that implements the MCP Skills extension gives its skills to the review beside the [repository's skills](/docs/skills/). They are listed as `<name>:<path>`, for example `acme:billing/refunds`, and read on demand with `read_skill`.

- Each file is checked against the size and digest the server listed; a file that differs does not reach the model.
- A server without the extension simply has no skills. A server that connected but could not list its skills shows as `acme (skills not listed: <reason>)`.
- Skills with dynamic resources are left out, because their files cannot be checked.

## Tools of a server

Each tool you list under `tools` is given to the reviewer and the judge as a tool of its own, named `<server>_<tool>` (for example `acme_search_docs`), with the description and input schema the server gives. The list is built once, when the review starts. Each call counts toward `max_tool_calls`.

:::caution[A listed tool can write]
Kerpeten cannot see what a tool does. A tool you list does whatever the server lets it do, including changing things on the server's side. List only tools you are fine with a model calling.
:::

Tools are **off** in two cases:

- The configuration of the review comes from the change itself (the base branch has no valid `.kerpeten.yml`). Then the author of the change chose the list.
- The review runs with `--read`.

A named tool the server does not list, one whose input schema is larger than 4096 characters, or one whose name is already taken by a Kerpeten tool is left out with a reason. What a tool returns is treated as data, cut at 50,000 characters.

## When a server is down

A server that does not answer within 30 seconds or fails to connect is left out, and the review goes on without it. The output says which servers were used:

```text
mcp servers: acme (3 skills), docs (left out)
mcp servers left out: 1
  docs (the server did not answer within 30000 ms)
mcp tools: acme/search_docs (2 calls), acme/get_api_contract (0 calls)
```

`--json` adds `mcp_servers`, one entry per configured server: `name`, `connected`, `skills`, a `reason` when it was left out, and for a server with `tools` the lists `tools` (`name`, `calls`) and `tools_left_out` (`name`, `reason`).

The token is never written to the log, the output or a model's context: Kerpeten replaces it wherever a server echoes it.
