---
title: Models and providers
description: "Configure Anthropic, OpenAI, OpenRouter, local servers and ChatGPT plans via @kerpetensh/harness-kit/ai-sdk, or build custom LlmAdapter and ProviderAdapter implementations."
---

Harnesses depend only on the `LlmAdapter` interface from `@kerpetensh/harness-kit`. The second entry point, `@kerpetensh/harness-kit/ai-sdk`, provides ready-to-use adapters built on the [AI SDK](https://ai-sdk.dev):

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

Installing `@kerpetensh/harness-kit/ai-sdk` requires the four AI SDK peer packages; see [Install and peer dependencies](/docs/harness-kit/#install-and-peer-dependencies).

## `AiSdkAdapter.fromSettings`

| Field | Required | Description |
| --- | --- | --- |
| `provider` | Yes | `"anthropic"`, `"openai"`, `"openrouter"`, or `"chatgpt"`. |
| `model` | Yes | Provider model identifier (empty string throws). |
| `apiKey` | Yes | API key (empty string throws, except `"chatgpt"` which accepts `""`). |
| `zdr` | Yes | `true` or `false`. Requests zero data retention on OpenRouter's default endpoint; ignored elsewhere. |
| `baseUrl` | No | Custom endpoint URL (must be `http:` or `https:`). |
| `effort` | No | `"low"`, `"medium"`, `"high"`, `"xhigh"`, or `"max"`. |
| `maxOutputTokens` | No | Positive integer limit per request. |
| `maxRetries` | No | Failed-request retry count in the AI SDK (`2` by default). |

**No environment reads.** `harness-kit` never inspects `process.env` or variables like `ANTHROPIC_API_KEY` or `ANTHROPIC_BASE_URL`. Your application reads keys and passes them explicitly. Each keyed adapter exposes `keyEnv` if you want to look up the standard variable name:

```ts
const envVar = AiSdkAdapter.ADAPTERS.anthropic.keyEnv; // "ANTHROPIC_API_KEY"
```

## Built-in providers

| Provider | Class | `keyEnv` | Default endpoint | API & `contextWindow()` |
| --- | --- | --- | --- | --- |
| `anthropic` | `AnthropicAdapter` | `ANTHROPIC_API_KEY` | `https://api.anthropic.com/v1` | Messages API; queries `/models/<id>` (`max_input_tokens`) |
| `openai` | `OpenAiAdapter` | `OPENAI_API_KEY` | `https://api.openai.com/v1` | Responses API (Chat Completions with `baseUrl`); `contextWindow` returns `undefined` |
| `openrouter` | `OpenRouterAdapter` | `OPENROUTER_API_KEY` | `https://openrouter.ai/api/v1` | Chat Completions; queries `/models` (`context_length`) |
| `chatgpt` | `ChatGptAdapter` | *(none — OAuth token)* | `https://api.openai.com/v1` | Responses API (`store: false`); `contextWindow` returns `undefined` |

### Anthropic

- **Prompt caching:** Places `{ anthropic: { cacheControl: { type: "ephemeral" } } }` on the system message, context, stable assignment background, and latest message.
- **`maxOutputTokens`:** Anthropic requires an output limit on every request. Leaving `maxOutputTokens` unset uses the AI SDK's known limit for built-in models, throws immediately behind a custom `baseUrl`, and fails on the first request if Anthropic's endpoint does not recognize the model ID yet.
- **Context window:** `await llm.contextWindow()` fetches `GET <base>/models/<model>` with `x-api-key` and `anthropic-version: 2023-06-01`, returning `max_input_tokens`.

### OpenAI and local servers

- **Custom `baseUrl` (Ollama, LM Studio, llama.cpp, vLLM):** Switches automatically to OpenAI Chat Completions without OpenAI-specific cache or schema flags. For Ollama, use `provider: "openai"`, `baseUrl: "http://localhost:11434/v1"`, and any non-empty `apiKey`.
- **OpenAI's own endpoint (`https://api.openai.com/v1`):**
  - **GPT-5.6 and later:** sets an explicit cache breakpoint at the end of the system message (shared across parallel sessions) without `promptCacheKey`.
  - **Earlier / other model names:** sends the session ID as `promptCacheKey` on every request.
  - Sends the final output schema on every tool step (`formatOnEveryCall`) so `closingAnswer` avoids an extra final request in `harness.run()`.
  - Passes `reasoningEffort: effort` and `reasoningSummary: null` (omitted by the SDK for non-reasoning models).

### OpenRouter

- **`zdr: true`:** Sent (`provider: { zdr: true }`) on OpenRouter's own endpoint only.
- **Session routing:** Always sends `x-session-id: <sessionId>` (including behind a custom `baseUrl`) so OpenRouter pins a session to one upstream provider for cache hits.
- **Anthropic 4-mark cache budget:** On OpenRouter's own endpoint, middleware keeps only one `cacheControl: { type: "ephemeral" }` mark on each `tool` message (on its final `tool-result` part) to stay within Anthropic's 4-breakpoint cap.
- **Effort limit:** Throws if `effort` is `"max"` (`"xhigh"` is the highest supported).
- **Context window:** `await llm.contextWindow()` fetches `GET <base>/models` and matches `entry.id === settings.model` for `context_length`.

## ChatGPT plan (`ChatGptAdapter`)

`ChatGptAdapter` connects to the OpenAI Responses API using an OAuth bearer token from a ChatGPT subscription instead of an API key. Token login, storage, and refresh remain your application's responsibility — you pass a `token` callback (`() => Promise<string>`):

```ts
import { AiSdkAdapter, ChatGptAdapter, ChatGptError } from "@kerpetensh/harness-kit/ai-sdk";

const plan = new ChatGptAdapter({ token: getAccessToken });
const llm = AiSdkAdapter.fromSettings({ provider: "chatgpt", model: "gpt-5", apiKey: "", zdr: false }, plan);
```

Reuse a **single `ChatGptAdapter` instance** across all models and pool workers in a run.

| Option | Default | Description |
| --- | --- | --- |
| `token` | Required | `BearerToken` (`string \| () => string \| Promise<string>`). |
| `baseUrl` | `https://api.openai.com/v1` | Responses API base URL. |
| `namespace` | `{ name: "tools", description: "The tools of this session." }` | Namespace wrapping function tools (`ToolNamespace`). |
| `modelListTimeoutMs` | `30_000` | Timeout in ms for `listModels()`. |

Behavioral differences from standard API-key adapters:

- Requests always stream with `store: false`, `strictJsonSchema: false`, `systemMessageMode: "developer"`, and `include: ["reasoning.encrypted_content"]`.
- Strips `maxOutputTokens`, `temperature`, and `topP` (not accepted by plan endpoints).
- Sends `promptCacheKey`, `session-id`, and `thread-id` headers on every request, plus `formatOnEveryCall: true`.

### Failure latch and `listModels()`

- **Sticky refusal latch:** On the first `ChatGptError` (`kind`: `"usage_limit"`, `"usage_unavailable"`, `"unauthorized"`, or `"refused"`, plus `code` and HTTP `status`) or token-provider error, `plan.failure` captures that error and every subsequent call across all models created by `plan` throws it without touching the network. Pass `() => plan.failure` to [`HarnessPool`'s `stop` option](/docs/harness-kit/pools/#circuit-breaking-with-stop).
- **Account models:** `await plan.listModels(signal?)` returns displayable models (`visibility === "list"`) as `{ slug, displayName }[]`. Plan-refusal errors also latch onto `plan.failure`.

## Wrapping any AI SDK `LanguageModel`

Construct `new AiSdkAdapter(options)` directly to wrap any AI SDK `LanguageModel` (including mocks):

```ts
const llm = new AiSdkAdapter({
  model,
  provider: "openai",
  modelId: "my-custom-model",
  maxOutputTokens: 4000,
  maxRetries: 1,
});
```

Optional fields include `cache` (`CacheMarker`), `effort` (`EffortOptions`), `identity` (`SessionIdentitySource`), `formatOnEveryCall` (`boolean`, default `false`), and `contextWindow` (`(signal: AbortSignal) => Promise<number | undefined>`).

## How `AiSdkSession` executes

- Runs `ToolLoopAgent` sequentially (`toolCallConcurrency: 1`), validating inputs against Zod schemas before calling `hooks.runTool`.
- Coalesces consecutive string `user` messages into one `user` message of `TextPart`s and places cache marks on system, initial context, `stableEnd` (active assignment `background`), and the latest message.
- Refuses tool calls truncated by `finishReason` (`onCutOffCall`) and unknown/malformed calls (`onRefusedCall`).
- Truncates verbose error text at 500 characters; retries invalid `finalize` structured outputs up to 3 times (`kind: "invalid_output"`).
- Classifies context-length failures across providers via `isContextOverflow(error)` (HTTP 413 and provider error patterns) and builds compressed transcripts with `SessionTranscript` for [compaction](/docs/harness-kit/sessions/#context-window-tracking-and-compaction).

## Writing a custom adapter

Implement `LlmAdapter` and `LlmSession` from `@kerpetensh/harness-kit` (no AI SDK dependencies required):

| `LlmAdapter` member | Description |
| --- | --- |
| `provider`, `model` | Provider and model identifiers (`string`). |
| `start(input)` | Starts a session from `{ instructions, context, tools, output? }`. |
| `contextWindow?(signal)` | Optional async lookup returning token window size or `undefined`. |

| `LlmSession` method | Required | Description |
| --- | --- | --- |
| `runTools(hooks, signal)` | **Yes** | Executes tool loop using `hooks.runTool`, `hooks.shouldStop`, `hooks.onUsage`, `hooks.onRefusedCall`, `hooks.onCutOffCall`. |
| `finalize(request, output, signal)` | **Yes** | Requests final structured answer validated against `output`. |
| `closingAnswer(output)` | **Yes** | Parses final tool-phase text against `output` (return `undefined` if unsupported). |
| `send(message, stable?)` | For assignments / compaction | Appends a user message (`stable: true` marks a prompt-cache boundary). |
| `summarize(request, signal, options?)` | For compaction | Summarizes the current history without mutating it (`options`: `{ disableTools?, shrink? }`). |
| `restart(messages)` | For compaction / `fresh` | Replaces post-context messages with `SessionMessage[]`. |
| `recent(maxChars)` | For compaction | Returns a formatted recent-history snippet bounded to `maxChars`. |

> **Caution — Session wrappers:** Any `LlmSession` wrapper (such as a usage recorder or test spy) **must** forward `closingAnswer` (or `harness.run()` throws immediately), and must forward `send`, `summarize`, `restart`, and `recent` whenever the harness uses `assignments` or `contextWindow`.

### Custom `ProviderAdapter`

Pass a subclass of `ProviderAdapter` as the second argument to `AiSdkAdapter.fromSettings(settings, adapter)` to plug a new AI SDK provider into `AiSdkSession`'s caching, effort, and compaction pipeline. Override `languageModel`, `effortOptions`, `cacheMarker`, `sessionIdentity`, `formatOnEveryCall`, and `contextWindow` as needed.

## Installation self-check (`sdkRoundTrip`)

`sdkRoundTrip()` runs a minimal scripted round trip (`MockLanguageModelV4` → tool call → tool result → structured output) with zero network access:

```ts
import { sdkRoundTrip } from "@kerpetensh/harness-kit/ai-sdk";

await sdkRoundTrip();
```
