import type { Rule, RuleFinding } from "../types.ts";
import { stripLineComment } from "./helpers.ts";

const CALL_WITH_FALLBACK = /\b[\w$.]+\s*\([^()]*\)\s*(\?\?|\|\|)\s*(.+?)\s*;?\s*$/;

const SUSPICIOUS_LITERALS = new Set([
  "[]", "{}", '""', "''", "``", "0", "-1", "null", "undefined", "false", "NaN",
  '"unknown"', "'unknown'", '"default"', "'default'", '"n/a"', "'n/a'",
  '"none"', "'none'", '"error"', "'error'", '"todo"', "'todo'",
]);

export const magicFallback: Rule = {
  id: "SLOP010",
  name: "magic-fallback",
  description: "A function call followed by ?? or || with a suspicious constant that silently masks a failure.",
  defaultSeverity: "low",
  example: {
    bad: 'const name = getName(user) || "unknown";',
    good: 'const name = getName(user);\nif (name === null) throw new Error("user has no name");',
  },
  check(context) {
    const findings: RuleFinding[] = [];
    for (const line of context.lines) {
      const code = stripLineComment(line.text).trim();
      if (!code) continue;
      const match = CALL_WITH_FALLBACK.exec(code);
      if (!match) continue;
      const operator = match[1];
      const literal = match[2].trim();
      if (!SUSPICIOUS_LITERALS.has(literal)) continue;

      findings.push({
        line: line.number,
        message: `Magic fallback: call ${operator} ${literal} hides a failure.`,
        fix: "Handle the empty case explicitly, or throw with context. A silent default is how bugs become data.",
      });
    }
    return findings;
  },
};
