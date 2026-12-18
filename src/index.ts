export { scan } from "./engine.ts";
export type { ScanOptions, ScanResult } from "./engine.ts";
export {
  applyBaseline,
  baselineFingerprints,
  filterByBaseline,
  loadBaseline,
  writeBaseline,
} from "./baseline.ts";
export type { BaselineDocument, BaselineFilterResult } from "./baseline.ts";
export { findingFingerprint } from "./fingerprint.ts";
export { applyFixes } from "./fix.ts";
export type { FixResult, FixedFile } from "./fix.ts";
export { explainRule, findRule, listRules } from "./explain.ts";
export { loadConfig, defaultConfig } from "./config.ts";
export type { ResolvedConfig, RuleSetting, ConfigLoadResult } from "./config.ts";
export { ALL_RULES, RULES_BY_ID } from "./rules/index.ts";
export { computeScore, scoreLabel } from "./score.ts";
export { parseUnifiedDiff, getDiffAddedLines } from "./diff.ts";
export { isSuppressed, parseSuppressions } from "./suppressions.ts";
export type { Suppressions } from "./suppressions.ts";
export { isIgnored, matchesPattern, parseGitignore } from "./glob.ts";
export { SEVERITIES, SEVERITY_RANK, isSeverity } from "./types.ts";
export type { Finding, Rule, RuleContext, RuleFinding, RuleFix, Severity, SourceLine } from "./types.ts";
export { VERSION } from "./version.ts";
