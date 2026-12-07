---
title: Roadmap
description: "What comes next for Kerpeten: remote skills, a standard skill API, the backend and plugins."
---

Planned features with no fixed dates (subject to change). *(Parallel part-based reviewing and local repository skills have shipped; see [Large diffs](/docs/output/#a-large-diff-in-parts) and [Skills](/docs/skills/).)*

| Area | Feature | Status |
| --- | --- | --- |
| Skills | Remote skills & standard skill API | Planned |
| Backend | Findings storage & cross-PR fingerprints | Planned |
| Backend | Project- and group-level skills via skill API | Planned |
| Extensions | Plugins | Planned |

## Skills

- **Remote skills:** Fetch team-wide skills on demand over HTTP alongside local repository skills.
- **Standard skill API:** Common endpoint contract to list skills, fetch skill files, and declare versions.

## Backend & extensions

- **Findings & fingerprints:** Send findings to the [Kerpeten backend](/docs/api/), assign stable fingerprints, and suppress previously dismissed defect patterns across PRs.
- **Project/group skills:** Serve team skills per project or group through the standard skill API.
- **Plugins:** Extend Kerpeten without modifying core code.
