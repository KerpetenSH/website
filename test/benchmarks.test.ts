import { expect, test } from "bun:test";
import cases from "../src/data/astra-30.json";
import { astra, candidates, costPerPR, heavy, heavyCostPerPR, judges, kodusHeavy, kodusHeavyCostPerPR, luna, normal, projects, results, saving, sol, tools } from "../src/data/benchmarks.ts";
import { GET } from "../src/pages/benchmarks/results.json.ts";

test("every review has one measurement for each tool and judge", () => {
  expect(cases.length).toBe(30);
  expect(new Set(cases.map((row) => row.id)).size).toBe(30);
  expect(new Set(cases.map((row) => row.head)).size).toBe(30);
  expect(projects).toHaveLength(5);
  for (const project of projects) {
    expect(project.sample).toHaveLength(6);
    const bestKerpeten = Math.max(project.scores[0].f2, project.scores[1].f2);
    for (const other of project.scores.slice(2).filter((s) => s.id !== kodusHeavy.id)) {
      expect(bestKerpeten).toBeGreaterThan(other.f2);
    }
  }
  for (const row of cases) {
    for (const { id } of [...tools, ...judges]) {
      const { matched, comments, usd } = row[id];
      expect(matched).toBeGreaterThanOrEqual(0);
      expect(matched).toBeLessThanOrEqual(Math.min(row.references, comments));
      expect(usd).toBeGreaterThanOrEqual(0);
    }
  }
});

test("pooled matches, comments, F2 and cost agree with the archived 30-PR runs", () => {
  expect(astra.references).toBe(245);
  expect(candidates).toBe(456);
  const totals = [...results, sol, astra].map(({ id, matched, comments, f2, cost }) =>
    [id, matched, comments, f2.toFixed(2), cost.toFixed(2)]);
  expect(totals).toEqual([
    ["kodusHeavy", 163, 270, "65.20", "284.68"],
    ["luna", 173, 368, "64.17", "18.16"],
    ["normal", 137, 186, "58.75", "10.99"],
    ["ocr", 158, 386, "57.83", "45.48"],
    ["kodus", 135, 188, "57.79", "47.72"],
    ["prAgent", 80, 133, "35.94", "4.47"],
    ["sol", 176, 372, "65.09", "34.74"],
    ["astra", 174, 356, "65.12", "77.81"],
  ]);
  expect(kodusHeavy.recall.toFixed(2)).toBe("66.53");
  expect(kodusHeavy.precision.toFixed(2)).toBe("60.37");
  expect(kodusHeavyCostPerPR.toFixed(2)).toBe("9.49");
  expect(normal.recall.toFixed(2)).toBe("55.92");
  expect(normal.precision.toFixed(2)).toBe("73.66");
  expect(costPerPR.toFixed(2)).toBe("0.37");
  expect(heavy.recall.toFixed(2)).toBe("70.61");
  expect(heavy.precision.toFixed(2)).toBe("47.01");
  expect(heavyCostPerPR.toFixed(2)).toBe("0.61");
  expect(astra.recall.toFixed(2)).toBe("71.02");
  expect(astra.precision.toFixed(2)).toBe("48.88");
  expect(saving.toFixed(1)).toBe("76.7");
});

test("the download highlights Luna and preserves the original Astra measurements", async () => {
  const data = await GET().json();
  expect(data.cases).toEqual(cases);
  expect(data.results).toEqual(results);
  expect(data.results[0]).toEqual({ ...kodusHeavy, name: "Kodus (heavy)*" });
  expect(data.results[1]).toEqual({ ...heavy, name: "Kerpeten (heavy)" });
  expect(data.results[2]).toEqual({ ...normal, name: "Kerpeten" });
  for (const project of projects) {
    expect(project.scores[0].matched).toBe(project.sample.reduce((sum, row) => sum + row.normal.matched, 0));
    expect(project.scores[1].matched).toBe(project.sample.reduce((sum, row) => sum + row.luna.matched, 0));
  }
  expect(data.judgeReplay.results).toEqual([astra, sol, luna]);
});
