import { spawnSync } from "node:child_process";
import type { Scenario } from "@testgen/core";
export interface ExecutionResult {
  scenarioId: string;
  passed: boolean;
  attempts: number;
  command: string;
  output: string;
  repaired: boolean;
}

// Parse the exact emitted JavaScript-compatible spec. Never execute proposal text.
export function validateGenerated(s: Scenario): ExecutionResult {
  const result = spawnSync(
    process.execPath,
    ["--input-type=module", "--check"],
    {
      input: s.generatedCode,
      encoding: "utf8",
      timeout: 5000,
      maxBuffer: 65536,
      env: {},
      killSignal: "SIGKILL",
    },
  );
  const passed = result.status === 0 && !result.error;
  return {
    scenarioId: s.id,
    passed,
    attempts: 1,
    command: "node --input-type=module --check",
    output: passed
      ? "syntax accepted"
      : result.error
        ? "validator unavailable"
        : "syntax rejected",
    repaired: false,
  };
}
