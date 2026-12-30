/**
 * Writes `public/llms.txt`, `public/llms-full.txt` and one plain Markdown file per docs page under `public/raw/`.
 *
 * The order and the sections come from `DOC_SECTIONS`, the same list the sidebar is built from, and each page's line
 * comes from its frontmatter, so the files cannot drift from the site. A docs page that no section lists is still
 * written, under "Other", so a new page is never missing. A page without a description fails the run.
 *
 * `bun run llms` runs it; `bun run build` and `bun run dev` run it first.
 */
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { DOC_SECTIONS, KERPETEN_URL, KIT_NPM_URL, KIT_URL, NPM_URL, SITE_URL, STUDIO_NPM_URL, STUDIO_URL } from "../src/navigation.ts";

interface Page {
  readonly slug: string;
  readonly title: string;
  readonly description: string;
  readonly body: string;
  readonly pageUrl: string;
  readonly rawUrl: string;
}

interface Section {
  readonly title: string;
  readonly pages: Page[];
}

const ROOT = resolve(import.meta.dir, "..");
const CONTENT = join(ROOT, "src", "content", "docs");
const PUBLIC = join(ROOT, "public");
const RAW = join(PUBLIC, "raw");

const HEADER = `# Kerpeten

> Kerpeten is an open source code review harness. A reviewer model finds defects in a change, and a judge model checks each finding against the code. Kerpeten Studio is its desktop app. harness-kit is the framework it is built on.

- Documentation: ${SITE_URL}/docs/
- Benchmarks: ${SITE_URL}/benchmarks/
- Kerpeten on GitHub: ${KERPETEN_URL}
- Kerpeten Studio on GitHub: ${STUDIO_URL}
- harness-kit on GitHub: ${KIT_URL}
`;

const FOOTER = `## Optional

- [kerpeten on npm](${NPM_URL})
- [kerpeten-studio on npm](${STUDIO_NPM_URL})
- [@kerpetensh/harness-kit on npm](${KIT_NPM_URL})
- [The whole documentation in one file](${SITE_URL}/llms-full.txt)
`;

/** The frontmatter of a page as plain `key: value` pairs, and the Markdown after it. */
function parsePage(path: string): { data: Record<string, string>; body: string } {
  const raw = readFileSync(path, "utf8");
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(raw);

  if (match === null) return { data: {}, body: raw };

  const data: Record<string, string> = {};

  for (const line of (match[1] ?? "").split(/\r?\n/)) {
    const pair = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line);

    if (pair !== null) data[pair[1] ?? ""] = (pair[2] ?? "").trim().replace(/^["']|["']$/g, "");
  }

  return { data, body: raw.slice(match[0].length) };
}

/** The file of the page with the slug `slug`: `<slug>.md`, or `<slug>/index.md`. */
function pageFile(slug: string): string | undefined {
  for (const candidate of [join(CONTENT, `${slug}.md`), join(CONTENT, slug, "index.md")]) {
    if (statSync(candidate, { throwIfNoEntry: false })?.isFile() === true) return candidate;
  }

  return undefined;
}

/** The slug a docs file is served under: its path without `.md` and without a last `index`. */
function slugOf(path: string): string {
  const parts = relative(CONTENT, path).split(sep).join("/").replace(/\.md$/, "").split("/");

  if (parts.at(-1) === "index") parts.pop();

  return parts.join("/");
}

function listFiles(dir: string): string[] {
  const files: string[] = [];

  for (const entry of readdirSync(dir).sort()) {
    const full = join(dir, entry);

    if (statSync(full).isDirectory()) files.push(...listFiles(full));
    else if (entry.endsWith(".md")) files.push(full);
  }

  return files;
}

/** Links inside the site become whole addresses, so the text can be read away from the site. */
function absoluteLinks(body: string): string {
  return body.replace(/\]\((\/[^)\s]*)\)/g, (_, path: string) => `](${SITE_URL}${path})`);
}

function readPage(slug: string, path: string): Page {
  const { data, body } = parsePage(path);

  return {
    slug,
    title: data.title ?? slug,
    description: data.description ?? "",
    body: absoluteLinks(body).trim(),
    pageUrl: `${SITE_URL}/${slug}/`,
    rawUrl: `${SITE_URL}/raw/${slug}.md`,
  };
}

const sections: Section[] = [];
const seen = new Set<string>();

for (const section of DOC_SECTIONS) {
  const pages: Page[] = [];

  for (const slug of section.pages) {
    const path = pageFile(slug);

    if (path === undefined) throw new Error(`the section "${section.label}" lists "${slug}", but there is no such page`);

    seen.add(slug);
    pages.push(readPage(slug, path));
  }

  sections.push({ title: section.label, pages });
}

const others = listFiles(CONTENT)
  .map((path) => ({ path, slug: slugOf(path) }))
  .filter((file) => !seen.has(file.slug))
  .map((file) => readPage(file.slug, file.path));

if (others.length > 0) {
  sections.push({ title: "Other", pages: others });
  console.warn(`  ! not in a section, listed under "Other": ${others.map((page) => page.slug).join(", ")}`);
}

const all = sections.flatMap((section) => section.pages);
const undescribed = all.filter((page) => page.description === "");

if (undescribed.length > 0) {
  console.error(`pages without a description: ${undescribed.map((page) => page.slug).join(", ")}`);
  process.exit(1);
}

const index: string[] = [HEADER];

for (const section of sections) {
  if (section.pages.length === 0) continue;

  index.push(`## ${section.title}\n`);

  for (const page of section.pages) index.push(`- [${page.title}](${page.rawUrl}): ${page.description}`);

  index.push("");
}

index.push(FOOTER);
writeFileSync(join(PUBLIC, "llms.txt"), index.join("\n"));

const full: string[] = [
  HEADER,
  "> This file holds the whole text of every documentation page, one after another.",
  `> For a list of links instead, see ${SITE_URL}/llms.txt`,
  "",
];

rmSync(RAW, { recursive: true, force: true });

for (const section of sections) {
  for (const page of section.pages) {
    const raw = join(RAW, `${page.slug}.md`);

    mkdirSync(dirname(raw), { recursive: true });
    writeFileSync(raw, `# ${page.title}\n\n> ${page.description}\n\n${page.body}\n`);

    full.push("\n---\n", `# ${page.title}`, `Section: ${section.title}`, `Source: ${page.pageUrl}\n`, page.body, "");
  }
}

writeFileSync(join(PUBLIC, "llms-full.txt"), full.join("\n"));

console.log(`llms.txt       ${all.length} pages in ${sections.length} sections`);
console.log(`llms-full.txt  written, with ${all.length} raw pages under public/raw/`);
