import type { Rule, RuleFinding } from "../types.ts";
import { stripLineComment } from "./helpers.ts";

const CALL_WITH_FALLBACK = /\b[\w$.]+\s*\([^()]*\)\s*(\?\?|\|\|)\s*(.+?)\s*;?\s*$/;

/** Strings that pretend a missing value is a real one, for both ?? and ||. */
const SENTINEL_STRINGS = new Set([
  '"unknown"', "'unknown'", '"default"', "'default'", '"n/a"', "'n/a'",
  '"none"', "'none'", '"error"', "'error'", '"todo"', "'todo'",
]);

/**
 * `||` also masks values that are falsy but valid (0, "", false), so any
 * constant fallback is suspect. `??` only fires on null/undefined, where
 * explicit defaults like `?? []` or `?? 0` are usually deliberate; there only
 * a sentinel string pretends the value exists.
 */
const OR_FALLBACKS = new Set([
  ...SENTINEL_STRINGS,
  "[]", "{}", '""', "''", "``", "0", "-1", "null", "undefined", "false", "NaN",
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
      const suspects = operator === "??" ? SENTINEL_STRINGS : OR_FALLBACKS;
      if (!suspects.has(literal)) continue;

      findings.push({
        line: line.number,
        message:
          operator === "??"
            ? `Magic fallback: call ?? ${literal} invents a value for a missing result.`
            : `Magic fallback: call || ${literal} also masks 0, "" and false.`,
        fix: "Handle the empty case explicitly, or throw with context. A silent default is how bugs become data.",
      });
    }
    return findings;
  },
};
