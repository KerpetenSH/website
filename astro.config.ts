import starlight from "@astrojs/starlight";
import { defineConfig } from "astro/config";
import starlightLinksValidator from "starlight-links-validator";
import { BENCHMARKS_URL, DOC_SECTIONS, KERPETEN_URL, NPM_URL, SITE_URL } from "./src/navigation.ts";

export default defineConfig({
  site: SITE_URL,
  integrations: [
    starlight({
      title: "kerpeten",
      description:
        "Kerpeten is an open source code review harness: a reviewer model finds defects in a change, a judge model checks each finding.",
      logo: { src: "./public/favicon.svg", alt: "" },
      favicon: "/favicon.svg",
      social: [
        { icon: "github", label: "GitHub", href: KERPETEN_URL },
        { icon: "npm", label: "npm", href: NPM_URL },
      ],
      sidebar: [
        ...DOC_SECTIONS.map((section) => ({
          label: section.label,
          items: section.pages.map((slug) =>
            section.soon === true ? { slug, badge: { text: "soon", variant: "default" as const } } : slug,
          ),
        })),
        { label: "Benchmarks", link: BENCHMARKS_URL },
      ],
      editLink: { baseUrl: "https://github.com/KerpetenSH/website/edit/master/" },
      lastUpdated: true,
      customCss: [
        "@fontsource-variable/hanken-grotesk/index.css",
        "@fontsource/commit-mono/400.css",
        "@fontsource/commit-mono/700.css",
        "./src/styles/tokens.css",
        "./src/styles/backdrop.css",
        "./src/styles/docs.css",
      ],
      expressiveCode: {
        themes: ["github-dark-default", "github-light-default"],
        defaultProps: { overridesByLang: { "sh,bash,shell,shellscript": { frame: "none" } } },
        styleOverrides: {
          borderRadius: "6px",
          codeFontFamily: "var(--k-font-mono)",
          codeFontSize: "0.84rem",
          frames: { frameBoxShadowCssValue: "none", terminalTitlebarDotsOpacity: "0" },
        },
      },
      disable404Route: true,
      plugins: [starlightLinksValidator()],
    }),
  ],
});
