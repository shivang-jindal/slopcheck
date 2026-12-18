import { createHash } from "node:crypto";
import type { Finding } from "./types.ts";

/**
 * Stable identity for a finding that survives line moves and unrelated edits:
 * the rule, the file and the flagged text. The message is deliberately not
 * part of it so reworded hints do not invalidate a baseline.
 */
export function findingFingerprint(finding: Finding): string {
  const basis = [finding.ruleId, finding.file, finding.snippet].join("\u0000");
  return createHash("sha256").update(basis).digest("hex").slice(0, 32);
}
