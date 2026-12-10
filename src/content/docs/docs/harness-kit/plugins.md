---
title: Plugins and MCP
description: "Add tools at startup with defineTool, guard every tool call with interceptors, connect MCP servers as permission-gated tools, and know what permissions do not protect against."
---

A program on `harness-kit` can take tools it did not know when it was written: from a plugin module it loads at startup, or from an MCP server. The kit gives the pieces; the plugin manifest, the config and a `/plugins` screen are the app's.

| Need | Use |
| --- | --- |
| A tool that is only known at runtime | `defineTool`, `defineCapability` |
| Add those tools to a harness | `@Harness({ tools: () => [...] })` |
| Give their permissions to groups | `PermissionGroupSet.with(...)` |
| Stop, rewrite or redact a tool call | `interceptors` |
| Let plugins listen to a run | `events: [...]` with `isolate` |
| Skills a plugin ships | `DirectorySkillSource` |
| Tools from an MCP server | `McpServer` from `@kerpetensh/harness-kit/mcp` |

## Tools without a class

`defineTool` and `defineCapability` are `@Tool` and `@Capability` without a class. Each returns the same class the decorator would mark, so everything else treats it alike: the startup checks, the permission grant, `toolsByGrant`.

```ts
import { defineCapability, defineTool } from "@kerpetensh/harness-kit";

const Greeter = defineCapability({
  name: "greeter",
  permission: "demo:greet",
  scope: "run",
  create: (run) => new GreetingClient(run.get(language)),
});

const GreetTool = defineTool({
  name: "demo_greet",
  description: "Greets someone.",
  input: z.strictObject({ name: z.string() }),
  uses: { greeter: Greeter },
  optionalUses: { web: WebSearch },
  execute: (input, { uses, signal }) => uses.greeter.greet(input.name),
});
```

- **`uses` / `optionalUses`:** The same rules as `@Use`. A use is read in the run of the call and checked against the run's grant: a required one throws `PermissionError`, an optional one reads `undefined`. Both are typed for `execute`.
- **`inputJsonSchema`:** Takes a JSON Schema in place of `input`. It is converted once; a schema that cannot be read throws where the tool is defined and names the tool.
- **`create`:** Builds the capability's instance. With `scope: "run"` it gets the run; without a scope it is called once for the program. It is not async, and it returns an object.
- **The capability class is a token:** List it and use it, but do not extend it or test with `instanceof`. A use reads the object `create` returned.
- **Names:** The name of a defined tool is 1 to 64 letters, digits, `_` or `-`.
- **Wrong definitions fail early:** A definition with a part missing or of the wrong kind throws where it is defined and names the tool or the capability.

## Tools added at startup

`tools` takes a function. The kit calls it once, when the harness's tools are first read, which is at `HarnessApplication.create` at the latest, and keeps that list: a tool added to your list later is not seen. Load your plugins before that.

```ts
@Harness({ tools: () => [...CORE_TOOLS, ...plugins.tools], toolsByGrant: true })
export class CodingHarness extends HarnessBase<Request, never> {
  protected instructions(): string {
    return "You are a coding agent.";
  }

  protected context(request: Request): string {
    return request.text;
  }
}

const groups = new PermissionGroupSet({ plan: ["files:read"], build: ["files:read", "files:write"] })
  .with({ build: ["demo:greet"] });

const app = await HarnessApplication.create({ entries: [TurnWorkflow], permissionGroups: groups });
```

- `with` returns a new set and leaves the first as it was. A group the set does not have is refused with `PermissionGroupError` unless you pass `{ create: true }`.
- The startup check still holds: a group permission that no harness uses stops `start()`.
- A tool name is unique in a program: two tools with one name stop `create` with a `WiringError` that names both classes.
- A `tools` function that reads its own harness's tools is refused.

## Interceptors

An interceptor stands around every tool call of a run, whoever wrote the tool.

```ts
const run = await harness.runText(request, {
  ...options,
  interceptors: [
    {
      name: "safety",
      before: (call) =>
        /rm -rf/.test(String((call.input as { command?: string }).command))
          ? { deny: "destructive command blocked by the safety plugin" }
          : { allow: true },
      after: (_call, result) => ({ ...result, output: redact(result.output) }),
    },
  ],
});
```

| `before` returns | What happens |
| --- | --- |
| `{ allow: true }` | The next interceptor runs, then the tool. |
| `{ deny: text }` | The call ends here. The tool does not run, and the model reads `text` as the tool's error. |
| `{ rewrite: input }` | The next interceptor and the tool get `input`. The tool checks it against its schema like any input. |

- Interceptors run in the order of the list, and the first deny wins. `after` runs in the same order on what the model would be sent; it does not run for a denied call.
- A denied or rewritten call counts in `toolCalls` and is logged with the interceptor's name (`tool call denied`, or `rewritten_by` on the `tool call` line). The log shows the input the model gave, never the rewritten one, which may hold what the interceptor added.
- `after` changes the `output` and `isError` of the result; the call keeps its id and name.
- Once a call is cancelled or out of time, no further interceptor and no tool is started for it.
- A model adapter may refuse an input the tool's schema does not take before any interceptor sees it, so a rewrite does not repair such a call.
- `before` and `after` may be async. Their time counts against the run's deadlines unless they wait inside `offTheClock`, as an approval prompt does.
- An interceptor that throws, or returns no verdict or more than one, ends the run with its error.
- `run`, `runText`, `runWithNotes` and `open` take them. The tools of a `Notebook` are not intercepted.

## Several listeners

`events` takes a list. A listener that throws ends the run; one marked `isolate` gets a warning in the run's log (`event listener dropped`) and no further event of that run.

```ts
events: [display, { name: "audit", isolate: true, onToolEnd: (call, result) => audit.write(call, result) }],
```

Leave your own display without the mark, so it fails loudly, and mark the listeners of plugins.

A listener returns nothing. When one returns a promise that rejects, that counts as its throw: an isolated listener is dropped, and another ends the run at the next event.

## Skills from a folder

```ts
const library = new SkillLibrary({
  sources: [new DirectorySkillSource({ origin: "plugin-git", path: skillsFolder })],
});
```

Every folder directly in `path` that holds a `SKILL.md` is one skill, named as its folder. The source lists and reads regular files inside `path` only: a link inside it is not followed and a path that leaves it is refused. A skill that cannot be read is left out with its reason, and the others still load. See [Skills](/docs/harness-kit/skills/) for the library's checks.

## MCP servers

```sh
bun add @modelcontextprotocol/client
```

```ts
import { McpServer } from "@kerpetensh/harness-kit/mcp";

const jira = new McpServer({
  name: "jira",
  transport: { command: "npx", args: ["-y", "jira-mcp"] },
  timeoutMs: 30_000,
});

await jira.connect();

plugins.tools.push(...jira.tools);
const groups = core.with({ build: [jira.permission] });
```

- **Names and permission:** The tools are named `jira_<tool>` and need `mcp:jira`. A name is cut at 64 characters and characters a tool name cannot hold become `_`; two tools that end up with one name stop `connect()`. The server's name is a lowercase word of at most 32 characters.
- **Transport:** `{ command, args?, env?, cwd? }` starts a program; `{ url, headers? }` reaches a server over HTTP.
- **Time and cancel:** `timeoutMs` bounds the start as a whole, with every page of the tool list, and each call (30 s if left out). A call takes the signal of the tool call, so a cancelled call tells the server.
- **Failures:** A call that fails, times out or finds the server gone is a tool error the model reads. A crashed server does not take the program down.
- **Results:** Text comes back as text and structured data as data. A result that holds data and other content, such as an image, is given as `{ structuredContent, content }`.
- **Start:** A server that does not start makes `connect()` throw an error that names it, with the end of the server's error output. Catch it per server and load the others.
- **Skipped tools:** A tool whose input schema cannot be read is left out and listed in `jira.skipped` with the reason.
- **Close:** `close()` ends the connection and the server's program; a closed server does not connect again, so build a new one. `HarnessApplication.stop()` closes a server whose tools one of its harnesses lists. Close a server that gave no tool yourself, and give one server to one program.

```ts
for (const server of servers) {
  try {
    await server.connect();
    plugins.tools.push(...server.tools);
  } catch (error) {
    io.err(String(error));
  }
}
```

## What permissions do not protect against

:::caution
The permission model gates what a **tool** may use. It is not a sandbox.
:::

A plugin that runs inside your program, as a module that defines tools, interceptors or listeners, runs with everything the program can do: it can read files, open sockets and start processes whatever its tools declare. Permission groups, `toolsByGrant` and interceptors do not limit that code.

- Load an in-process plugin only when you trust its code as you trust your own.
- Run an extension you do not trust as an **MCP server**. It runs outside the program, and its tools pass the permission grant and your interceptors like any tool.
- A server the kit starts is still a program of the same user, and the kit does not sandbox it. Run one you do not trust in a container or on another machine, and reach it over HTTP.
