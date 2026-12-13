import type { Scenario } from "@testgen/core";
import type { ExecutionResult } from "./sandboxValidator.js";
export interface JudgeResult {
  score: number;
  verdict: "approve" | "review" | "reject";
  reasons: string[];
  coverageSignal: number;
  mutationSignal: number;
}
export function judge(s: Scenario, e: ExecutionResult): JudgeResult {
  const reasons: string[] = [];
  let score = 0;
  if (s.evidence.length) {
    score += 25;
    reasons.push("traceable evidence");
  }
  if (s.then.length) {
    score += 20;
    reasons.push("explicit assertions");
  }
  if (s.riskReasons.length >= 2) {
    score += 15;
    reasons.push("multi-signal risk rationale");
  }
  if (e.passed) {
    score += 25;
    reasons.push("sandbox syntax validation passed");
  }
  if (!s.duplicateOf) {
    score += 15;
    reasons.push("not classified as duplicate");
  }
  const coverageSignal = Math.min(
    100,
    s.evidence.length * 20 + s.then.length * 15,
  );
  const mutationSignal = Math.min(100, s.when.length * 20 + s.then.length * 20);
  const invalid =
    !e.passed ||
    !s.evidence.length ||
    s.validation?.some((f) => f.severity === "error" && f.gate !== "mapping");
  const review =
    s.duplicateOf ||
    e.repaired ||
    s.validation?.some((f) => f.gate === "duplicate") ||
    s.generatedCode.includes("test.skip(");
  if (invalid) reasons.push("failed mandatory validation");
  if (review) reasons.push("manual review required");
  return {
    score,
    verdict: invalid
      ? "reject"
      : review
        ? "review"
        : score >= 80
          ? "approve"
          : score >= 60
            ? "review"
            : "reject",
    reasons,
    coverageSignal,
    mutationSignal,
  };
}
