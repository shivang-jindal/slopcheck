export const SEVERITIES = ["low", "medium", "high"] as const;

export type Severity = (typeof SEVERITIES)[number];

export const SEVERITY_RANK: Record<Severity, number> = {
  low: 0,
  medium: 1,
  high: 2,
};

export function isSeverity(value: unknown): value is Severity {
  return typeof value === "string" && (SEVERITIES as readonly string[]).includes(value);
}

export interface SourceLine {
  /** 1-based line number. */
  number: number;
  text: string;
  /** True in tree mode, or when this line was added in the scanned diff. */
  added: boolean;
}

export interface RuleContext {
  /** Path relative to the scan root, using forward slashes. */
  relPath: string;
  lines: SourceLine[];
  text: string;
}

export interface RuleFinding {
  line: number;
  column?: number;
  endLine?: number;
  message: string;
  fix?: string;
  /** Present when `--fix` can apply this finding automatically. */
  fixEdit?: RuleFix;
}

/**
 * A machine-applicable fix. Only whole-line deletions are supported: they are
 * the edits a line-based linter can make without guessing at formatting.
 */
export interface RuleFix {
  /** 1-based first line to delete. Defaults to the finding line. */
  startLine?: number;
  /** 1-based last line to delete. Defaults to endLine or the finding line. */
  endLine?: number;
  description: string;
}

export interface RuleExample {
  /** A short snippet the rule reports. */
  bad: string;
  /** The same intent written so the rule stays quiet. */
  good: string;
}

export interface Rule {
  id: string;
  name: string;
  description: string;
  defaultSeverity: Severity;
  example: RuleExample;
  check(context: RuleContext): RuleFinding[];
}

export interface Finding {
  ruleId: string;
  ruleName: string;
  severity: Severity;
  message: string;
  file: string;
  line: number;
  column?: number;
  endLine?: number;
  snippet: string;
  fix?: string;
  fixEdit?: RuleFix;
}
