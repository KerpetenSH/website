---
title: Models
description: "The model interface of the kit, the ai-sdk entry point and its adapters for Anthropic, OpenAI, OpenRouter and a ChatGPT plan, and what each one needs."
---

A harness does not know a provider. It takes a model adapter in its options, an object with the `LlmAdapter` interface. The second entry point of the package, `@kerpetensh/harness-kit/ai-sdk`, builds such adapters on the [AI SDK](https://ai-sdk.dev).

## The interface

`LlmAdapter` is part of the main entry point, which imports no model package.

| Member | What it is |
|---|---|
| `provider` | The name of the provider, a string. |
| `model` | The model id, a string. |
| `start(input)` | Starts a session for one harness run. `input` holds the `instructions`, the `context` and the `tools`. |

A session has two methods, one for each part of a harness run:

| Method | What it does |
|---|---|
| `runTools(hooks, signal)` | Runs the tool phase. It hands each tool call to `hooks.runTool`, asks `hooks.shouldStop` after each step whether to end the phase, and reports the token counts of each model call to `hooks.onUsage`. It reports a call it could not run to `hooks.onRefusedCall` or `hooks.onCutOffCall`. |
| `finalize(request, output, signal)` | Asks for the final answer and reads it by the zod schema `output`. |

Both give an outcome and do not throw for a model failure: `ok: false` comes with a `kind` (`model_error`, `aborted`, and for the final answer also `invalid_output`) and the error text.

A program can write its own adapter for a provider or an SDK the kit has none for. The smallest one is the scripted adapter on the [Testing](/docs/harness-kit/testing/) page.

## The ai-sdk entry point

It needs the four model packages; see [Install](/docs/harness-kit/#install).

`AiSdkAdapter.fromSettings` builds an adapter from a provider, a model id and an API key:

```ts
const llm = AiSdkAdapter.fromSettings({
  provider: "openrouter",
  model,
  apiKey,
  zdr: true,
  effort: "high",
  maxOutputTokens: 8000,
  maxRetries: 1,
});
```

The settings:

| Field | What it is |
|---|---|
| `provider` | `"anthropic"`, `"openai"`, `"openrouter"` or `"chatgpt"`. |
| `model` | The model id as the provider writes it. An empty one throws. |
| `apiKey` | The API key. An empty one throws, except for `chatgpt`, which takes no key. |
| `zdr` | Required, `true` or `false`. Asks OpenRouter for zero data retention. The other providers do not read it. |
| `baseUrl` | Optional. Sends the requests to another address than the provider's. |
| `effort` | Optional. `"low"`, `"medium"`, `"high"`, `"xhigh"` or `"max"`. |
| `maxOutputTokens` | Optional. The output token limit of each request, a whole number over 0. |
| `maxRetries` | Optional. How often the SDK tries a failed request again. 2 when left out. |

The adapters read nothing from the environment. The key comes from `apiKey` and the address from `baseUrl` or the default of the provider, so a variable such as `ANTHROPIC_BASE_URL` changes nothing. Reading the key is the program's work.

Each provider adapter knows the usual name of its key variable, for a program that wants to read or name it:

```ts
const name = AiSdkAdapter.ADAPTERS.anthropic.keyEnv;
```

## The providers

| Provider | Adapter class | `keyEnv` | Default address |
|---|---|---|---|
| `anthropic` | `AnthropicAdapter` | `ANTHROPIC_API_KEY` | `https://api.anthropic.com/v1` |
| `openai` | `OpenAiAdapter` | `OPENAI_API_KEY` | `https://api.openai.com/v1` |
| `openrouter` | `OpenRouterAdapter` | `OPENROUTER_API_KEY` | `https://openrouter.ai/api/v1` |
| `chatgpt` | `ChatGptAdapter` | none | `https://api.openai.com/v1` |

### Anthropic

- It calls the Messages API.
- It marks the instructions, the context and the newest message for the prompt cache.
- The API needs an output token limit on every request. Without `maxOutputTokens`, the SDK sends the limit of the model. For a model behind another `baseUrl` that limit is not known, so `fromSettings` throws without `maxOutputTokens`, before any request. A model on Anthropic's own address that the SDK does not know ends its first request as an error that asks for the same setting. Both messages name the setting `max_output_tokens`, as Kerpeten's configuration does. So an answer is never cut at a limit nobody chose.

### OpenAI

- Without a `baseUrl` it calls the Responses API.
- With a `baseUrl` it calls the chat completions API of that address:

```ts
const llm = AiSdkAdapter.fromSettings({
  provider: "openai",
  model,
  apiKey,
  baseUrl: "https://models.example/v1",
  zdr: false,
});
```

### OpenRouter

- It calls the chat completions API.
- `zdr: true` asks for zero data retention. It is sent only on OpenRouter's own address, not with a `baseUrl`.
- It marks the prompt for the cache, also only on its own address.
- It has no `max` effort. `effort: "max"` throws; the highest is `xhigh`.

### Effort

`effort` goes to each provider in that provider's own option: Anthropic's `effort`, OpenAI's `reasoningEffort`, OpenRouter's `reasoning.effort`. On OpenAI's own address the SDK leaves the effort out for a model it does not know as a reasoning model.

## A ChatGPT plan

`ChatGptAdapter` calls the Responses API with the bearer token of a ChatGPT plan sign-in instead of an API key. The kit does not sign in: the program gives a function that returns the token for the next request, refreshes it when needed and throws when there is none.

```ts
const plan = new ChatGptAdapter({ token: accessToken });
const llm = AiSdkAdapter.fromSettings({ provider: "chatgpt", model, apiKey: "", zdr: false }, plan);
```

`fromSettings` takes the `ChatGptAdapter` as its second argument. Without it, the provider `chatgpt` throws. Use one `ChatGptAdapter` for every model of the program, so that the first refusal stops them all.

The options of `ChatGptAdapter`:

| Option | What it is |
|---|---|
| `token` | The function that gives the bearer token. |
| `baseUrl` | Optional. The address of the API. `https://api.openai.com/v1` when left out. |
| `namespace` | Optional. The name and description of the one namespace the tools are put in. `tools` when left out. |
| `modelListTimeoutMs` | Optional. The time limit of the model list request. 30 seconds when left out. |

What it does differently from the other adapters:

- Every request is streamed and is sent with `store: false`.
- It leaves out the output token limit and the sampling settings, which plan usage does not accept. So `maxOutputTokens` has no effect.
- It sends the instructions as a developer message.
- It sends the output schema without strict mode.
- The first plan usage refusal or token failure stops the adapter. Every later request of every model it made throws the same error without reaching the network, and `plan.failure` holds it.

A refusal is a `ChatGptError`. Its `kind` is `usage_limit`, `usage_unavailable`, `unauthorized` or `refused`, and it has the `code` and the HTTP `status` when the API gave them. Its message never holds a token.

`plan.listModels()` lists the models of the signed-in account that are meant for display. A plan usage refusal of this request stops the adapter too; any other HTTP error fails this call only.

```ts
try {
  const models = await plan.listModels();

  return models.map((model) => `${model.slug} (${model.displayName})`);
} catch (error) {
  if (error instanceof ChatGptError) return [`plan usage stopped the request: ${error.kind}`];

  throw error;
}
```

Kerpeten uses this adapter for its `chatgpt` provider. The sign-in, the token file and the refresh are Kerpeten's own code, not the kit's.

## A model of the AI SDK

`fromSettings` covers the four providers. For any other model object of the AI SDK, build the adapter with `new`:

```ts
const llm = new AiSdkAdapter({ model, provider: "openai", modelId: "my-model", maxOutputTokens: 4000 });
```

`model` is the language model object, not a model id string. `provider` and `modelId` are what `llm.provider` and `llm.model` give; `provider` is one of the four provider names. `maxOutputTokens`, `cache`, `effort` and `maxRetries` are optional. This is also how a test gives a scripted model.

## How the adapter runs a session

- The instructions are the system message and the context is the first user message.
- In the tool phase the model may call tools or not. Tool calls run one at a time.
- A tool result goes back as JSON, a failed call as an error text.
- A tool call the model's answer cut off is not run. The model gets one error answer for it.
- For the final answer the tools stay in the request but the model may not call them, and the answer is asked for as structured output by the schema.
- The final answer is tried up to three times when the answer is empty, calls a tool or does not fit the schema. After the third time the outcome is `invalid_output`.
- An error text is cut at 500 characters.

## The self-check

`sdkRoundTrip()` runs a scripted model through a harness with one tool, without the network: a tool call, a stop and a final answer. It throws when one of the parts did not work. A program can run it as a check of its installation; Kerpeten does so in its `self-check` command.

```ts
import { sdkRoundTrip } from "@kerpetensh/harness-kit/ai-sdk";

await sdkRoundTrip();
```
