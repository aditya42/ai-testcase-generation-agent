import test from "node:test";
import assert from "node:assert/strict";
import { runAgent } from "../agent/pipeline.js";
import { runAutonomousAgent } from "../agent/autonomousPipeline.js";
import { validateGenerated } from "./sandboxValidator.js";
import { judge } from "./agentJudge.js";
import { analyzeRepository } from "./repositoryAnalyzer.js";
import { analyze } from "./analyzer.js";
import { proposal } from "./proposals.js";

const plan = {
  title: "save",
  layer: "ui",
  priority: "P1",
  riskScore: 50,
  riskReasons: ["data loss"],
  given: ["edited"],
  when: ["save"],
  then: ["persisted"],
} as const;
const artifact = {
  id: "A",
  type: "requirement" as const,
  name: "case.manual.json",
  content: JSON.stringify(plan),
};

test("manual duplicates preserve both source IDs and block automatic approval", async () => {
  const r = await runAutonomousAgent({
    artifacts: [artifact, { ...artifact, id: "B" }],
  });
  assert.equal(r.analysis.scenarios.length, 1);
  assert.deepEqual(
    r.analysis.scenarios[0].evidence.map((e) => e.sourceId),
    ["A", "B"],
  );
  assert.equal(r.executions[0].passed, true);
  assert.equal(r.judges["MAN-001"].verdict, "review");
  assert.equal(r.github.check.conclusion, "neutral");
  assert.equal(r.analysis.quality?.passed, false);
});
test("invalid manual input fails closed", async () => {
  for (const value of [
    { ...plan, then: [" "] },
    { ...plan, generatedCode: "bad" },
  ])
    await assert.rejects(
      runAgent([{ ...artifact, content: JSON.stringify(value) }]),
    );
});
test("model text cannot supply executable steps", async () => {
  const r = await runAgent([{ ...artifact, name: "save" }], {
    name: "fake",
    async reason() {
      return {
        scenarios: [proposal.parse({ ...plan, when: ["\nthrow new Error()"] })],
        coverageGaps: [],
        usage: { model: "fake", promptVersion: "v2", inputTokens: 10 },
      };
    },
  });
  assert.equal(r.usage?.inputTokens, 10);
  assert.doesNotMatch(r.scenarios[0].generatedCode, /throw new Error\(\)/);
  assert.match(r.scenarios[0].generatedCode, /test.skip/);
});
test("provider errors stay private", async () => {
  const r = await runAgent([{ ...artifact, name: "save" }], {
    name: "fake",
    async reason() {
      throw Error("secret");
    },
  });
  assert.doesNotMatch(JSON.stringify(r), /secret/);
  assert.equal(r.quality?.passed, false);
});
test("syntax failure vetoes a high score", () => {
  const s = analyze([{ ...artifact, content: "payment" }]).scenarios[0];
  const result = validateGenerated({ ...s, generatedCode: "const = ;" });
  assert.equal(judge(s, result).verdict, "reject");
});
test("exact manual steps reuse reviewed checkout logic", async () => {
  const source = { ...artifact, name: "payment", content: "payment" };
  const s = analyze([source]).scenarios[1];
  const { given, when, then } = s;
  const r = await runAgent([
    source,
    {
      ...artifact,
      id: "manual",
      content: JSON.stringify({ ...plan, given, when, then }),
    },
  ]);
  assert.equal(r.scenarios[0].generatedCode, s.generatedCode);
});
test("repository references resolve only at analysis time", () => {
  assert.deepEqual(analyzeRepository(".", "HEAD", "HEAD").changedFiles, []);
  assert.throws(
    () => analyzeRepository(".", "missing-ref-9345"),
    /Invalid Git reference/,
  );
});
