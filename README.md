# Kerpeten website

The website and the docs of [Kerpeten](https://github.com/KerpetenSH/kerpeten), the code review CLI. It is built with [Astro](https://astro.build) and [Starlight](https://starlight.astro.build). The `site` workflow builds it on a pull request and publishes it to GitHub Pages, at `https://kerpeten.sh`, on a push to `master`.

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
| `/` | `src/pages/index.astro`, the landing page; its sample output is `src/data/review-sample.txt` |
| `/docs/` | `src/content/docs/docs/index.md`, the Getting started page |
| `/docs/<name>/` | `src/content/docs/docs/<name>.md` |

The order of the pages in the sidebar is `DOC_PAGES` in `src/navigation.ts`.

## Change or add a docs page

A docs page is a Markdown file with a `title` and a `description`:

```md
---
title: Reviewing
description: "What is reviewed, extra context, rule files, the judge and the output."
---

The text of the page. It has no `# ` heading of its own: the title is shown as the heading.
```

- Link to another page with its address, such as `[Configuration](/docs/configuration/#limits)`. The build stops when the page or the heading is not there.
- Link to a file of Kerpeten with its full address, such as `https://github.com/KerpetenSH/kerpeten/blob/master/RELEASING.md`.
- For a new page, add the file, then add `"docs/<name>"` to `DOC_PAGES` in `src/navigation.ts`.
- The landing page and the Getting started page repeat some facts: the install commands, the providers, the steps of a review, the status note. Change both when one of these changes.

## License

MIT, see [LICENSE](LICENSE).
