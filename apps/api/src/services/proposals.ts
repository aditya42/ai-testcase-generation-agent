import { z } from "zod";
import type { Scenario } from "@testgen/core";

const line = z.string().trim().min(1).max(500);
const steps = z.array(line).min(1).max(30);
export const proposal = z
  .object({
    title: line,
    layer: z.enum(["ui", "api"]),
    priority: z.enum(["P0", "P1", "P2"]),
    riskScore: z.number().min(0).max(100),
    riskReasons: steps,
    given: steps,
    when: steps,
    then: steps,
  })
  .strict();
export const batch = z
  .object({
    coverageGaps: z.array(line).max(30),
    scenarios: z.array(proposal).min(1).max(12),
  })
  .strict();
type Plan = z.infer<typeof proposal>;

export function key(s: Plan) {
  return JSON.stringify([s.layer, s.given, s.when, s.then]);
}

// Only reviewed bindings may contribute executable source.
export function codeFor(s: Plan, templates: Scenario[] = []) {
  const match = templates.find(
    (t) => t.id.startsWith("SCN-PAY-") && key(t) === key(s),
  );
  if (match) return match.generatedCode;
  return (
    "import { test } from '@playwright/test';\n" +
    "test.skip(" +
    JSON.stringify(s.title) +
    ", async () => { throw new Error('Review required'); });\n"
  );
}
