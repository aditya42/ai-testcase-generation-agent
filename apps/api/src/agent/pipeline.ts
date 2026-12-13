import crypto from "node:crypto";
import type { AnalysisResult, Scenario, SourceArtifact } from "@testgen/core";
import { analyze } from "../services/analyzer.js";
import { analyzeChanges } from "../services/changeAnalyzer.js";
import { retrieve } from "../services/retriever.js";
import { validateAll, validateScenario } from "../services/qualityGates.js";
import { batch, codeFor, key } from "../services/proposals.js";
import {
  OpenAIReasoner,
  type Reasoner,
  type ReasoningOutput,
} from "../providers/llm.js";

export async function runAgent(
  artifacts: SourceArtifact[],
  reasoner?: Reasoner | null,
): Promise<AnalysisResult> {
  const impact = analyzeChanges(artifacts);
  const query =
    [
      ...impact.components,
      ...impact.endpoints,
      ...impact.symbols,
      ...impact.riskSignals,
    ].join(" ") || artifacts.map((a) => a.name).join(" ");
  const evidence = retrieve(artifacts, query);
  const base = analyze(artifacts);
  let provider = "deterministic";
  let out: ReasoningOutput | null = null;
  const manual = artifacts.filter(
    (a) => a.type === "requirement" && a.name.endsWith(".manual.json"),
  );
  if (manual.length) {
    provider = "manual";
    out = batch.parse({
      coverageGaps: [],
      scenarios: manual.map((a) => JSON.parse(a.content)),
    });
  } else if (
    reasoner ||
    (reasoner === undefined && process.env.OPENAI_API_KEY)
  ) {
    try {
      const client = reasoner ?? new OpenAIReasoner();
      const result = await client.reason({ artifacts, impact, evidence });
      if (result) {
        out = {
          ...batch.parse({
            scenarios: result.scenarios,
            coverageGaps: result.coverageGaps,
          }),
          usage: result.usage,
        };
        provider = client.name;
      }
    } catch {
      provider = "deterministic (provider unavailable or invalid output)";
    }
  }
  const candidates: Scenario[] = out
    ? out.scenarios.map((plan, i) => ({
        ...plan,
        id: (manual.length ? "MAN-" : "AI-") + String(i + 1).padStart(3, "0"),
        evidence: manual.length
          ? [
              {
                sourceId: manual[i].id,
                sourceType: manual[i].type,
                excerpt: plan.title,
              },
            ]
          : evidence.filter((e) => e.relevance).slice(0, 4),
        generatedCode: codeFor(plan, base.scenarios),
      }))
    : base.scenarios.map((s) => ({
        ...s,
        confidence: 0.72,
        generatedCode: s.id === "SCN-GEN-001" ? codeFor(s) : s.generatedCode,
      }));
  const unique = new Map<string, Scenario>();
  for (const s of candidates) {
    const previous = unique.get(key(s));
    if (previous) {
      previous.evidence.push(
        ...s.evidence.filter(
          (e) => !previous.evidence.some((p) => p.sourceId === e.sourceId),
        ),
      );
      previous.riskScore = Math.max(previous.riskScore, s.riskScore);
      if (s.priority < previous.priority) previous.priority = s.priority;
    } else unique.set(key(s), s);
  }
  const scenarios = [...unique.values()];
  for (const s of scenarios) s.validation = validateScenario(s, artifacts);
  return {
    ...base,
    scenarios,
    runId: crypto.randomUUID(),
    riskScore: Math.max(...scenarios.map((s) => s.riskScore)),
    coverageGaps: out?.coverageGaps ?? base.coverageGaps,
    summary:
      scenarios.length +
      " unique proposals from " +
      artifacts.length +
      " artifacts.",
    changedComponents: impact.components.length
      ? impact.components
      : base.changedComponents,
    changeImpact: impact,
    retrieval: { query, evidence },
    quality: validateAll(scenarios, artifacts),
    provider,
    usage: out?.usage,
  };
}
