---
title: harness-kit
description: "A TypeScript IoC framework for Bun to build permission-gated, budgeted LLM harnesses, workflows and CLIs."
---

`@kerpetensh/harness-kit` is the TypeScript framework that powers [Kerpeten](https://github.com/KerpetenSH/kerpeten). It gives LLM applications an explicit, container-verified architecture built on [`@asenajs/ioc`](https://github.com/AsenaJs/ioc) and [Zod](https://zod.dev) for [Bun](https://bun.sh).

Instead of wiring model calls, tool handlers, permissions, budgets, and retries ad hoc, you declare each concern as a typed class and let the container verify the wiring before any model runs:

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

## Why use harness-kit

- **Explicit capability & permission boundaries.** Model tools never touch the filesystem, network, or subprocesses directly. They request a `@Capability` with `@Use`, and a `Run` only hands it over if its `PermissionGrant` allows that permission. Startup fails loud with `WiringError` if a harness forgets a permission or lists an unused one.
- **Compile-time checked workflows.** `@Workflow` type-checks the step chain at compile time: every `@FlowStep` is guaranteed to receive the state fields added by earlier steps and cannot silently overwrite an existing field.
- **Budgeted, observable tool loops.** Every harness run enforces tool-call limits, step deadlines, and finalize deadlines, emits structured logs, tracks token and prompt-cache usage, and returns an explicit complete, partial, or failed result.
- **Long-running sessions & bounded concurrency.** Collect findings incrementally with `Notebook` (`runWithNotes`), drive multi-step work in one prompt-cached session with sequential `Assignment`s and automatic context-window compaction, or fan out jobs with `HarnessPool`.
- **Zero-mock deterministic testing.** Swap capabilities per container or per `Run`, capture CLI output through `Io`, and drive harnesses with a minimal `LlmAdapter` interface or `MockLanguageModelV4` — no network required.

## Architecture at a glance

```text
  CLI (@CLI)
    └─▶ Workflow (@Workflow) ──── opens/joins Run (grant + values + run components)
          └─▶ FlowStep (@FlowStep)
                ├─▶ Harness (@Harness)
                │     ├─ Context (@Context) ── dataBlock with per-run nonce
                │     ├─ Notebook / Assignments / Compaction
                │     └─ LlmAdapter (@kerpetensh/harness-kit/ai-sdk or custom)
                │           └─▶ Tool (@Tool) ──@Use (permission-gated)──▶ Capability (@Capability)
                └─▶ HarnessPool ── bounded parallel runs with shared deadline
```

## Building blocks

Each piece of a program is either a container-managed component (marked with a decorator) or a value object you construct per run or per job list.

| Block | Decorator / Class | Role |
| --- | --- | --- |
| Capability | `@Capability`, `CapabilityBase`, `ProcessCapability` | Reaches outside the program (files, HTTP, git, subprocesses). Can declare a `permission` and `scope: "run"`. |
| Service | `@Service` (from `@asenajs/ioc`) | Stateless domain logic with no outside reach; one singleton for the program. |
| Run service | `@RunService` | Per-run state or helper initialized lazily on first `@Use` within a run. |
| Tool | `@Tool`, `ToolError`, `Toolbox` | Action a model can call, validated by a Zod input schema. |
| Harness | `@Harness`, `HarnessBase` | Runs a model + tool loop on a request, returning a structured output or `Notebook` entries. |
| Context | `@Context`, `ContextBase` | Shapes prompt text and wraps untrusted external input in nonce-fenced `dataBlock` sections. |
| Flow step | `@FlowStep`, `FlowStepBase` | One typed step in a workflow; reads accumulated state and returns added fields. |
| Workflow | `@Workflow`, `WorkflowBase` | Compile-time-checked chain of steps (or nested workflows) that opens or joins a `Run`. |
| CLI | `@CLI`, `CliBase`, `CommandArgs`, `ExitCode` | Exposes workflows with a `command` spec as strict CLI subcommands. |
| Notebook | `Notebook` | Structured in-loop note collection (`write_note`, `list_notes`, `remove_note`) with optional capacity. |
| Pool | `HarnessPool`, `UsageTally` | Runs a harness over a job list with bounded concurrency, one deadline, and aggregated usage. |
| Skills | `SkillLibrary`, `SkillSource` | Loads, catalogs, and integrity-checks `SKILL.md` bundles in the Agent Skills format. |

## Documentation map

| Page | Covers |
| --- | --- |
| [Quickstart: a first program](/docs/harness-kit/first-program/) | Build a working file-summarizer end-to-end, from capability to `HarnessApplication`. |
| [Components and wiring](/docs/harness-kit/components/) | Component kinds, scopes, `@Inject` / `@Use` / `@RunValue`, startup `WiringError` checks, and reserved members. |
| [Runs and permissions](/docs/harness-kit/runs/) | `Run` lifecycle, `@OnFlowStart` hooks, `PermissionGroupSet`, optional uses, and failure propagation. |
| [Workflows, commands and the CLI](/docs/harness-kit/workflows/) | Compile-time `Chain` checks, nested workflows, `CommandSpec`, `oneOf` flags, and exit codes. |
| [Tools, harnesses and contexts](/docs/harness-kit/harnesses/) | Tool error semantics, `harness.run()`, budgets & deadlines, `HarnessRun`, logging, and `@Context`. |
| [Notebooks, assignments and compaction](/docs/harness-kit/sessions/) | `Notebook` + `runWithNotes()`, sequential `Assignment`s, `ContextGauge`, and `SessionCompactor`. |
| [Parallel pools](/docs/harness-kit/pools/) | `HarnessPool`, order-preserving results, `UsageTally`, and circuit-breaking `stop` probes. |
| [Skills](/docs/harness-kit/skills/) | Custom `SkillSource`s, `SkillLibrary` catalog & limits, and integrity checks. |
| [Models and providers](/docs/harness-kit/models/) | `@kerpetensh/harness-kit/ai-sdk`, Anthropic, OpenAI/local, OpenRouter, `ChatGptAdapter`, and custom adapters. |
| [Subprocesses](/docs/harness-kit/processes/) | `ProcessCapability`, `collect`, `stream`, stdin piping, `MAX_RUN_MS`, and `ProcessTimeoutError`. |
| [Testing](/docs/harness-kit/testing/) | Testing CLIs, workflows, harnesses, notebooks, tools, and AI SDK mocks without network calls. |

## Install and peer dependencies

```sh
bun add @kerpetensh/harness-kit @asenajs/ioc zod
```

`harness-kit` requires **Bun 1.4.0 or newer** (it uses `Bun.spawn`, `Bun.YAML`, and `Bun.CryptoHasher`, and does not target Node.js).

The package declares no bundled `dependencies`. Everything it imports is a peer dependency so your application and the kit always share one instance of the IoC container and Zod:

| Package | Peer version | Needed for |
| --- | --- | --- |
| `@asenajs/ioc` | `^0.2.0` | Always required |
| `zod` | `^4.6.7` | Always required |
| `ai` | `^7.0.179` | `@kerpetensh/harness-kit/ai-sdk` only |
| `@ai-sdk/anthropic` | `^4.0.107` | `@kerpetensh/harness-kit/ai-sdk` only |
| `@ai-sdk/openai` | `^4.0.122` | `@kerpetensh/harness-kit/ai-sdk` only |
| `@openrouter/ai-sdk-provider` | `^3.1.0` | `@kerpetensh/harness-kit/ai-sdk` only |

If you use the built-in model adapters, install all four AI SDK packages (the `./ai-sdk` subpath imports all four):

```sh
bun add ai @ai-sdk/anthropic @ai-sdk/openai @openrouter/ai-sdk-provider
```

> **Status:** `@kerpetensh/harness-kit` is at `0.7.0` on [npm](https://www.npmjs.com/package/@kerpetensh/harness-kit) ([source on GitHub](https://github.com/KerpetenSH/harness-kit)). The API may still evolve before `1.0`. Features added on `master` after `0.7.0` (multi-assignment sessions and automatic context-window compaction) are noted where they appear.

## Two entry points

The package intentionally splits model SDK imports into a separate subpath:

| Entry point | Exports |
| --- | --- |
| `@kerpetensh/harness-kit` | Decorators, base classes, `HarnessApplication`, `Run`, permissions, `Workflow`, `CLI`, `Notebook`, `HarnessPool`, `SkillLibrary`, and the `LlmAdapter` / `LlmSession` interfaces. Imports no AI SDK package. |
| `@kerpetensh/harness-kit/ai-sdk` | `AiSdkAdapter`, `AnthropicAdapter`, `OpenAiAdapter`, `OpenRouterAdapter`, `ChatGptAdapter`, `ChatGptError`, `ProviderAdapter`, `SessionTranscript`, `isContextOverflow`, and `sdkRoundTrip`. |

IoC primitives that are not kit-specific (`Inject`, `Service`, `OnStart`) come directly from `@asenajs/ioc`:

```ts
import { Inject, OnStart, Service } from "@asenajs/ioc";
import { Capability, CapabilityBase, Tool, Use } from "@kerpetensh/harness-kit";
import { AiSdkAdapter } from "@kerpetensh/harness-kit/ai-sdk";
```

If you use a custom `LlmAdapter`, you can omit `@kerpetensh/harness-kit/ai-sdk` and the four AI SDK peer packages completely. See [Models and providers](/docs/harness-kit/models/#writing-a-custom-adapter).

## TypeScript and Bun settings

Your `tsconfig.json` requires legacy experimental decorators (`"experimentalDecorators": true`) and `@types/bun` (`"types": ["bun"]`). `emitDecoratorMetadata` is **not** required.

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

Watch out for two runtime pitfalls that TypeScript does not warn about on its own:

> **Caution — Bun reads `tsconfig.json` from the working directory:** When Bun runs `.ts` files directly from source, it resolves decorator mode from the `tsconfig.json` in `process.cwd()`, not next to the entrypoint file. Starting a script from another directory falls back to TC39 standard decorators and fails at class definition time (for example `TypeError: Properties can only be defined on Objects`). Either run from your project root, pass `bun --tsconfig-override=/path/to/tsconfig.json`, or ship compiled JavaScript.

> **Caution — `tsc` builds need `"useDefineForClassFields": false`:** Under `ES2022` and newer targets, `tsc` emits class field initializers that overwrite the prototype getters installed by `@Use` and `@RunValue`, causing injected fields to read `undefined` at runtime. If you compile to JavaScript with `tsc`, set `"useDefineForClassFields": false` in `compilerOptions`. Running TypeScript directly with Bun does not need this flag.
