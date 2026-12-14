---
title: Skills
description: "How Kerpeten uses the skills of your repository in a review: where they live, what a skill can and cannot do, convention findings that cite a skill line, and what the output says."
---

A skill is a folder with a `SKILL.md` in the [Agent Skills](https://agentskills.io/specification) format describing conventions for a specific part of your codebase. When a change touches code matching a skill's description, the reviewer reads it and flags violations as `convention` findings citing exact lines.

```text
.kerpeten/skills/
  billing-code/
    SKILL.md
  http-clients/
    SKILL.md
```

```md title=".kerpeten/skills/billing-code/SKILL.md"
---
name: billing-code
description: Rules for code under src/billing - how errors are thrown, how amounts are held and how billing code logs.
---
# Billing code

Use this skill when you write or change code under `src/billing`.

## Errors

- Throw `BillingError` from `src/billing/errors.ts`, with a code from `ErrorCodes`.
- Never throw a plain `Error` from billing code. The API layer maps the code of a `BillingError` to a response, and a plain `Error` becomes a 500.
```

Violating that rule produces a finding citing the exact skill line:

```text
skills: repo:billing-code (read), repo:http-clients (not read)
findings: 1
- src/billing/refund.ts:6-6 [convention] Refund validation throws plain errors instead of coded billing errors.
  verdict verified, impact broken, trigger normal, fix_effort easy, origin introduced, priority P1, score 75, action inline
  ...
  evidence repo:billing-code/SKILL.md:11: Billing code must throw BillingError with an ErrorCodes value.
```

## Where skills live & how reviews use them

- **Default folder:** `.kerpeten/skills/<name>/SKILL.md` (add folders such as `.claude/skills` via [`skills.paths`](/docs/configuration/#skills)).
- **How discovery works:** Kerpeten lists `<id>: <description>` (`repo:<name>`) to the reviewer and judge (up to 50 skills / 10,000 chars).
- **Skills of an MCP server:** a server named under [`mcp`](/docs/mcp/) that serves skills adds them to the list as `<server>:<path>`.
- **On-demand reading:** The reviewer calls `read_skill` (which counts toward `max_tool_calls` and requires `skills:read`) only when a skill's description matches the changed files. The judge verifies cited lines with `read_skill`.

:::note[Read from the base branch]
Like `.kerpeten.yml` and `REVIEW.md`, skills and `skills.paths` are read from `--base` (or the PR/MR base commit). A PR cannot weaken or inject skills into its own review.
:::

## Writing good descriptions

The models initially see **only** `repo:<name>` and `description`:

- Name the target folder, framework, or domain (`src/billing`, "outgoing HTTP requests").
- Include concrete code identifiers (`BillingError`, `refund`).
- Keep scope narrow (one part of the project per skill) and concise (1–2 sentences).

## Security boundaries

- **Data only:** No scripts in a skill folder are ever executed.
- **No instruction overrides:** Skills cannot alter tools, output schemas, or scoring (scores come from [what the judge marks](/docs/output/#what-the-judge-marks)).

## Skills vs. rule files (`REVIEW.md` / `AGENTS.md`)

| | Rule files & `REVIEW.md` | Skills |
| --- | --- | --- |
| Scope | One text for the whole repository | One folder per subsystem |
| Loaded | Sent to reviewer and judge on every run | Read on demand when the diff touches that area |

<details>
<summary>Skipped skills, output fields, and JSON schema</summary>

Skills are skipped (logging `WARN "skill not listed"`) if `SKILL.md` lacks YAML `name`/`description`, `name` doesn't match the folder name, files are non-UTF-8/non-regular, or a skill exceeds `512` files / `16 MiB`. Tampering between listing and read closes the skill for the run (`closed: <reason>`). Missing configured folders are ignored silently.

Text output prints `skills: ...` (showing `read`, `not read`, `closed: <reason>`, or `none`) plus `skipped skills:` / `skill sources not listed:` if any failed.

`--json` adds `skills` (`id`, `origin`, `digest`, `read`, `closed`), `skipped_skills`, and `unlisted_skill_sources` when skills or failing sources exist.

</details>
