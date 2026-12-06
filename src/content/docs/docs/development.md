---
title: Development
description: "How to work on the Kerpeten CLI: run it from source, run the checks, build it and add a changeset."
---

This page is for work on the Kerpeten CLI itself, in the [KerpetenSH/kerpeten](https://github.com/KerpetenSH/kerpeten) repository. You need [Bun](https://bun.sh) 1.4.5. Install the dependencies once, in a clone of that repository:

```sh
bun install
```

## From source

`scripts/kerpeten.ts` runs the CLI from source, without a build, from any directory:

```sh
bun /path/to/kerpeten/scripts/kerpeten.ts review --dry-run
```

Do not start `src/cli/main.ts` directly from another directory. Bun takes the decorator dialect from the `tsconfig.json` of the working directory, and the CLI needs the `experimentalDecorators` setting of the Kerpeten repository's. The launcher passes it with `--tsconfig-override`; the binary has it compiled in.

## Checks and builds

```sh
bun run check
bun run build -- --target linux-x64
```

- `check` runs the linter, the type check, the tests, `no-comments`, `blank-lines` and the source layout rules.
- `no-comments` refuses a comment in the code other than a `/** */` doc comment. `blank-lines` asks for an empty line before `return` and `throw`, around a statement of several lines, between statements of different kinds, and between class members other than one-line fields. `bun run format` adds the missing empty lines.
- `build` writes a standalone binary to `dist/`, which runs from any directory. The targets are `linux-x64`, `linux-arm64` and `darwin-arm64`.
- `bun run npm-packages` writes the npm packages to `dist/npm/`: the `kerpeten` package with the launcher, and one `@kerpetensh/kerpeten-<target>` package with the binary of each target.
- `bun run npm-smoke` installs them with npm into an empty directory and runs the installed command.

[The release workflow](https://github.com/KerpetenSH/kerpeten/blob/master/.github/workflows/release.yml) publishes a version to npm from changesets.

## The kit

Kerpeten is built on [harness-kit](/docs/harness-kit/), the npm package [`@kerpetensh/harness-kit`](https://www.npmjs.com/package/@kerpetensh/harness-kit). Its code and its tests are in their own repository, [KerpetenSH/harness-kit](https://github.com/KerpetenSH/harness-kit). The Kerpeten repository holds no copy.

The version in `package.json` is exact. A new version of the kit comes in with a pull request that raises it.

Code imports the kit only through its two entry points:

```ts
import { Capability, FlowStepBase } from "@kerpetensh/harness-kit";
import { AnthropicAdapter } from "@kerpetensh/harness-kit/ai-sdk";
```

`check` refuses a copy of the kit in the repository and an import by a path into the package.

Kerpeten (`0.11.0`) uses `@kerpetensh/harness-kit` `0.7.0` and requires `0.7.0` or later. It uses stdin piping for `gh` and `glab` (added in `0.2.0`), `Notebook` and `runWithNotes` for reviewer and judge outputs (`0.6.0`), and `SkillLibrary` for reading repository skills (`0.7.0`).

## Tests and the platform

Tests never write to a real platform.

- `test/capability/platform/FakeGitHub.ts` is a GitHub in one file, behind a fake `gh`. `fakeGitHub(dir)` in `platform-utils.ts` sets it up.
- `test/capability/platform/FakeGitLab.ts` is the same for GitLab, behind a fake `glab`. `fakeGitLab(dir)` sets it up.
- It keeps what is written, so a test can run a command twice against it.
- The comments are written by the capabilities `github-comment-writer` and `gitlab-comment-writer`, which `kerpeten capabilities` lists. They declare no permission, so no tool of a model can take them. `github-platform` and `gitlab-platform` only read.

## Changesets

A pull request that changes what a user of `kerpeten` gets adds a changeset. That is a small file under `.changeset/` that names the bump (`patch`, `minor` or `major`) and describes the change.

- `bun run changeset` writes it from a few questions.
- [.changeset/README.md](https://github.com/KerpetenSH/kerpeten/blob/master/.changeset/README.md) shows how to write it by hand.
- The version in `package.json` is never edited by hand. The `release` workflow raises it from these files.

## Docs

These docs are in the [KerpetenSH/website](https://github.com/KerpetenSH/website) repository. A change to Kerpeten that changes what a user sees needs a change to the docs there.
