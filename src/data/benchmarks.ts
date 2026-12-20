import cases from "./astra-30.json";

export const tools = [
  { id: "normal", name: "Kerpeten" },
  { id: "luna", name: "Kerpeten (heavy)" },
  { id: "ocr", name: "Open Code Review" },
  { id: "kodus", name: "Kodus" },
  { id: "kodusHeavy", name: "Kodus (heavy)*" },
  { id: "prAgent", name: "PR-Agent" },
] as const;

export const judges = [
  { id: "astra", name: "GPT-6.3 Astra" },
  { id: "sol", name: "GPT-6.2 Sol" },
  { id: "luna", name: "GPT-6 Luna Max" },
] as const;

type Run = (typeof tools | typeof judges)[number];

export function score(run: Run, sample = cases) {
  let matched = 0;
  let comments = 0;
  let cost = 0;
  let references = 0;
  for (const row of sample) {
    const result = row[run.id];
    references += row.references;
    matched += result.matched;
    comments += result.comments;
    cost += result.usd;
  }
  return {
    ...run, matched, comments, cost, references,
    recall: 100 * matched / references,
    precision: 100 * matched / comments,
    f2: 500 * matched / (4 * references + comments),
  };
}

export const results = tools.map((tool) => score(tool)).sort((a, b) => b.f2 - a.f2);
export const [astra, sol, luna] = judges.map((judge) => score(judge));
export const normal = score(tools[0]);
export const heavy = score(tools[1]);
export const kodusHeavy = score(tools[4]);
export const projects = [...new Set(cases.map((row) => row.project))].map((name) => {
  const sample = cases.filter((row) => row.project === name);
  return { name, sample, scores: tools.map((tool) => score(tool, sample)) };
});
export const count = cases.length;
export const costPerPR = normal.cost / count;
export const heavyCostPerPR = heavy.cost / count;
export const kodusHeavyCostPerPR = kodusHeavy.cost / count;
export const candidates = cases.reduce((sum, row) => sum + row.candidates, 0);
export const saving = 100 * (1 - luna.cost / astra.cost);
export const revision = "69b24c1ceacbd5d222116c18474f2d93747fa0a4";
