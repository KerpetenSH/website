export interface DocSection {
  readonly label: string;
  readonly summary: string;
  readonly pages: readonly string[];
  readonly soon?: boolean;
}

export const DOC_SECTIONS: readonly DocSection[] = [
  {
    label: "Kerpeten",
    summary:
      "The command line tool. It reviews your branch, or a pull request or merge request, and prints the findings. On a GitHub pull request or a GitLab merge request it writes them as comments.",
    pages: [
      "docs",
      "docs/reviewing",
      "docs/comments",
      "docs/review-guide",
      "docs/extra-reviews",
      "docs/output",
      "docs/skills",
      "docs/mcp",
      "docs/configuration",
      "docs/telemetry",
      "docs/chatgpt-plan",
      "docs/development",
      "docs/roadmap",
    ],
  },
  {
    label: "CI/CD",
    summary: "Run the review in a pipeline for every pull request or merge request.",
    pages: ["docs/ci", "docs/ci/github-actions", "docs/ci/gitlab-ci"],
  },
  {
    label: "Studio",
    summary:
      "A desktop app for Kerpeten. It lists your open pull requests and merge requests, reviews one with a click and posts the findings you pick.",
    pages: ["docs/studio"],
  },
  {
    label: "harness-kit",
    summary:
      "A TypeScript IoC framework for Bun to build permission-gated, budgeted LLM harnesses, workflows and CLIs.",
    pages: [
      "docs/harness-kit",
      "docs/harness-kit/first-program",
      "docs/harness-kit/components",
      "docs/harness-kit/runs",
      "docs/harness-kit/workflows",
      "docs/harness-kit/harnesses",
      "docs/harness-kit/sessions",
      "docs/harness-kit/pools",
      "docs/harness-kit/skills",
      "docs/harness-kit/plugins",
      "docs/harness-kit/models",
      "docs/harness-kit/processes",
      "docs/harness-kit/testing",
    ],
  },
  {
    label: "API",
    summary: "The backend for teams. It is not open yet.",
    pages: ["docs/api"],
    soon: true,
  },
];

export const DOC_PAGES: readonly string[] = DOC_SECTIONS.flatMap((section) => section.pages);

export const SITE_URL = "https://kerpeten.sh";

export const BENCHMARKS_URL = "/benchmarks/";

export const BENCHMARK_SOURCE_URL = "https://github.com/kodustech/codereviewbench";

export const KERPETEN_URL = "https://github.com/KerpetenSH/kerpeten";

export const KIT_URL = "https://github.com/KerpetenSH/harness-kit";

export const STUDIO_URL = "https://github.com/KerpetenSH/kerpeten-studio";

export const NPM_URL = "https://www.npmjs.com/package/kerpeten";

export const STUDIO_NPM_URL = "https://www.npmjs.com/package/kerpeten-studio";

export const KIT_NPM_URL = "https://www.npmjs.com/package/@kerpetensh/harness-kit";
