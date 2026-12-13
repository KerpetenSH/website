import cases from "../../data/astra-30.json";
import { astra, sol, luna, results, revision } from "../../data/benchmarks.ts";

export function GET() {
  return Response.json({
    date: "2026-12-13",
    dataset: "CodeReviewBench v3 light-30-gold-v9",
    revision,
    run: "Kerpeten self-evaluation on 42b6fd2. One complete GPT-6.3 Astra review per tool per PR.",
    scorer: "GPT-6.2 Sol medium, blind matching. F2 = 500 * matched / (4 * references + comments).",
    cost: "Estimated USD using the pinned token price list, excluding external matching. Sol 6.1 rates proxy Sol 6.2.",
    results,
    judgeReplay: { protocol: "Fixed Astra candidates, Astra final pass. The kerpeten field is the original all-Astra run.", results: [astra, sol, luna] },
    cases,
  });
}
