---
title: Kerpeten Studio
description: "A desktop app for Kerpeten: browse your open pull requests and merge requests, review one with a click and choose which findings to post."
---

Kerpeten Studio is a desktop app around the [`kerpeten` CLI](/docs/). It lists the open pull requests and merge requests of your projects, runs a review when you ask for one, and posts only the findings you pick. It runs on your machine with your own `gh` and `glab` sign-ins, and its source is on [GitHub](https://github.com/KerpetenSH/kerpeten-studio).

![A finished review in Kerpeten Studio: the findings with their code, score and priority](/studio/review.webp)

## Install

You need [Bun](https://bun.sh) 1.3 or later, `git`, and `gh` (GitHub) or `glab` (GitLab), signed in.

```sh
bun add -g kerpeten kerpeten-studio
kerpeten-studio doctor
kerpeten-studio
```

`doctor` lists the tools Studio found and says what is missing.

| Platform | How Studio opens |
| --- | --- |
| Linux | In its own window, with GTK 3 and WebKitGTK 4.1 (`libgtk-3.so.0`, `libwebkit2gtk-4.1.so.0`). Without them it opens in your browser. |
| macOS (Apple silicon) | In your default browser. Keep the terminal open, and stop Studio with Ctrl+C. |

Reviews need the `kerpeten` CLI, which has no package for [Windows, Intel Macs and Alpine](/docs/#platforms).

## The first review

1. **Add a folder.** In **Projects**, add one repository or the folder that holds all of them. Studio finds the Git repositories in it and their GitHub or GitLab remotes.
2. **Choose the models.** A project with a [`.kerpeten.yml`](/docs/configuration/) is ready. For the others, set the models once in **Studio defaults**. For API keys use **Secrets & CLI**; for a [ChatGPT plan](/docs/chatgpt-plan/) run `kerpeten auth login`.
3. **Run it.** Open **Active MRs** and press **Run review**.

![The open pull requests of a project, two of them reviewed](/studio/pull-requests.webp)

A review in Studio is always a dry run, in a separate copy of the repository. It does not change your working tree and writes nothing to the pull request.

## Post a finding

Each finding shows the code it is about, its [score and priority](/docs/output/#output) and the reason. **Send comment** posts it as it is, and **Customize & send** lets you edit the text first. Nothing is posted until you press one of them.

## Read the change

**Changes** shows the diff, split or unified. Click a line number to comment on it, and mark a file as viewed to keep track of a long change. The marks stay on your machine. **Commits** and **Discussion** show the history and the comments of the pull request.

![The diff of a pull request, before and after](/studio/changes.webp)

| Key | What it does |
| --- | --- |
| `1` to `4` | Projects, Active MRs, Review runs, Studio defaults |
| `/` | Search projects, pull requests or changed files |
| `J` and `K` | Next and previous file |
| `C` | Write a general comment |
| `T` | Dark or light theme |
| `?` | All shortcuts |

## Studio defaults

Studio can hold a `.kerpeten.yml`, a [`REVIEW.md`](/docs/review-guide/), [skills](/docs/skills/) and [MCP servers](/docs/mcp/) of its own. A review uses them where the project has none. What the project defines comes first, and you can change this for each project in its settings.

## Command line

| Command | What it does |
| --- | --- |
| `kerpeten-studio` | Opens Studio |
| `kerpeten-studio --browser` | Opens it in your browser |
| `kerpeten-studio --headless` | Starts the local server only and prints its address |
| `kerpeten-studio doctor` | Checks the tools Studio needs |

`--port <port>` sets the port of the local server, and `--data-dir <path>` the folder for Studio's data. The default folder is `~/.local/share/kerpeten-studio`.
