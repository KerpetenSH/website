---
title: Skills
description: "Load read-only Agent Skills (SKILL.md) from custom sources with SkillLibrary: catalog generation, on-demand reading, integrity checks and limits."
---

`harness-kit` supports read-only [Agent Skills](https://agentskills.io/specification) (`SKILL.md` folders). It discovers metadata, generates a bounded catalog for the prompt, and verifies files on demand — never executing scripts or modifying files.

```ts
const library = new SkillLibrary({ sources: [repoSkills, orgSkills] });
await library.open();

const { text, listed, leftOut } = library.catalog();
const body = await library.readText("repo:error-handling");
const codes = await library.readText("repo:error-handling", "references/codes.md");
```

## 1. Implement a `SkillSource`

For skill folders on disk the kit has `DirectorySkillSource` (see [Plugins and MCP](/docs/harness-kit/plugins/#skills-from-a-folder)). For skills in `git show` or behind an HTTP API, implement `SkillSource`:

```ts title="FolderSkills.ts"
import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import {
  type ListedSkill, type SkillEntry, type SkillFile,
  type SkillListing, type SkillSource, type SkippedSkill, skillFrontmatter,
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

- **`origin`:** Unique lowercase identifier matching `/^[a-z0-9][a-z0-9-]*$/`, assigned by your app.
- **`list()`:** Returns `{ skills, skipped }` metadata without bodies; put invalid entries in `skipped` and throw only if unreachable.
- **Helpers:** `skillFrontmatter(text)` parses YAML frontmatter (`name`, `description`); `skillDigest(bytes)` computes `"sha256:<64-hex>"` digests when available up front.

## 2. Wire skills into a harness

Store `SkillLibrary` in a `scope: "run"` capability, call `open()` in `@OnStart()`, expose `readText` through a `@Tool`, and wrap `library.catalog().text` inside `fence.block(...)` on a `new DataFence(nonce)` instance.

```ts title="Skills.ts"
import { OnStart } from "@asenajs/ioc";
import { Capability, SkillLibrary } from "@kerpetensh/harness-kit";

@Capability({ description: "Reads the skills of the run.", permission: "skills:read", scope: "run" })
export class Skills {
  public readonly library = new SkillLibrary({ sources: [new FolderSkills("skills")] });

  @OnStart()
  public async open(): Promise<void> {
    await this.library.open();
  }
}
```

```ts title="ReadSkillTool.ts"
@Tool({
  description: "Returns a file of a skill from the skill list. Without `file` it returns SKILL.md.",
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

When `catalog().text` is empty, omit the catalog section and skill tool from the prompt.

:::note
Frontmatter fields like `allowed-tools` are ignored. Tool access and permissions belong strictly to `@Harness` and `PermissionGroupSet`.
:::

## 3. Limits

Override any subset of `SkillLibrary.LIMITS` (non-negative safe integers only):

```ts
new SkillLibrary({ sources, limits: { maxListed: 20 } });
```

| Limit | Default | Bounds |
| --- | --- | --- |
| `maxListed` | `50` | Max skills included in `catalog()`. |
| `maxListChars` | `10_000` | Max characters in `catalog().text`. |
| `maxFiles` | `512` | Max files allowed per skill. |
| `maxSkillBytes` | `16 * 1024 * 1024` (16 MiB) | Max total listed size of one skill. |

<details>
<summary>SkillLibrary API, validation rules, and tamper detection</summary>

### `SkillLibrary` members
- `open()` — calls `source.list()` across sources in parallel (single-use); failing sources go to `unlisted`.
- `entries` — validated `SkillEntry[]` sorted by `id` (`"<origin>:<path>"`).
- `skipped` / `unlisted` — excluded skills (`{ origin, path, reason }`) and failed sources (`{ origin, reason }`).
- `catalog()` — returns `{ text, listed, leftOut }` formatted as `<id>: <description>`.
- `read(id, path?)` / `readText(id, path?)` — reads `path` (default `"SKILL.md"`), returning a `SkillDocument` (`{ skill, file, bytes, digest }` with `.bytes` as a fresh `Uint8Array` copy) or a strict UTF-8 string.
- `uses()` — per-skill audit log (`{ id, origin, read, digest?, closed? }`).

### Security & integrity checks
- **At `open()`:** Skips skills with invalid `skill.path` segments (each `/`-separated segment must match `[A-Za-z0-9._-]+`), empty `name`/`description`, missing `SKILL.md`, invalid `file.path` (control chars, `\`, drive letters, `.`/`..` segments, empty/leading/trailing `/`, or `> 400` chars), invalid `size`/`digest`, duplicate paths, or totals above `maxFiles`/`maxSkillBytes`.
- **At `read()`:** Caches fetched files per run (returning fresh copies), rejects unlisted files with `ToolError`, and verifies listed `size`, `digest` (if provided), and `SKILL.md` `name`/`description`. Any mismatch **permanently closes** that skill for the run and throws `ToolError`. Transient `source.read()` errors become `ToolError` without closing the skill.

</details>
