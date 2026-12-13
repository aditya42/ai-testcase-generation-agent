import type { AnalysisResult } from "@testgen/core";
import type { ExecutionResult } from "./sandboxValidator.js";
import type { JudgeResult } from "./agentJudge.js";
export function githubSummary(
  result: AnalysisResult,
  execs: ExecutionResult[],
  judges: Record<string, JudgeResult>,
) {
  const approved = Object.values(judges).filter(
    (x) => x.verdict === "approve",
  ).length;
  return `# AI Quality Engineering Check\n\n**Run:** ${result.runId}  \n**Risk:** ${result.riskScore}/100  \n**Provider:** ${result.provider}  \n**Scenarios:** ${result.scenarios.length}  \n**Judge-approved:** ${approved}/${result.scenarios.length}\n\n## Proposed tests\n${result.scenarios.map((s) => `- **${s.id} ${s.title}** — ${judges[s.id]?.verdict ?? "review"} (${judges[s.id]?.score ?? 0}/100), syntax ${execs.find((e) => e.scenarioId === s.id)?.passed ? "pass" : "fail"}`).join("\n")}\n\n> Generated tests are proposals. Human approval is required before merge.\n`;
}
export function githubCheckPayload(
  result: AnalysisResult,
  judges: Record<string, JudgeResult>,
) {
  const bad =
    !result.scenarios.length ||
    result.scenarios.some((s) => !judges[s.id]) ||
    Object.values(judges).some((j) => j.verdict !== "approve");
  return {
    name: "AI Test Generation",
    head_sha: process.env.GITHUB_SHA || "",
    status: "completed",
    conclusion: bad ? "neutral" : "success",
    output: {
      title: `AI test proposals: ${result.scenarios.length}`,
      summary: `Risk ${result.riskScore}/100. ${Object.values(judges).filter((j) => j.verdict === "approve").length} proposals passed the autonomous judge. Human review remains required.`,
    },
  };
}
