import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { ALL_RULES } from "../src/rules/index.ts";
import { computeScore } from "../src/score.ts";
import type { ResolvedConfig } from "../src/config.ts";
import type { ScanResult } from "../src/engine.ts";
import type { Finding, Severity } from "../src/types.ts";

export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export function fixture(...parts: string[]): string {
  return path.join(repoRoot, "fixtures", ...parts);
}

/** Config that enables exactly one rule, so a fixture cannot trip the others. */
export function isolatedConfig(ruleId: string, severity: Severity = "high"): ResolvedConfig {
  const rules: Record<string, Severity | "off"> = {};
  for (const rule of ALL_RULES) rules[rule.id] = rule.id === ruleId ? severity : "off";
  return { ignore: [], rules, minSeverity: "low" };
}

export function fullConfig(overrides: Partial<ResolvedConfig> = {}): ResolvedConfig {
  return { ignore: [], rules: {}, minSeverity: "low", ...overrides };
}

export function makeFinding(overrides: Partial<Finding> = {}): Finding {
  return {
    ruleId: "SLOP004",
    ruleName: "debug-leftover",
    severity: "medium",
    message: "Leftover debug code: console.log-style debug output.",
    file: "src/a.ts",
    line: 3,
    snippet: "console.log(x)",
    fix: "Remove it.",
    ...overrides,
  };
}

export function makeResult(findings: Finding[], extra: Partial<ScanResult> = {}): ScanResult {
  const counts: Record<Severity, number> = { low: 0, medium: 0, high: 0 };
  for (const finding of findings) counts[finding.severity]++;
  const filesScanned = extra.filesScanned ?? 2;
  return {
    root: ".",
    filesScanned,
    findings,
    score: computeScore(findings, filesScanned),
    counts,
    total: findings.length,
    failing: findings.filter((finding) => finding.severity === "high").length,
    suppressed: 0,
    ignored: 0,
    ...extra,
  };
}

export async function makeTempDir(prefix = "slopcheck-"): Promise<string> {
  return mkdtemp(path.join(os.tmpdir(), prefix));
}

export const hasGit = spawnSync("git", ["--version"], { encoding: "utf8" }).status === 0;

export function runGit(directory: string, ...args: string[]) {
  const result = spawnSync("git", ["-C", directory, ...args], { encoding: "utf8" });
  if (result.status !== 0) {
    throw new Error(`git ${args.join(" ")} failed: ${result.stderr || result.status}`);
  }
  return result;
}
