import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { ScanResult } from "./engine.ts";
import { findingFingerprint } from "./fingerprint.ts";
import { computeScore } from "./score.ts";
import { SEVERITY_RANK, type Finding, type Severity } from "./types.ts";

export interface BaselineDocument {
  version: 1;
  tool: "slopcheck";
  /** Sorted; one entry per suppressed finding, duplicates included. */
  fingerprints: string[];
}

/** Fingerprints for a set of findings, sorted so baseline diffs are stable. */
export function baselineFingerprints(findings: readonly Finding[]): string[] {
  return findings.map(findingFingerprint).sort();
}

export async function loadBaseline(file: string): Promise<string[]> {
  if (!existsSync(file)) {
    throw new Error(`Baseline file not found: ${file}. Create it with --update-baseline.`);
  }

  let raw: unknown;
  try {
    raw = JSON.parse(await readFile(file, "utf8"));
  } catch (error) {
    throw new Error(`Invalid baseline ${file}: ${(error as Error).message}`);
  }
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error(`Invalid baseline ${file}: expected a JSON object.`);
  }
  const document = raw as Record<string, unknown>;
  if (document.version !== 1) {
    throw new Error(`Invalid baseline ${file}: unsupported version ${String(document.version)}.`);
  }
  if (
    !Array.isArray(document.fingerprints) ||
    document.fingerprints.some((item) => typeof item !== "string")
  ) {
    throw new Error(`Invalid baseline ${file}: "fingerprints" must be an array of strings.`);
  }
  return document.fingerprints as string[];
}

/** Write the current findings as a baseline. Returns the number of entries. */
export async function writeBaseline(file: string, findings: readonly Finding[]): Promise<number> {
  const document: BaselineDocument = {
    version: 1,
    tool: "slopcheck",
    fingerprints: baselineFingerprints(findings),
  };
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(document, null, 2)}\n`, "utf8");
  return document.fingerprints.length;
}

export interface BaselineFilterResult {
  kept: Finding[];
  suppressed: number;
}

/**
 * Drop findings whose fingerprint is in the baseline. Entries are consumed one
 * at a time, so two identical findings need two baseline entries: fixing one of
 * them still surfaces the other.
 */
export function filterByBaseline(
  findings: readonly Finding[],
  fingerprints: readonly string[],
): BaselineFilterResult {
  const remaining = new Map<string, number>();
  for (const fingerprint of fingerprints) {
    const count = remaining.get(fingerprint);
    remaining.set(fingerprint, count === undefined ? 1 : count + 1);
  }

  const kept: Finding[] = [];
  let suppressed = 0;
  for (const finding of findings) {
    const fingerprint = findingFingerprint(finding);
    const count = remaining.get(fingerprint);
    if (count !== undefined && count > 0) {
      remaining.set(fingerprint, count - 1);
      suppressed++;
    } else {
      kept.push(finding);
    }
  }
  return { kept, suppressed };
}

/** Apply a baseline and recompute counts, failing total and score. */
export function applyBaseline(
  result: ScanResult,
  fingerprints: readonly string[],
  minSeverity: Severity,
): ScanResult {
  const { kept, suppressed } = filterByBaseline(result.findings, fingerprints);
  const counts: Record<Severity, number> = { low: 0, medium: 0, high: 0 };
  for (const finding of kept) counts[finding.severity]++;
  return {
    ...result,
    findings: kept,
    counts,
    total: kept.length,
    failing: kept.filter(
      (finding) => SEVERITY_RANK[finding.severity] >= SEVERITY_RANK[minSeverity],
    ).length,
    score: computeScore(kept, result.filesScanned),
    suppressed: result.suppressed + suppressed,
  };
}
