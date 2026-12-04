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
      "docs/skills",
      "docs/configuration",
      "docs/chatgpt-plan",
      "docs/judge-measurement",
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
    label: "harness-kit",
    summary: "The framework Kerpeten is built on, as its own npm package. Use it to build your own model harness or CLI.",
    pages: [
      "docs/harness-kit",
      "docs/harness-kit/first-program",
      "docs/harness-kit/components",
      "docs/harness-kit/runs",
      "docs/harness-kit/workflows",
      "docs/harness-kit/harnesses",
      "docs/harness-kit/skills",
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

export const KERPETEN_URL = "https://github.com/KerpetenSH/kerpeten";

export const KIT_URL = "https://github.com/KerpetenSH/harness-kit";

export const NPM_URL = "https://www.npmjs.com/package/kerpeten";

export const KIT_NPM_URL = "https://www.npmjs.com/package/@kerpetensh/harness-kit";
