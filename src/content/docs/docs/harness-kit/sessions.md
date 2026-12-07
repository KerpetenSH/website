---
title: Notebooks, assignments and compaction
description: "Collect structured outputs via Notebook and runWithNotes, run sequential assignments in one prompt-cached session, and compact long sessions before context overflow."
---

Use `Notebook` to collect findings incrementally, `Assignment`s to process sequential tasks in one prompt-cached session, and `contextWindow` to compact long loops automatically.

:::note[Release status]
`Notebook` and `runWithNotes()` shipped in `0.6.0`. `assignments` and automatic compaction (`contextWindow`, `compaction`, `ContextGauge`, `SessionCompactor`) live on `master` for the next release after `0.7.0`.
:::

## Choosing a pattern

| Pattern | How it runs | Best for |
| --- | --- | --- |
| `harness.run()` | One request → tool loop → single JSON answer | Focused tasks returning one typed object. |
| `harness.runWithNotes()` | One request → model records notes via tools | Collecting 0..N findings without losing partial progress. |
| `runWithNotes(..., { assignments })` | One prompt-cached session runs sequential tasks | Multi-part tasks sharing background context and compaction. |
| [`HarnessPool`](/docs/harness-kit/pools/) | Independent runs in parallel under one deadline | High throughput across unrelated jobs. |

## Notebooks (`Notebook` and `runWithNotes`)

A `Notebook<Note>` gives the session `write_note` (`Notebook.WRITE`), `list_notes` (`Notebook.LIST`), and `remove_note` (`Notebook.REMOVE`):

- **In-loop Zod validation:** Invalid `write_note` calls return the Zod error to the model immediately.
- **Zero lost work:** Notes written before a `stepDeadline` or `model_error` remain in the notebook.
- **Stable prompt prefix:** No separate end-of-run JSON request, keeping the prefix cacheable.

Harnesses used only with `runWithNotes()` can omit `output` and `finalizeRequest`:

```ts title="ReviewHarness.ts"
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
const findingSchema = z.strictObject({ line: z.int().min(1), title: z.string().min(1) });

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
      { llm: state.llm, limits: { maxToolCalls: 25, stepDeadline: deadline, finalizeDeadline: deadline }, now: Date.now, log: state.log },
      notebook,
    );

    return { findings: run.value ?? [], partial: run.partialReason };
  }
}
```

### Runtime rules

- **Free calls:** Notebook calls do not count toward `maxToolCalls`, and still run after it is reached.
- **Budget flush step:** Exhausting `maxToolCalls` grants **one extra step** where only notebook tools run before exiting with `partialReason: "tool_call_budget"`.
- **Capacity stops cleanly:** Reaching `capacity` (e.g. `capacity: 1`) completes the run after that step with `partialReason: undefined`.
- **Cut-off replies & collisions:** Output cutoffs (`cutOff: true`) end with `partialReason: "model_error"` and keep written notes. Harnesses cannot define tools named `write_note`, `list_notes`, or `remove_note`.

<details>
<summary>NotebookOptions and Notebook API</summary>

```ts
export interface NotebookOptions<Note> {
  readonly entry: z.ZodType<Note>;
  readonly holds: string;                   // completes "A note is <holds>." in write_note
  readonly capacity?: number;               // integer >= 1; omit for unlimited
  readonly label?: (note: Note) => string;  // summary shown in list_notes
}
```

- `notebook.size` / `notebook.full`: current count and capacity state.
- `notebook.has(key)` / `notebook.get(key)` / `notebook.keys()` / `notebook.values()`: read in insertion order.
- `notebook.write(key, note)` / `remove(key)` / `list()`: mutate or inspect programmatically.
- `notebook.tools`: the three `ToolSpec` definitions.

</details>

## Multi-assignment sessions (`assignments`)

:::note
Available on `master` (post-`0.7.0`). Requires `send`, `summarize`, `restart`, and `recent` on `LlmSession` (implemented by `AiSdkSession`).
:::

Pass `assignments` to `runWithNotes()` to feed sequential tasks into one session:

```ts title="SequentialEvaluation.ts"
const notes = new Notebook({ entry: verdictSchema, holds: "one verdict for the assigned item" });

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
```

- **Sequential handoff:** Advances when the model stops calling tools, exhausts the per-assignment `maxToolCalls` (renewed per item), or writes `key`.
- **Exclusive `key` ownership:** Writing/removing another assignment's `key` (or any other key while `key` is set) is refused to the model.
- **Cached `background`:** Consecutive assignments sharing the exact same `background` receive it once with a prompt-cache breakpoint (`AiSdkSession`).
- **Fresh turns (`fresh: true`):** Drops conversation messages after `context` with **no summary call**, keeping `Notebook` and cached `context + background` intact.
- **Per-item logs & results:** `assignment.log` merges onto log events; `run.assignments[i]` returns `{ partialReason, keys, toolCalls, steps }`.

## Context-window tracking and compaction

:::note
Available on `master` (post-`0.7.0`).
:::

Setting `contextWindow` enables **proactive compaction** before overflow; **reactive overflow recovery** runs whenever a provider refuses a step as too long (even without `contextWindow`).

```text
step ends ─▶ ContextGauge updates held tokens (input + output + unseen tool chars / 3)
                ├─ held <= ceiling ────────────────────────▶ continue
                └─ held > ceiling (or context_overflow) ───▶ SessionCompactor.checkpoint()
                                                              ├─ summarizes (shrinks 0.85 → 0.35 on overflow)
                                                              ├─ adds facts() + fenced recent steps
                                                              └─ session.restart([...])
```

Pass `compaction` in `HarnessOptions` to override the default headings (`## Done`, `## Found out`, `## Ruled out`, `## Open`) or inject deterministic `facts()`:

```ts
compaction: {
  instructions: "Summarize verified findings and open questions.",
  headings: ["## Checked", "## Open"],
  facts: () => `Files read: ${readFiles.join(", ")}`,
}
```

<details>
<summary>ContextGauge formula, SessionCompactor internals, SHRINK_STEPS, and LlmSession requirements</summary>

- **`ContextGauge` reserve & ceiling:** Reserves `max(floor(window * 0.15), window >= 32_000 ? 16_000 : 0)` tokens (`ceiling = window - reserve`). Updates with `inputTokens + (outputTokens ?? 0) + ceil(unseenToolChars / 3)`.
- **Provider lookup:** Call `await llm.contextWindow?.(signal)` before a run (`AnthropicAdapter` reads `max_input_tokens`; `OpenRouterAdapter` reads `context_length`; `OpenAiAdapter` and `ChatGptAdapter` return `undefined`).
- **Cache preservation:** Proactive `summarize` runs against the unchanged session with `toolChoice: "auto"` first (falling back to `disableTools: true` if it attempts a tool call or hits overflow), then appends `session.recent(keptChars)` (capped at `30_000` chars) inside a `record-<8hex>` nonce block.
- **Reactive `SHRINK_STEPS`:** On `context_overflow`, `SessionTranscript` progressively compresses history at ratios `0.85`, `0.7`, `0.5`, and `0.35`.
- **Loop safeguards:** Ends with `partialReason: "model_error"` if compaction fails, the first post-compaction step still exceeds `ceiling`, or the provider refuses immediately after compaction.
- **Wrapper forwarding:** Any custom `LlmSession` wrapper used with `assignments` or `contextWindow` must forward `send`, `summarize`, `restart`, and `recent` alongside `closingAnswer`.

</details>
