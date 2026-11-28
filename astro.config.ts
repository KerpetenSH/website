import starlight from "@astrojs/starlight";
import { defineConfig } from "astro/config";
import starlightLinksValidator from "starlight-links-validator";
import { DOC_PAGES, KERPETEN_URL, NPM_URL } from "./src/navigation.ts";

export default defineConfig({
  site: "https://kerpeten.sh",
  integrations: [
    starlight({
      title: "Kerpeten",
      description: "A code review CLI: a reviewer model finds defects in a change, a judge model checks each finding.",
      logo: { src: "./public/favicon.svg", alt: "" },
      favicon: "/favicon.svg",
      social: [
        { icon: "github", label: "GitHub", href: KERPETEN_URL },
        { icon: "npm", label: "npm", href: NPM_URL },
      ],
      sidebar: [...DOC_PAGES],
      editLink: { baseUrl: "https://github.com/KerpetenSH/website/edit/master/" },
      lastUpdated: true,
      customCss: [
        "@fontsource-variable/martian-mono/wdth.css",
        "@fontsource-variable/instrument-sans/index.css",
        "./src/styles/tokens.css",
        "./src/styles/docs.css",
      ],
      disable404Route: true,
      plugins: [starlightLinksValidator()],
    }),
  ],
});
