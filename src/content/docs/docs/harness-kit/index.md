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

@Harness({ name: "summary", tools: [ReadLinesTool], permissions: ["files:read"] })
export class SummaryHarness extends HarnessBase<string, Summary> {
  protected override readonly output = summaryOutput;
  protected override readonly finalizeRequest = "Give the summary now.";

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
- **Compile-time typed workflows:** Build linear `steps` chains or modular branching flows with `flow`, `fragment`, `FlowWorkflowBase`, and `FlowTree` so every `@FlowStep` sees required fields, narrows optionals across branches, and avoids key collisions.
- **Budgeted tool loops:** Every harness enforces `maxToolCalls`, `stepDeadline`, and `finalizeDeadline`, emits structured logs, tracks token/cache usage, and returns a complete, partial, or failed result.
- **Incremental & long sessions:** Collect findings via `Notebook`, run sequential `Assignment`s in one prompt-cached session with auto-compaction, or fan out jobs with `HarnessPool`.
- **Zero-mock testing:** Swap capabilities per container or `Run`, capture CLI `Io`, and run harnesses with a minimal `LlmAdapter` or `MockLanguageModelV4`.

:::note
`@kerpetensh/harness-kit` is at `0.8.0` on [npm](https://www.npmjs.com/package/@kerpetensh/harness-kit) ([GitHub](https://github.com/KerpetenSH/harness-kit)). Branching workflows (`flow`, `fragment`, `FlowWorkflowBase`, `FlowTree`) are pending release in [PR #21](https://github.com/KerpetenSH/harness-kit/pull/21).
:::

## Architecture at a glance

```text
CLI (@CLI)
  └─▶ Workflow (@Workflow) ──── opens/joins Run (grant + values + run components)
        └─▶ FlowStep (@FlowStep)
              ├─▶ Harness (@Harness)
              │     ├─ Context (@Context) ── nonce-fenced dataBlock
              │     ├─ Notebook / Assignments / Compaction
              │     └─ LlmAdapter (@kerpetensh/harness-kit/ai-sdk or custom)
              │           └─▶ Tool (@Tool) ──@Use (permission-gated)──▶ Capability (@Capability)
              └─▶ HarnessPool ── bounded parallel runs with shared deadline
```

## Building blocks & guide map

Start with the [Quickstart](/docs/harness-kit/first-program/), or jump straight to a layer:

| Block | Decorators / Classes | Role | Guide |
| --- | --- | --- | --- |
| Capability | `@Capability`, `CapabilityBase` | Reaches outside (files, HTTP, git); optional `permission` & `"run"` scope | [Components](/docs/harness-kit/components/) |
| Subprocess | `ProcessCapability` | Runs external commands without a shell, with timeouts & stdin piping | [Subprocesses](/docs/harness-kit/processes/) |
| Service | `@Service`, `@RunService` | Stateless singleton (`@asenajs/ioc`) or lazy per-run state | [Components](/docs/harness-kit/components/) |
| Tool | `@Tool`, `ToolError`, `Toolbox` | Model-callable action validated with Zod | [Harnesses](/docs/harness-kit/harnesses/) |
| Harness | `@Harness`, `HarnessBase` | Budgeted model + tool loop returning structured output or notes | [Harnesses](/docs/harness-kit/harnesses/) |
| Context | `@Context`, `ContextBase` | Prompt builder with per-run nonce-fenced `dataBlock` sections | [Harnesses](/docs/harness-kit/harnesses/) |
| Sessions | `Notebook`, `Assignment`, `SessionCompactor` | Incremental notes, prompt-cached assignments, and compaction | [Sessions](/docs/harness-kit/sessions/) |
| Runs | `Run`, `@RunValue`, `PermissionGroupSet` | Execution scope, `@OnFlowStart` hooks, and permission grants | [Runs & permissions](/docs/harness-kit/runs/) |
| Workflow & CLI | `@Workflow`, `FlowWorkflowBase`, `flow`, `fragment`, `FlowTree`, `@FlowStep`, `@CLI` | Type-checked branching flows, step chains, and strict CLI subcommands | [Workflows & CLI](/docs/harness-kit/workflows/) |
| Pool | `HarnessPool`, `UsageTally` | Bounded concurrent runs with shared deadline & circuit breaker | [Parallel pools](/docs/harness-kit/pools/) |
| Skills | `SkillLibrary`, `SkillSource` | Read-only `SKILL.md` discovery, catalog limits, and tamper checks | [Skills](/docs/harness-kit/skills/) |
| Models | `AiSdkAdapter`, `ChatGptAdapter` | AI SDK providers, ChatGPT OAuth plans, or custom `LlmAdapter` | [Models](/docs/harness-kit/models/) |
| Testing | `Run({ test: true })`, `Io` | Deterministic CLI, workflow, tool, and model tests | [Testing](/docs/harness-kit/testing/) |

## Install and peer dependencies

Requires **Bun 1.4.0 or newer** (uses `Bun.spawn`, `Bun.YAML`, and `Bun.CryptoHasher`; Node.js is not targeted).

```sh
bun add @kerpetensh/harness-kit @asenajs/ioc zod
```

If you use the built-in AI SDK adapters (`@kerpetensh/harness-kit/ai-sdk`), install the four AI SDK peer packages too:

```sh
bun add ai @ai-sdk/anthropic @ai-sdk/openai @openrouter/ai-sdk-provider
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

</details>

### Two entry points

Model SDK imports are isolated in a separate subpath. If you write a [custom `LlmAdapter`](/docs/harness-kit/models/#writing-a-custom-adapter), omit `./ai-sdk` and the four AI SDK packages completely.

```ts
import { Inject, OnStart, Service } from "@asenajs/ioc";
import { Capability, CapabilityBase, Tool, Use } from "@kerpetensh/harness-kit";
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
Under `ES2022`+, `tsc` emits field initializers that overwrite the prototype getters installed by `@Use` and `@RunValue`, making them read `undefined` at runtime. Set `"useDefineForClassFields": false` when compiling with `tsc`. Running `.ts` directly with Bun does not need this.
:::
