---
title: Roadmap
description: "What comes next for Kerpeten: parallel reviewers, skills, the backend and plugins."
---

This page lists the features planned for Kerpeten. They are not built yet. The items have no dates, and the details may change as they are built.

| Area | Feature | Depends on |
| --- | --- | --- |
| Review | [Parallel reviewers](#parallel-reviewers) | [Fingerprints](#findings-and-fingerprints) |
| Skills | [Review skills](#review-skills) | |
| Skills | [A standard skill API](#a-standard-skill-api) | |
| Backend | [Findings and fingerprints](#findings-and-fingerprints) | |
| Backend | [Skills per project and group](#skills-per-project-and-group) | [The skill API](#a-standard-skill-api) |
| Extensions | [Plugins](#plugins) | |

## Review

### Parallel reviewers

**Today:** one reviewer reads the change, or only the [new commits](/docs/reviewing/#a-later-run) of a pull request or merge request that was reviewed before. A large pull request can be more than one reviewer can read within its limits.

**Planned:** a change is split into parts, and several reviewers review the parts at the same time. Their findings are then judged as before. This makes large pull requests reviewable.

This comes after [fingerprints](#findings-and-fingerprints). Reviewers that run side by side can find the same defect, and a fingerprint is what tells that two findings are the same one.

## Skills

### Review skills

**Today:** besides the change, the reviewer reads the project's [`REVIEW.md`](/docs/reviewing/#reviewmd), or without one its [rule files](/docs/reviewing/#rule-files) (`AGENTS.md` or `CLAUDE.md`), and [extra context](/docs/reviewing/#extra-context). It also reads the [skills](/docs/skills/) of the repository: a change that breaks a rule of a skill is a finding.

**Planned:** skills from outside the repository, so that a team keeps its rules in one place for all its projects. A skill can then come from two places:

| Source | How it is read |
| --- | --- |
| Local | From a folder in the repository. This works today |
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
