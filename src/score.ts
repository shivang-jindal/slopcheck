import type { Finding, Severity } from "./types.ts";

/** Heuristic weight per finding severity. Higher = sloppier. */
export const SEVERITY_WEIGHTS: Record<Severity, number> = {
  low: 0.5,
  medium: 2,
  high: 5,
};

/**
 * 0-100 slop score (0 is clean). It grows with severity-weighted findings and
 * is dampened by the number of files scanned, so a single high finding in a
 * small repo does not read like a catastrophe. It is a signal, not a grade.
 */
export function computeScore(findings: readonly Finding[], filesScanned: number): number {
  if (findings.length === 0) return 0;
  const weighted = findings.reduce((sum, finding) => sum + SEVERITY_WEIGHTS[finding.severity], 0);
  const normalizer = 15 + Math.max(0, filesScanned);
  return Math.min(100, Math.round((100 * weighted) / (weighted + normalizer)));
}

export function scoreLabel(score: number): string {
  if (score === 0) return "clean";
  if (score <= 10) return "low";
  if (score <= 30) return "moderate";
  if (score <= 60) return "sloppy";
  return "severe";
}
