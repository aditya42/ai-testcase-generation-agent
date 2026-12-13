import type { SourceArtifact } from "@testgen/core";
import { runAgent } from "./pipeline.js";
import {
  analyzeRepository,
  repoArtifacts,
} from "../services/repositoryAnalyzer.js";
import { validateGenerated } from "../services/sandboxValidator.js";
import { judge } from "../services/agentJudge.js";
import {
  githubCheckPayload,
  githubSummary,
} from "../services/githubReporter.js";
export async function runAutonomousAgent(opts: {
  artifacts: SourceArtifact[];
  repo?: string;
  base?: string;
  head?: string;
}) {
  let artifacts = [...opts.artifacts];
  let repository;
  if (opts.repo) {
    repository = analyzeRepository(opts.repo, opts.base, opts.head);
    artifacts = [...artifacts, ...repoArtifacts(repository)];
  }
  const analysis = await runAgent(artifacts);
  const executions = analysis.scenarios.map((s) => validateGenerated(s));
  const judges = Object.fromEntries(
    analysis.scenarios.map((s) => [
      s.id,
      judge(
        s,
        executions.find((e) => e.scenarioId === s.id)!,
      ),
    ]),
  );
  return {
    analysis,
    repository,
    executions,
    judges,
    github: {
      summary: githubSummary(analysis, executions, judges),
      check: githubCheckPayload(analysis, judges),
    },
  };
}
