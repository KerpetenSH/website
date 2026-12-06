---
title: Notebooks, assignments and compaction
description: "Collect structured outputs via Notebook and runWithNotes, run sequential assignments in one prompt-cached session, and compact long sessions before context overflow."
---

Many agent tasks do not fit a single final-JSON request: a model needs to record findings as it discovers them, work through several assignments inside one prompt-cached conversation, or continue past the edge of a model's context window. `harness-kit` handles all three with `Notebook`, `Assignment`, and automatic compaction.

> **Version note:** `Notebook` and `runWithNotes()` shipped in `@kerpetensh/harness-kit` `0.6.0`. Multi-assignment sessions (`assignments`) and automatic context-window compaction (`contextWindow`, `compaction`, `ContextGauge`, `SessionCompactor`) live on `master` for the next release after `0.7.0`.

## Choosing the right pattern

| Pattern | How it runs | Best for |
| --- | --- | --- |
| `harness.run()` | One request → tool loop → single structured answer | Returning one typed object at the end of a focused task. |
| `harness.runWithNotes()` + `Notebook` | One request → model records notes via notebook tools | Collecting 0..N findings incrementally, or ensuring partial work is never lost on timeout/error. |
| `runWithNotes()` + `assignments` | One session processes sequential assignments, sharing prompt cache and compaction | Multi-part tasks or per-item evaluations that benefit from a shared context/background cache. |
| [`HarnessPool`](/docs/harness-kit/pools/) | Many independent harness runs executing in parallel under one deadline | Maximizing throughput across independent jobs that need separate sessions. |

## Notebooks (`Notebook` and `runWithNotes`)

Instead of forcing the model to dump every finding into a huge JSON object at the very end, a `Notebook<Note>` gives the session three built-in tools:

- `write_note` (`Notebook.WRITE`) — stores or updates a note under a string `key` (1–80 characters), validated against `entry`.
- `list_notes` (`Notebook.LIST`) — lists stored keys (and optional `label(note)` summaries).
- `remove_note` (`Notebook.REMOVE`) — removes a note by key.

### Why use a notebook

1. **In-conversation schema validation.** If the model passes invalid fields to `write_note`, `Notebook` returns the Zod error as a tool result so the model can fix the call immediately — no separate retry loop needed.
2. **Zero lost work on limits.** If `stepDeadline` or `model_error` ends the run mid-task, every note already written stays in the notebook.
3. **No separate finalization request.** Removing the end-of-run structured-output call keeps the prompt prefix stable and cacheable across every step.

### Defining a notebook harness

Harnesses used only with `runWithNotes()` do not need to declare `output` or `finalizeRequest`:

```ts title="ReviewHarness.ts"
import { Harness, HarnessBase } from "@kerpetensh/harness-kit";
import { ReadLinesTool } from "./ReadLinesTool";

@Harness({ name: "review", tools: [ReadLinesTool], permissions: ["files:read"] })
export class ReviewHarness extends HarnessBase<string, never> {
  protected instructions(): string {
    return "Inspect the file with read_lines and record every defect with write_note.";
  }

  protected context(path: string): string {
    return `Review ${path}.`;
  }
}
```

```ts title="ReviewStep.ts"
import { Inject } from "@asenajs/ioc";
import { FlowStep, FlowStepBase, Notebook } from "@kerpetensh/harness-kit";
import { z } from "zod";
import { ReviewHarness } from "./ReviewHarness";
import type { ReviewInput } from "./types";

const findingSchema = z.strictObject({
  line: z.int().min(1),
  title: z.string().min(1),
});

@FlowStep({ name: "review", description: "Collects findings into a notebook." })
export class ReviewStep extends FlowStepBase {
  @Inject(ReviewHarness)
  private readonly harness!: ReviewHarness;

  public async execute(state: ReviewInput) {
    const notebook = new Notebook({
      entry: findingSchema,
      holds: "one defect in the file",
      label: (note) => `line ${note.line}: ${note.title}`,
    });

    const deadline = Date.now() + 120_000;
    const run = await this.harness.runWithNotes(
      state.path,
      {
        llm: state.llm,
        limits: { maxToolCalls: 25, stepDeadline: deadline, finalizeDeadline: deadline },
        now: Date.now,
        log: state.log,
      },
      notebook,
    );

    return { findings: run.value ?? [], partial: run.partialReason };
  }
}
```

### `Notebook` options and API

```ts
export interface NotebookOptions<Note> {
  readonly entry: z.ZodType<Note>;
  readonly holds: string;                   // completes "A note is <holds>." in write_note's description
  readonly capacity?: number;               // integer >= 1; omit for unlimited notes
  readonly label?: (note: Note) => string;  // short summary shown by list_notes
}
```

| Member | Behavior |
| --- | --- |
| `notebook.size` / `notebook.full` | Current note count and whether `capacity` has been reached. |
| `notebook.has(key)` / `notebook.get(key)` | Check or retrieve a stored note by key. |
| `notebook.keys()` / `notebook.values()` | Keys or parsed notes in insertion order. |
| `notebook.write(key, note)` / `remove(key)` / `list()` | Mutate or inspect notes programmatically. |
| `notebook.tools` | The three `ToolSpec` definitions (`write_note`, `list_notes`, `remove_note`). |

### Runtime rules for `runWithNotes`

- **Notebook calls are free.** Calling `write_note`, `list_notes`, or `remove_note` does **not** count against `maxToolCalls`, and still runs after `maxToolCalls` is reached.
- **One extra step on tool-call budget.** When `maxToolCalls` is exhausted in `runWithNotes`, the model gets **one extra step where only notebook tools run**, letting it flush findings it already discovered before exiting with `partialReason: "tool_call_budget"`.
- **Capacity stops the run.** If `capacity` is set (for example `capacity: 1` on a single-verdict judge harness), reaching `notebook.full` completes the run cleanly after that step (`partialReason: undefined`).
- **Cut-off replies.** If the model hits its output token limit mid-step (`cutOff: true`), `runWithNotes` ends with `partialReason: "model_error"` and keeps whatever is already in the notebook.
- **Tool name collisions.** A harness passed to `runWithNotes` cannot declare its own tools named `write_note`, `list_notes`, or `remove_note`.

## Multi-assignment sessions (`assignments`)

> **Version note:** Available on `master` (upcoming release after `0.7.0`).

Pass `assignments` to `runWithNotes()` to feed a sequence of user tasks into **one** session instead of starting fresh sessions:

```ts
export interface Assignment {
  readonly text: string;
  readonly background?: string;
  readonly key?: string;
  readonly log?: HarnessLogFields;
  readonly fresh?: boolean;
}
```

```ts title="SequentialEvaluation.ts"
const notes = new Notebook({
  entry: verdictSchema,
  holds: "one verdict for the assigned item",
});

const run = await harness.runWithNotes(
  request,
  {
    llm,
    limits: { maxToolCalls: 15, stepDeadline: deadline, finalizeDeadline: deadline },
    now: Date.now,
    log,
    contextWindow: 200_000,
    assignments: items.map((item) => ({
      text: `Evaluate finding ${item.id}: ${item.title}`,
      background: sharedDiffAndRules,
      key: item.id,
      fresh: true,
      log: { finding_id: item.id },
    })),
  },
  notes,
);

for (const [i, itemRun] of run.assignments.entries()) {
  const saved = itemRun.keys.map((key) => notes.get(key));
  // ...
}
```

How `assignments` behave:

1. **Sequential handoff.** The first assignment accompanies `context()`. Each subsequent assignment is sent when the previous one finishes: either the model replies without a tool call, its per-assignment `maxToolCalls` budget runs out, or (when `key` is set) a note is written under `key`.
2. **Per-assignment budget.** `maxToolCalls` resets (`renew`) for each assignment; `HarnessRun.toolCalls` reports the sum across all assignments.
3. **Exclusive `key` ownership.** When an assignment declares `key`, writing or removing *any* other assignment's `key` — or writing/removing any other key while that assignment is open — is refused with an error returned to the model.
4. **Shared `background` & prompt cache.** Consecutive assignments sharing the exact same `background` string receive it **once** as a stable user message with a prompt-cache breakpoint at its end (`AiSdkSession`). If the session compacts or starts a `fresh` assignment, that stable `background` stays right after `context`.
5. **Fresh assignments (`fresh: true`).** Drops all conversation messages after `context` with **no summary call** and starts cleanly with `context + background + text` while keeping the `Notebook` intact. Ideal when items must be judged independently without cross-contamination while still hitting the prompt cache for instructions, tools, context, and `background`.
6. **Per-assignment logging (`log`).** Merges `assignment.log` fields onto every log event emitted while that assignment is open.
7. **Inspecting `run.assignments`.** Each entry (`AssignmentRun`) gives `{ partialReason, keys, toolCalls, steps }`, where `keys` lists the notebook keys last written while that assignment was open (and still present in the notebook).

## Context-window tracking and compaction

> **Version note:** Available on `master` (upcoming release after `0.7.0`).

Long tool loops can fill a model's context window. `harness-kit` supports both **proactive compaction** (when `HarnessOptions.contextWindow` is set) and **reactive overflow recovery** (when a provider refuses a step as too long, with or without `contextWindow`):

```text
  step ends ─▶ ContextGauge updates held tokens (input + output + unseen tool chars / 3)
                  │
                  ├─ held <= ceiling ─────────────────────────────▶ continue
                  │
                  └─ held > ceiling (or provider returned context_overflow)
                        └─▶ SessionCompactor.checkpoint()
                              ├─ summarizes session (cached prefix when proactive;
                              │  shrinks transcript 0.85 → 0.7 → 0.5 → 0.35 on overflow)
                              ├─ injects deterministic facts() + fenced recent steps
                              └─ session.restart([stableBackground, openAssignment?, checkpoint, goOn])
```

### `ContextGauge`

`ContextGauge` calculates how full the session is against `contextWindow`:

- **Reserve calculation:** Reserves `max(floor(window * 0.15), window >= 32_000 ? 16_000 : 0)` tokens, leaving `ceiling = window - reserve`.
- **Token estimation:** Updates after each model step using `inputTokens + (outputTokens ?? 0)` plus `ceil(unseenToolChars / 3)` (`CHARS_PER_TOKEN = 3`) for tool outputs not yet reflected in a model response.
- **Querying the window from a provider:** Before starting a run, call `await llm.contextWindow?.(signal)`:
  - `AnthropicAdapter` queries `GET <base>/models/<model>` (`max_input_tokens`).
  - `OpenRouterAdapter` queries `GET <base>/models` (`context_length`).
  - `OpenAiAdapter` and `ChatGptAdapter` return `undefined`.

### `SessionCompactor` and custom `Compaction`

By default (`SessionCompactor.DEFAULT`), compaction asks the model to summarize progress under four headings (`## Done`, `## Found out`, `## Ruled out`, `## Open`) and, in `runWithNotes`, injects the current notebook listing automatically.

Customize what is kept via `HarnessOptions.compaction`:

```ts
export interface Compaction {
  readonly instructions: string;
  readonly headings: readonly string[];
  readonly facts?: () => string | undefined;
}
```

- **`instructions` & `headings`:** The model's summary must include at least one line matching an entry in `headings`. If missing, the compactor nudges once before failing.
- **`facts()`:** Deterministic text computed by your harness (e.g., files already read or current notebook state) placed into every checkpoint so the model does not need to repeat it from memory.
- **Cache preservation:** For proactive compaction, `summarize` runs against the **unchanged** conversation with `toolChoice: "auto"` first so the provider serves the entire conversation prefix from cache (falling back to `disableTools: true` if the model tries to call a tool or after an overflow refusal).
- **Recent transcript window:** `SessionCompactor` appends `session.recent(keptChars)` (scaled to `ceiling`, capped at `KEPT_CHARS = 30_000`) fenced with a random `record-<8hex>` nonce.

### Reactive overflow recovery (`SHRINK_STEPS`)

If a provider rejects a request with a context overflow (`isContextOverflow(error)` / `kind: "context_overflow"`), the compactor progressively compresses the transcript using `SessionTranscript` at ratios `0.85`, `0.7`, `0.5`, and `0.35` (clipping older tool outputs, dropping bodies, then dropping oldest turns) until the summary succeeds.

Three safeguards prevent infinite compaction loops and end the run with `partialReason: "model_error"`:

1. Compaction itself fails or produces no valid checkpoint.
2. The first step immediately after compaction still exceeds `ceiling`.
3. The provider refuses the session as too long a second time right after compaction.

### Session requirements for `assignments` and `contextWindow`

Sessions used with `assignments` or `contextWindow` must implement the four optional `LlmSession` methods: `send`, `summarize`, `restart`, and `recent`. `AiSdkSession` implements all four; if you wrap sessions (for example to log or inspect calls), forward them alongside `closingAnswer`.
