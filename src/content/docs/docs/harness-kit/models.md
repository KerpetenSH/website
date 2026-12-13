---
title: Models and providers
description: "Configure Anthropic, OpenAI, OpenRouter, local servers and ChatGPT plans via @kerpetensh/harness-kit/ai-sdk, or build custom LlmAdapter and ProviderAdapter implementations."
---

Harnesses depend only on `LlmAdapter` from `@kerpetensh/harness-kit`. Ready-made adapters built on the [AI SDK](https://ai-sdk.dev) live in `@kerpetensh/harness-kit/ai-sdk` (requires the [four AI SDK peer packages](/docs/harness-kit/#install-and-peer-dependencies)).

```ts
import { AiSdkAdapter } from "@kerpetensh/harness-kit/ai-sdk";

const llm = AiSdkAdapter.fromSettings({
  provider: "openrouter",
  model: "anthropic/claude-sonnet-4",
  apiKey,
  zdr: true,
  effort: "high",
  maxOutputTokens: 8000,
  maxRetries: 1,
});
```

## `AiSdkAdapter.fromSettings`

| Field | Required | Description |
| --- | --- | --- |
| `provider` | Yes | `"anthropic"`, `"openai"`, `"openrouter"`, or `"chatgpt"`. |
| `model` | Yes | Model identifier (empty string throws). |
| `apiKey` | Yes | API key (empty string throws, except `"chatgpt"` which accepts `""`). |
| `zdr` | Yes | `true` / `false`. Enforces zero data retention on OpenRouter's default endpoint. |
| `baseUrl` | No | Custom endpoint URL (passed through to the SDK). |
| `effort` | No | `"low"`, `"medium"`, `"high"`, `"xhigh"`, or `"max"`. |
| `maxOutputTokens` | No | Positive integer token cap per request. |
| `maxRetries` | No | AI SDK retry count (`2` by default). |

:::note[No environment variable reads]
`harness-kit` never inspects `process.env`. Read keys yourself and pass them explicitly (or inspect `AiSdkAdapter.ADAPTERS.anthropic.keyEnv` for standard variable names).
:::

## Built-in providers

| Provider | Class | `keyEnv` | API & `contextWindow()` |
| --- | --- | --- | --- |
| `anthropic` | `AnthropicAdapter` | `ANTHROPIC_API_KEY` | Messages API (`https://api.anthropic.com/v1`); queries `/models/<id>` |
| `openai` | `OpenAiAdapter` | `OPENAI_API_KEY` | Responses API (Chat Completions with `baseUrl`); `contextWindow` → `undefined` |
| `openrouter` | `OpenRouterAdapter` | `OPENROUTER_API_KEY` | Chat Completions (`https://openrouter.ai/api/v1`); queries `/models` |
| `chatgpt` | `ChatGptAdapter` | *(OAuth token)* | Responses API (`store: false`); `contextWindow` → `undefined` |

### OpenAI and local servers

- **Local servers (Ollama, LM Studio, llama.cpp, vLLM):** Setting a custom `baseUrl` (anything other than `https://api.openai.com/v1`, e.g. `http://localhost:11434/v1` for Ollama with any non-empty `apiKey`) switches `openai` to standard Chat Completions without OpenAI-only flags (omit `effort` if a local server rejects `reasoningEffort`).
- **OpenAI endpoint:** Sends `formatOnEveryCall` so `closingAnswer` avoids an extra final request, plus `reasoningEffort: effort`. GPT-5.6+ places a shared cache breakpoint on the system message; earlier models send `promptCacheKey` per session.

### Anthropic & OpenRouter

- **Anthropic:** Marks prompt-cache breakpoints on system, context, stable `background`, and latest message. Leaving `maxOutputTokens` unset uses the SDK's known model limit (throws for unknown models or custom endpoints without `maxOutputTokens`).
- **OpenRouter:** Pins sessions via `x-session-id`, enforces `zdr: true` when `baseUrl` is omitted, limits tool-message cache marks to stay under Anthropic's 4-mark cap, and rejects `effort: "max"`.

## ChatGPT plan (`ChatGptAdapter`)

Connects to OpenAI Responses API using an OAuth bearer token from a ChatGPT subscription. Your app handles login/refresh and supplies a `token` callback (passing `provider: "chatgpt"` without a `ChatGptAdapter` throws):

```ts
import { AiSdkAdapter, ChatGptAdapter } from "@kerpetensh/harness-kit/ai-sdk";

const plan = new ChatGptAdapter({ token: getAccessToken });
const llm = AiSdkAdapter.fromSettings({ provider: "chatgpt", model: "gpt-5", apiKey: "", zdr: false }, plan);
```

- **Share one instance:** Reuse a single `ChatGptAdapter` across all models and pool workers in a run.
- **Sticky refusal latch:** On the first `ChatGptError` (`"usage_limit"`, `"usage_unavailable"`, `"unauthorized"`, `"refused"`) or token error, `plan.failure` latches and fails subsequent calls without network I/O. Pass `() => plan.failure` to [`HarnessPool` `stop`](/docs/harness-kit/pools/#circuit-breaking-with-stop).
- **Plan behavior:** Streams with `store: false`, strips `maxOutputTokens`/`temperature`/`topP`, sends `promptCacheKey`/`session-id`/`thread-id` + `formatOnEveryCall: true`, and exposes `plan.listModels(signal?)`.

<details>
<summary>ChatGptAdapter options, raw LanguageModel wrapping, AiSdkSession internals, and sdkRoundTrip</summary>

`ChatGptAdapter` options: `token` (required `() => Promise<string>`), `baseUrl` (default `https://api.openai.com/v1`), `namespace` (tool namespace), `modelListTimeoutMs` (default `30_000`).

### Wrapping any AI SDK `LanguageModel`
```ts
const llm = new AiSdkAdapter({
  model,
  provider: "openai",
  modelId: "my-custom-model",
  maxOutputTokens: 4000,
  maxRetries: 1,
});
```
Optional fields: `cache`, `effort`, `identity`, `maxOutputTokens`, `maxRetries`, `formatOnEveryCall` (`false` default), and `contextWindow` (`model` accepts any non-string `LanguageModel`).

### `AiSdkSession` execution details
- Runs `ToolLoopAgent` sequentially (`toolCallConcurrency: 1`) with Zod input checks.
- Coalesces consecutive string `user` messages into `TextPart`s with cache marks (`system`, initial `context`, `stableEnd`, latest message).
- Refuses cut-off (`onCutOffCall`) and unknown/invalid (`onRefusedCall`) tool calls; tries up to 3 `finalize` attempts total (1 call + up to 2 retries on `invalid_output`).
- Detects overflows via `isContextOverflow(error)` and compresses transcripts via `SessionTranscript` for [compaction](/docs/harness-kit/sessions/#context-window-tracking-and-compaction).

### Installation self-check
`await sdkRoundTrip()` runs a scripted round trip with `MockLanguageModelV4` and zero network calls.

</details>

## Writing a custom adapter

Implement `LlmAdapter` and `LlmSession` from `@kerpetensh/harness-kit` (no AI SDK packages needed), or subclass `ProviderAdapter` to customize an AI SDK provider.

:::caution[Session wrappers]
Any `LlmSession` wrapper (logger, spy, recorder) **must** forward `closingAnswer` (checked on every harness run) and forward `send`, `summarize`, `restart`, and `recent` when using `assignments` or `contextWindow`.
:::

<details>
<summary>LlmAdapter and LlmSession interface reference</summary>

| `LlmAdapter` member | Description |
| --- | --- |
| `provider`, `model` | Provider and model identifiers (`string`). |
| `start(input)` | Starts a session from `{ instructions, context, tools, output? }`. |
| `contextWindow?(signal)` | Optional async lookup returning token window size or `undefined`. |

| `LlmSession` method | Required | Description |
| --- | --- | --- |
| `runTools(hooks, signal)` | **Yes** | Runs tool loop using `hooks.runTool`, `shouldStop`, `onUsage`, `onRefusedCall`, `onCutOffCall`, `onStepError`. |
| `finalize(request, output, signal)` | **Yes** | Requests final structured answer validated against `output`. |
| `closingAnswer(output)` | **Yes** | Parses final tool-phase text against `output` (or returns `undefined`). |
| `send(message, stable?)` | Assignments / compaction | Appends a user message (`stable: true` marks cache boundary). |
| `summarize(request, signal, opts?)` | Compaction | Summarizes history without mutating it (`{ disableTools?, shrink? }`). |
| `restart(messages)` | Compaction / `fresh` | Replaces post-context messages with `SessionMessage[]`. |
| `recent(maxChars)` | Compaction | Returns formatted recent history bounded to `maxChars`. |

</details>
