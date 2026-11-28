---
title: harness-kit
description: "What harness-kit is, what it gives you, how to install it and which TypeScript settings it needs."
---

harness-kit is the small framework the Kerpeten CLI is built on. It is a TypeScript library for [Bun](https://bun.sh), built on the IoC container [`@asenajs/ioc`](https://github.com/AsenaJs/ioc). You can build your own model harness or command-line program on it.

A harness is a model that works on one request with a set of tools. The kit gives each part of such a program a kind and a decorator: what reaches outside the program, what a model may call, what runs a model, and the steps of a command. The container builds the parts, and the kit checks when it starts that they fit.

The package is `@kerpetensh/harness-kit`, version 0.1.0. The source is at [github.com/KerpetenSH/harness-kit](https://github.com/KerpetenSH/harness-kit). It is young: it was built for Kerpeten and taken out of it, and the API may change before 1.0. The doc comments in the source are the reference. When a page here and the code disagree, the code is right.

To use Kerpeten itself, start at [Getting started](/docs/).

## What it gives you

- **Kinds of components.** A capability reaches outside the program. A tool is something a model can call. A harness runs a model with tools on one request and gives a typed answer. A flow step is one step of a workflow, a workflow is a chain of flow steps, and a CLI is a program whose commands are workflows.
- **A check at the start.** A harness must list every permission its tools use. A tool, a flow step or a command that is listed but not registered stops the start, with an error that names it.
- **Runs.** A workflow opens a run. The run holds a permission grant, the workflow's input as its values, and one instance of each component that belongs to a run.
- **Permissions.** In a run, a tool gets a capability only when the permission group of the run gives the capability's permission.
- **Limits.** A harness run has two deadlines and can have a tool call limit. A run that a limit cuts short still asks the model for its final answer, and the result says why it stopped.
- **A typed workflow state.** The compiler checks that each flow step finds the fields it reads.
- **Model adapters.** A second entry point connects the kit to Anthropic, OpenAI, OpenRouter and a ChatGPT plan through the [AI SDK](https://ai-sdk.dev).

## Install

```sh
bun add @kerpetensh/harness-kit @asenajs/ioc zod
```

The kit has no dependencies of its own. Every package it imports is a peer dependency: your program installs it and imports it too, and both sides must use the same copy.

| Package | Version | Needed for |
|---|---|---|
| `@asenajs/ioc` | `^0.2.0` | always |
| `zod` | `^4.6.7` | always |
| `ai` | `^7.0.179` | the `ai-sdk` entry point |
| `@ai-sdk/anthropic` | `^4.0.107` | the `ai-sdk` entry point |
| `@ai-sdk/openai` | `^4.0.122` | the `ai-sdk` entry point |
| `@openrouter/ai-sdk-provider` | `^3.1.0` | the `ai-sdk` entry point |

The four model packages are optional. Install them when you use the model adapters:

```sh
bun add ai @ai-sdk/anthropic @ai-sdk/openai @openrouter/ai-sdk-provider
```

The `ai-sdk` entry point imports all four, so it needs all four, also when your program calls one provider only.

The kit runs on Bun 1.4 or newer. It is written for Bun, not for Node.js: `ProcessCapability`, for one, starts programs with `Bun.spawn`.

## Two entry points

| Import | What it holds |
|---|---|
| `@kerpetensh/harness-kit` | The decorators, the base classes, the container setup, runs, permissions, workflows and the CLI. It imports no model package. |
| `@kerpetensh/harness-kit/ai-sdk` | The model adapters: `AiSdkAdapter`, the provider adapters and `ChatGptAdapter`. |

`Inject`, `Service` and `OnStart` are not part of the kit. Import them from `@asenajs/ioc`.

```ts
import { Inject, OnStart, Service } from "@asenajs/ioc";
import { Capability, CapabilityBase, Tool, Use } from "@kerpetensh/harness-kit";
import { AiSdkAdapter } from "@kerpetensh/harness-kit/ai-sdk";
```

The main entry point has one interface for a model, `LlmAdapter`. A harness takes any object with that interface, so a program can also bring its own adapter and leave the `ai-sdk` entry point out. See [Models](/docs/harness-kit/models/).

## TypeScript settings

The decorators are TypeScript's older decorators, so `tsconfig.json` needs `"experimentalDecorators": true`. It also needs the Bun types, from the package `@types/bun`. `emitDecoratorMetadata` is not needed.

```json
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

Two things go wrong without an error from the compiler.

**Bun reads the decorator setting from the working directory.** When Bun runs TypeScript from source, it takes the decorator setting from the `tsconfig.json` of the directory it is started in, not from the one beside the file. Started from another directory, the same source runs with standard decorators, and the program fails while its classes are defined, for example with `TypeError: Properties can only be defined on Objects`. This was seen with Bun 1.4.5. Start the program from the project directory, name the `tsconfig.json` with `bun --tsconfig-override=<path>`, or ship compiled output.

**`tsc` output needs `useDefineForClassFields: false`.** When you compile your program to JavaScript with `tsc`, set `"useDefineForClassFields": false`. With the default for `ES2022` and newer targets, `tsc` writes every declared field into the class, and a field written that way hides the getter that `@Use` and `@RunValue` put there: the field reads `undefined`. Running the TypeScript files with Bun needs no such setting.

## Pages

- [A first program](/docs/harness-kit/first-program/): the smallest working program, from a capability to a run with a model.
- [Components](/docs/harness-kit/components/): the kinds, which decorator marks what, how a class takes another, and what the start checks.
- [Runs and permissions](/docs/harness-kit/runs/): what a run holds, run components, run values, permission groups and what a permission checks.
- [Workflows, commands and the CLI](/docs/harness-kit/workflows/): flow steps, the typed state, commands, the command line and exit codes.
- [Tools, harnesses and contexts](/docs/harness-kit/harnesses/): how a tool fails, how a harness runs, limits and partial results.
- [Models](/docs/harness-kit/models/): the `ai-sdk` entry point and its adapters.
- [Starting programs](/docs/harness-kit/processes/): `ProcessCapability`, `collect`, `stream` and the time limit.
- [Testing](/docs/harness-kit/testing/): test runs, doubles and a scripted model.
