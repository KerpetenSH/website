---
title: harness-kit
description: "A TypeScript IoC framework for Bun to build permission-gated, budgeted LLM harnesses, workflows and CLIs."
---

`@kerpetensh/harness-kit` is the TypeScript framework behind [Kerpeten](https://github.com/KerpetenSH/kerpeten), built on [`@asenajs/ioc`](https://github.com/AsenaJs/ioc) and [Zod](https://zod.dev) for [Bun](https://bun.sh).

You declare capabilities, tools, harnesses, and workflows as typed classes, and the container validates wiring and permissions before any model runs:

```ts title="SummaryHarness.ts"
import { Harness, HarnessBase } from "@kerpetensh/harness-kit";
import { ReadLinesTool } from "./ReadLinesTool";
import { summaryOutput } from "./schemas";
import type { Summary } from "./types";

@Harness({
  tools: [ReadLinesTool],
  output: summaryOutput,
  finalizeRequest: "Give the summary now.",
})
export class SummaryHarness extends HarnessBase<string, Summary> {
  protected instructions(): string {
    return "Read the file with read_lines, then summarize it in one sentence.";
  }

  protected context(path: string): string {
    return `The file is ${path}.`;
  }
}
```

## Why harness-kit

- **Explicit permission boundaries:** Tools request `@Capability` classes via `@Use`; a `Run` only provides them if its `PermissionGrant` allows them. Startup throws `WiringError` on missing or unused permissions.
- **Compile-time typed workflows:** Build linear `steps` chains or branching flows with `flow`, `fragment`, `WorkflowBase` / `FlowWorkflowBase`, and `FlowTree` so every step sees required fields, narrows optionals across branches, and avoids key collisions.
- **Budgeted tool loops:** Every harness enforces `maxToolCalls`, `stepDeadline`, and `finalizeDeadline`, emits structured logs, tracks token/cache usage, and returns a complete, partial, or failed result.
- **Incremental & long sessions:** Collect findings via `Notebook`, run sequential assignments in one prompt-cached session with auto-compaction, or fan out jobs with `HarnessPool`.
- **Zero-mock testing:** Swap capabilities via `override(Target, fake)` or `new Run(grant, { test: true })`, capture CLI `Io`, and run harnesses with a minimal `LlmAdapter` or `MockLanguageModelV4`.

## Architecture at a glance

```text
CLI (createCli)
  └─▶ HarnessApplication ── creates & starts @Workflow / IoC container
        └─▶ Workflow (@Workflow) ── opens/joins Run (grant + values + run components)
              └─▶ Step (@Service() or .step(name, fn))
                    ├─▶ Harness (@Harness)
                    │     ├─ DataFence ── nonce-fenced blocks
                    │     ├─ Notebook / Assignments / Compaction
                    │     └─ LlmAdapter (@kerpetensh/harness-kit/ai-sdk or custom)
                    │           └─▶ Tool (@Tool) ──@Use (permission-gated)──▶ Capability (@Capability)
                    └─▶ HarnessPool ── bounded parallel runs with shared deadline
```

## Building blocks & guide map

Start with the [Quickstart](/docs/harness-kit/first-program/), or jump straight to a layer:

| Block | Decorators / Classes | Role | Guide |
| --- | --- | --- | --- |
| Application | `HarnessApplication` | Discovers `entries`, registers components, and runs startup wiring checks | [Components](/docs/harness-kit/components/) |
| Capability | `@Capability` | Reaches outside (files, HTTP, git); optional `permission` & `"run"` scope | [Components](/docs/harness-kit/components/) |
| Subprocess | `ProcessCapability` | Runs external commands without a shell, with timeouts & stdin piping | [Subprocesses](/docs/harness-kit/processes/) |
| Service | `@Service` | Stateless singleton or `Scope.PROTOTYPE` per-run state (`@asenajs/ioc`) | [Components](/docs/harness-kit/components/) |
| Tool | `@Tool`, `ToolError`, `Toolbox` | Model-callable action validated with Zod | [Harnesses](/docs/harness-kit/harnesses/) |
| Harness | `@Harness`, `HarnessBase` | Budgeted model + tool loop returning structured output or notes | [Harnesses](/docs/harness-kit/harnesses/) |
| Data fencing | `DataFence` | Nonce-fenced data blocks for prompt safety | [Harnesses](/docs/harness-kit/harnesses/) |
| Sessions | `Notebook`, `SessionCompactor` | Incremental notes, prompt-cached assignments, and compaction | [Sessions](/docs/harness-kit/sessions/) |
| Runs | `Run`, `runKey`, `@Use`, `PermissionGroupSet` | Execution scope, `@OnStart` hooks, and permission grants | [Runs & permissions](/docs/harness-kit/runs/) |
| Workflow & CLI | `@Workflow`, `WorkflowBase`, `FlowWorkflowBase`, `flow`, `fragment`, `FlowTree`, `createCli` | Type-checked branching flows, step chains, and strict CLI subcommands | [Workflows & CLI](/docs/harness-kit/workflows/) |
| Pool | `HarnessPool`, `UsageTally` | Bounded concurrent runs with shared deadline & circuit breaker | [Parallel pools](/docs/harness-kit/pools/) |
| Skills | `SkillLibrary`, `SkillSource` | Read-only `SKILL.md` discovery, catalog limits, and tamper checks | [Skills](/docs/harness-kit/skills/) |
| Plugins & MCP | `defineTool`, `interceptors`, `McpServer` | Tools known only at startup, guards around every tool call, and MCP servers as permission-gated tools | [Plugins and MCP](/docs/harness-kit/plugins/) |
| Models | `AiSdkAdapter`, `ChatGptAdapter` | AI SDK providers, ChatGPT OAuth plans, or custom `LlmAdapter` | [Models](/docs/harness-kit/models/) |
| Testing | `new Run(grant, { test: true })`, `override`, `Io` | Deterministic CLI, workflow, tool, and model tests | [Testing](/docs/harness-kit/testing/) |

## Use with coding agents (`harness-kit-skills`)

Install the official [harness-kit-skills](https://github.com/KerpetenSH/harness-kit-skills) agent skill so AI coding agents generate idiomatic `harness-kit` code without guessing decorators or IoC rules:

```sh
npx skills add KerpetenSH/harness-kit-skills
```

## Install and peer dependencies

Requires **Bun 1.4.0 or newer** (uses `Bun.spawn`, `Bun.YAML`, and `Bun.CryptoHasher`; Node.js is not targeted).

```sh
bun add @kerpetensh/harness-kit @asenajs/ioc zod
```

If you use the built-in AI SDK adapters (`@kerpetensh/harness-kit/ai-sdk`), install the four AI SDK peer packages too:

```sh
bun add ai @ai-sdk/anthropic @ai-sdk/openai @openrouter/ai-sdk-provider
```

If you connect MCP servers (`@kerpetensh/harness-kit/mcp`), install the MCP client:

```sh
bun add @modelcontextprotocol/client
```

<details>
<summary>Peer dependency versions</summary>

The kit declares no bundled `dependencies` so your app and the kit always share one container and Zod instance:

| Package | Peer version | Needed for |
| --- | --- | --- |
| `@asenajs/ioc` | `^0.2.0` | Always required |
| `zod` | `^4.6.7` | Always required |
| `ai` | `^7.0.179` | `@kerpetensh/harness-kit/ai-sdk` only |
| `@ai-sdk/anthropic` | `^4.0.107` | `@kerpetensh/harness-kit/ai-sdk` only |
| `@ai-sdk/openai` | `^4.0.122` | `@kerpetensh/harness-kit/ai-sdk` only |
| `@openrouter/ai-sdk-provider` | `^3.1.0` | `@kerpetensh/harness-kit/ai-sdk` only |
| `@modelcontextprotocol/client` | `^2.5.0` | `@kerpetensh/harness-kit/mcp` only |

</details>

### Three entry points

The MCP client is imported only by `./mcp`. Model SDK imports are isolated in a separate subpath. If you write a [custom `LlmAdapter`](/docs/harness-kit/models/#writing-a-custom-adapter), omit `./ai-sdk` and the four AI SDK packages completely.

```ts
import { Inject, OnStart, Service } from "@asenajs/ioc";
import { Capability, Tool, Use } from "@kerpetensh/harness-kit";
import { AiSdkAdapter } from "@kerpetensh/harness-kit/ai-sdk"; // optional subpath
```

## TypeScript and Bun settings

Enable legacy decorators (`experimentalDecorators: true`) and `@types/bun`. `emitDecoratorMetadata` is **not** needed.

```json title="tsconfig.json"
{
  "compilerOptions": {
    "target": "ESNext",
    "module": "Preserve",
    "moduleResolution": "bundler",
    "strict": true,
    "noEmit": true,
    "skipLibCheck": true,
    "types": ["bun"],
    "experimentalDecorators": true
  }
}
```

:::caution[Bun resolves `tsconfig.json` from `process.cwd()`]
When running `.ts` files directly, Bun reads `tsconfig.json` from the working directory, not beside the script. Running from another directory falls back to TC39 decorators and throws at class definition time (e.g. `TypeError: Properties can only be defined on Objects`). Run from your project root, pass `--tsconfig-override`, or ship compiled JS.
:::

:::caution[`tsc` builds require `"useDefineForClassFields": false`]
Under `ES2022`+, `tsc` emits field initializers that overwrite the prototype getters installed by `@Use`, making them read `undefined` at runtime. Set `"useDefineForClassFields": false` when compiling with `tsc`. Running `.ts` directly with Bun does not need this.
:::
