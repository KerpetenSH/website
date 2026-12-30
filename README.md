# Kerpeten website

The website and the docs of [Kerpeten](https://github.com/KerpetenSH/kerpeten), the open source code review harness, of [Kerpeten Studio](https://github.com/KerpetenSH/kerpeten-studio) and of [harness-kit](https://github.com/KerpetenSH/harness-kit). It is built with [Astro](https://astro.build) and [Starlight](https://starlight.astro.build). The `site` workflow builds it on a pull request and publishes it to GitHub Pages, at `https://kerpeten.sh`, on a push to `master`.

## The rule

A change to Kerpeten that changes what a user sees needs a change to the docs here.

## Run it

You need [Bun](https://bun.sh) 1.4.5 and Node.js 22 or later.

```sh
bun install
bun run dev
```

`bun run build` writes the site to `dist/` and stops on a broken internal link. `bun run preview` serves that folder.

## Where things are

| Address | File |
| --- | --- |
| `/` | `src/pages/index.astro`, the start page. Its visuals include `src/components/ReviewStack.astro` (opening illustration), `BenchmarkSpotlight.astro` (benchmark summary), `ReviewFlow.astro` (how a review runs), `PipelineRuns.astro` (three runs of a pipeline), `StudioShot.astro` (Kerpeten Studio) and `FeatureGrid.astro` in the same folder, and `SetupSteps.astro` shows the three steps of a pipeline setup |
| `/benchmarks/` | `src/pages/benchmarks.astro`, the benchmark report and 30-PR breakdown backed by `src/data/benchmarks.ts` and `src/styles/benchmarks.css` |
| `/docs/` | `src/content/docs/docs/index.md`, the Getting started page |
| `/docs/<name>/` | `src/content/docs/docs/<name>.md`, or `<name>/index.md` |
| `/llms.txt`, `/llms-full.txt`, `/raw/...` | Written by `scripts/generate-llms.ts` before every build; not in git |

The docs have five sections: Kerpeten, CI/CD, Studio, harness-kit and API. `DOC_SECTIONS` in `src/navigation.ts` lists the pages of each one in order. The sidebar, the links of the start page and `llms.txt` are all built from that list. The top navigation calls the Kerpeten section Docs.

The look is in four files: `src/styles/tokens.css` (the colors and the two fonts, for both themes), `src/styles/backdrop.css` (the grain and the glow behind every page), `src/styles/landing.css` (the start page) and `src/styles/docs.css` (the docs).

The fonts are Hanken Grotesk for text and headings and Commit Mono for code, both from Fontsource. Headings use the text font.

The homepage opens with an inline SVG showing the diff, reviewer and judge. Behind the closing install command, a sheet of code recedes into the distance with some lines marked in orange. `src/components/CodeField.astro` draws it on a canvas with its own script and no library. It takes its colors from `tokens.css`, stops when it is off screen, and stands still with `prefers-reduced-motion`.

## Change or add a docs page

A docs page is a Markdown file with a `title` and a `description`. Both are needed: `llms.txt` takes its line for the page from the description, and the build stops when one is missing.

```md
---
title: Reviewing
description: "What is reviewed, extra context, rule files, the judge and the output."
---

The text of the page. It has no `# ` heading of its own: the title is shown as the heading.
```

- Link to another page with its address, such as `[Configuration](/docs/configuration/#limits)`. The build stops when the page or the heading is not there.
- Link to a file of Kerpeten with its full address, such as `https://github.com/KerpetenSH/kerpeten/blob/master/RELEASING.md`.
- For a new page, add the file, then add its address without the slashes at the ends, such as `"docs/ci/gitlab-ci"`, to its section in `DOC_SECTIONS`.
- The start page and the Getting started page repeat some facts: the install command, the providers, the steps of a review, the status note. Change both when one of these changes.

## Animations

Write an animation in one line with its name, such as `animation: mark-sweep 650ms ease-out both`. A line without a name, with the name set by another rule, is turned into `animation: none` by the build, and the animation then shows in `bun run dev` only.

## License

MIT, see [LICENSE](LICENSE).
