---
title: Roadmap
description: "What comes next for Kerpeten: incremental review, skills, the backend, parallel reviewers and plugins."
---

This page lists the features planned for Kerpeten. They are not built yet. The items have no dates, and the details may change as they are built.

| Area | Feature | Depends on |
| --- | --- | --- |
| Review | [Incremental review](#incremental-review) | |
| Review | [Parallel reviewers](#parallel-reviewers) | [Fingerprints](#findings-and-fingerprints) |
| Skills | [Review skills](#review-skills) | |
| Skills | [A standard skill API](#a-standard-skill-api) | |
| Backend | [Findings and fingerprints](#findings-and-fingerprints) | |
| Backend | [Skills per project and group](#skills-per-project-and-group) | [The skill API](#a-standard-skill-api) |
| Extensions | [Plugins](#plugins) | |

## Review

### Incremental review

**Today:** every run reviews the whole change. When a new commit is pushed to a pull request, the review starts again from the base, and the commits that were already reviewed are reviewed again.

**Planned:** the first run reviews the whole pull request or merge request. A later run reviews only what changed since the last reviewed commit. This makes a review on every push faster and cheaper, and it keeps the findings of earlier runs from coming back.

### Parallel reviewers

**Today:** one reviewer reads the whole change. A large pull request can be more than one reviewer can read within its limits.

**Planned:** a change is split into parts, and several reviewers review the parts at the same time. Their findings are then judged as before. This makes large pull requests reviewable.

This comes after [fingerprints](#findings-and-fingerprints). Reviewers that run side by side can find the same defect, and a fingerprint is what tells that two findings are the same one.

## Skills

### Review skills

**Today:** besides the change, the reviewer reads [rule files](/docs/reviewing/#rule-files) (`AGENTS.md` or `CLAUDE.md`) and [extra context](/docs/reviewing/#extra-context). It reads no skills.

**Planned:** Kerpeten reads review skills: instructions that teach the reviewer how to review a kind of code, a framework or the rules of a team. A skill can come from two places:

| Source | How it is read |
| --- | --- |
| Local | From a folder in the repository or on the machine |
| Remote | On demand, over the internet, from a server that speaks the [skill API](#a-standard-skill-api) |

Skills can be added to a project without a change to Kerpeten.

### A standard skill API

To read a skill from a server, Kerpeten needs one way to ask for it. A standard API will define:

- how a client lists the skills a server offers,
- how it fetches one skill and its files,
- how a skill names its version.

Any server that implements the API can serve skills to Kerpeten, the [Kerpeten backend](#skills-per-project-and-group) among them.

## Backend

The backend is a server for teams. It keeps what Kerpeten finds across reviews and repositories. See also [API](/docs/api/).

### Findings and fingerprints

**Planned:** Kerpeten sends the findings of each review to the backend. The backend gives every finding a fingerprint, so that the same finding is known when it comes back, in a later run or in another pull request.

With fingerprints, the backend can filter out the kinds of comments a team does not want. A finding the team has marked as unwanted is not written again.

### Skills per project and group

**Planned:** the backend serves review skills through the [skill API](#a-standard-skill-api). Skills are set per project and per group of projects. So a team or a project has its code reviewed with its own review skills, and every repository in a group gets the same ones.

## Extensions

### Plugins

**Planned:** plugin support, so that Kerpeten can be extended without a change to Kerpeten itself.
