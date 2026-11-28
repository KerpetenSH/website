import { type BundledLanguage, codeToTokens } from "shiki";

export interface HighlightToken {
  readonly content: string;
  readonly style: string;
}

/**
 * The lines of `code` as colored tokens, in the two themes the docs use. A token carries its light color as `--tl` and
 * its dark color as `--td`; the `.tok` rule in `landing.css` picks the one of the page's theme.
 */
export async function highlightLines(code: string, lang: BundledLanguage): Promise<HighlightToken[][]> {
  const highlighted = await codeToTokens(code, {
    lang,
    themes: { light: "github-light-default", dark: "github-dark-default" },
  });

  return highlighted.tokens.map((line) =>
    line.map((token) => ({
      content: token.content,
      style: `--tl:${token.htmlStyle?.color ?? "inherit"};--td:${token.htmlStyle?.["--shiki-dark"] ?? "inherit"}`,
    })),
  );
}
