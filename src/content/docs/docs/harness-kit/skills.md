---
title: Skills
description: "Load read-only Agent Skills (SKILL.md) from custom sources with SkillLibrary: catalog generation, on-demand reading, integrity checks and limits."
---

`harness-kit` implements read-only support for the [Agent Skills](https://agentskills.io/specification) format. A skill is a folder containing a `SKILL.md` file (YAML frontmatter with `name` and `description` plus Markdown instructions) and optional supporting files.

The kit never executes scripts inside a skill and never modifies skill files — it discovers metadata, builds a bounded catalog for the model's prompt, and lets your tool read and integrity-check requested files on demand.

```ts
const library = new SkillLibrary({ sources: [repoSkills, orgSkills] });
await library.open();

const { text, listed, leftOut } = library.catalog();
const body = await library.readText("repo:error-handling");
const codes = await library.readText("repo:error-handling", "references/codes.md");
```

## 1. Implement a `SkillSource`

Because skills can come from anywhere — a local folder, a git commit (`git show`), or an HTTP API — the kit defines a `SkillSource` interface rather than hardcoding filesystem reads:

```ts title="FolderSkills.ts"
import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import {
  type ListedSkill,
  type SkillEntry,
  type SkillFile,
  type SkillListing,
  type SkillSource,
  type SkippedSkill,
  skillFrontmatter,
} from "@kerpetensh/harness-kit";

export class FolderSkills implements SkillSource {
  public readonly origin = "local";
  private readonly root: string;

  public constructor(root: string) {
    this.root = root;
  }

  public async list(): Promise<SkillListing> {
    const skills: ListedSkill[] = [];
    const skipped: SkippedSkill[] = [];

    for (const folder of await readdir(this.root)) {
      const manifest = join(this.root, folder, "SKILL.md");
      const frontmatter = skillFrontmatter(await readFile(manifest, "utf8"));

      if (!frontmatter.ok) {
        skipped.push({ origin: this.origin, path: folder, reason: frontmatter.reason });

        continue;
      }

      skills.push({
        path: folder,
        name: frontmatter.name,
        description: frontmatter.description,
        files: [{ path: "SKILL.md", size: (await stat(manifest)).size }],
      });
    }

    return { skills, skipped };
  }

  public async read(skill: SkillEntry, file: SkillFile): Promise<Uint8Array> {
    return readFile(join(this.root, skill.path, file.path));
  }
}
```

### `SkillSource` rules and helpers

- **`origin`:** Short lowercase identifier matching `/^[a-z0-9][a-z0-9-]*$/`, assigned by your program (never trusted from remote input). Every source in a `SkillLibrary` must have a unique `origin`.
- **`list()`:** Returns `{ skills, skipped }` metadata without retaining file bodies. Put malformed or invalid entries into `skipped` with a clear `reason`. Throw only if the source itself cannot be reached.
- **`read(skill, file)`:** Fetches one listed file as `Uint8Array`. `SkillLibrary` only calls `read` for files present in `list()`.
- **Listing digests:** Include `digest: skillDigest(bytes)` (`"sha256:<64-hex>"`) on `SkillFile` whenever the source knows it up front (for example from `git ls-tree`).
- **Frontmatter helper:** `skillFrontmatter(text)` strips any UTF-8 BOM, parses YAML between `---` lines via `Bun.YAML.parse`, and requires non-empty `name` and `description` strings.

## 2. `SkillLibrary` API and validation

Create one `SkillLibrary` per `Run` and call `open()` before the first model call:

| Member | Behavior |
| --- | --- |
| `open()` | Calls `source.list()` across all sources in parallel (single-use; calling twice throws). Failing sources are recorded in `unlisted` without crashing other sources. |
| `entries` | Validated `readonly SkillEntry[]`, sorted by `id` (`"<origin>:<path>"`, e.g. `"repo:error-handling"`). |
| `skipped` | Every skill excluded by a source or by `SkillLibrary`'s checks, with `{ origin, path, reason }`. |
| `unlisted` | Sources whose `list()` threw, with `{ origin, reason }`. |
| `catalog()` | Returns `{ text, listed, leftOut }` formatted as `<id>: <description>` lines for the prompt. |
| `read(id, path?)` | Reads `path` (default `"SKILL.md"`) as a fresh `Uint8Array` copy plus `{ path, text, size, digest }`. |
| `readText(id, path?)` | Decodes the file with strict UTF-8 (`fatal: true`), throwing `ToolError` on invalid UTF-8. |
| `uses()` | Returns per-skill audit info (`{ id, origin, read, digest?, closed? }`). |

### Validation & security checks

During `open()`, `SkillLibrary` skips any listed skill if:

- its `path` contains anything outside `[A-Za-z0-9._-]` segments joined by `/`,
- its `name` or `description` is empty, or `SKILL.md` is missing from `files`,
- any file path escapes the skill folder (`..`, leading `/`, backslash, drive letter) or appears twice, or
- total files exceed `maxFiles` (`512`) or total listed bytes exceed `maxSkillBytes` (`16 MiB`).

During `read()` / `readText()`:

- **Cached per run, copied per caller:** Each file is fetched from its source at most once per run and stored internally; callers always receive a fresh `Uint8Array` copy.
- **Listing-only reads:** Unknown skill IDs or unlisted file paths fail with `ToolError` listing available files without touching the source.
- **Tamper detection:** Bytes read from a source must match the listed `size`, the listed `digest` (if provided), and — for `SKILL.md` — the exact `name` and `description` from `open()`. Any mismatch **permanently closes** that skill for the remainder of the run, clears its cached files, and throws `ToolError`.
- **Transient read failures:** If `source.read()` throws, `SkillLibrary` converts it to a `ToolError` without caching or closing the skill, allowing a retry.

## 3. Wiring skills into a harness

Store `SkillLibrary` in a `scope: "run"` `@Capability`, open it in `@OnFlowStart({ type: "run" })`, expose `readText` through a `@Tool`, and place `library.catalog().text` inside `ContextBase.dataBlock(...)` so skill names and descriptions are clearly marked as untrusted data.

```ts title="Skills.ts"
import { Capability, CapabilityBase, OnFlowStart, SkillLibrary } from "@kerpetensh/harness-kit";
import { FolderSkills } from "./FolderSkills";

@Capability({ name: "skills", description: "Reads the skills of the run.", permission: "skills:read", scope: "run" })
export class Skills extends CapabilityBase {
  public readonly library = new SkillLibrary({ sources: [new FolderSkills("skills")] });

  @OnFlowStart({ type: "run" })
  public async open(): Promise<void> {
    await this.library.open();
  }
}
```

```ts title="ReadSkillTool.ts"
import { Tool, Use } from "@kerpetensh/harness-kit";
import { readSkillInput } from "./schemas";
import { Skills } from "./Skills";
import type { ReadSkillInput } from "./types";

@Tool({
  name: "read_skill",
  description: "Returns a file of a skill from the skill list. Without `file` it returns the skill's SKILL.md.",
  input: readSkillInput,
})
export class ReadSkillTool {
  @Use(Skills)
  private readonly skills!: Skills;

  public async execute(input: ReadSkillInput): Promise<string> {
    return this.skills.library.readText(input.skill, input.file);
  }
}
```

When `catalog().text` is empty, omit both the catalog section and the skill tool from the model's request.

## 4. Configuring limits

Override any subset of `SkillLibrary.LIMITS` (non-negative safe integers only; `null`, negative numbers, or floats throw on construction):

```ts
new SkillLibrary({ sources, limits: { maxListed: 20 } });
```

| Limit | Default | Bounds |
| --- | --- | --- |
| `maxListed` | `50` | Maximum skills included in `catalog()`. |
| `maxListChars` | `10_000` | Maximum characters in `catalog().text`. |
| `maxFiles` | `512` | Maximum files allowed in one skill. |
| `maxSkillBytes` | `16 * 1024 * 1024` (16 MiB) | Maximum total listed size of one skill. |

> **Note:** Frontmatter fields such as `allowed-tools` are ignored by `harness-kit`. Tools and permissions belong strictly to `@Harness` and `PermissionGroupSet`, never to skill files.
