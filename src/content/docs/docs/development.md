---
title: Development
description: "How to work on the Kerpeten CLI: run it from source, run the checks, build it and add a changeset."
---

Work on the CLI happens in [KerpetenSH/kerpeten](https://github.com/KerpetenSH/kerpeten) using [Bun](https://bun.sh) `1.4.5`:

```sh
bun install
```

## Run from source

Use `scripts/kerpeten.ts` so Bun applies the repository's `experimentalDecorators` `tsconfig.json` from any working directory:

```sh
bun /path/to/kerpeten/scripts/kerpeten.ts review --dry-run
```

## Checks and builds

```sh
bun run check
bun run build -- --target linux-x64
```

- **`check`:** Runs lint, typecheck, tests, `no-comments` (only `/** */` doc comments allowed), `blank-lines` (`bun run format` fixes spacing), and layout rules.
- **`build` / `npm-packages` / `npm-smoke`:** Compiles standalone binaries (`linux-x64`, `linux-arm64`, `darwin-arm64`) and verifies npm launcher packaging. Releases publish via [release.yml](https://github.com/KerpetenSH/kerpeten/blob/master/.github/workflows/release.yml) from `.changeset/` files (`bun run changeset`).

## `@kerpetensh/harness-kit` dependency

Kerpeten (`0.11.0`) depends on the published [`@kerpetensh/harness-kit`](https://www.npmjs.com/package/@kerpetensh/harness-kit) (`0.7.0`, source in [KerpetenSH/harness-kit](https://github.com/KerpetenSH/harness-kit)). Imports are restricted to `@kerpetensh/harness-kit` and `@kerpetensh/harness-kit/ai-sdk`.

## Tests and platform fakes

Tests never touch real GitHub/GitLab APIs: `FakeGitHub.ts` and `FakeGitLab.ts` simulate `gh` / `glab`. Comment-writing capabilities (`github-comment-writer`, `gitlab-comment-writer`) declare no permission so model tools can never invoke them.

## Docs

Website docs live in [KerpetenSH/website](https://github.com/KerpetenSH/website). Any user-facing CLI change requires a matching docs update.
