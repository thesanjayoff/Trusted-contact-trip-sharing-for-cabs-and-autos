import { runEvaluation, formatReport } from "../src/simulator/evaluate.js";

for (const sensitivity of ["relaxed", "balanced", "careful"] as const) {
  console.log(formatReport(runEvaluation(sensitivity, 40)));
  console.log("");
}
