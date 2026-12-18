import type { Rule, RuleFinding } from "../types.ts";

const PATTERNS = [
  /throw\s+new\s+[\w$.]*Error\s*\(\s*(['"`])([^'"`]*)\1\s*\)/,
  /throw\s+[\w$.]*Error\s*\(\s*(['"`])([^'"`]*)\1\s*\)/,
  /throw\s+(['"`])([^'"`]*)\1/,
  /panic\s*\(\s*(['"`])([^'"`]*)\1/,
  /raise\s+[\w$.]+\s*\(\s*(['"`])([^'"`]*)\1/,
];

const VAGUE =
  /^(?:(?:an?\s+)?(?:unknown\s+|unexpected\s+|generic\s+)?error(?:\s+occurred)?|something\s+(?:went\s+wrong|happened|failed)|failed|failure|oops|bad\s+things?|unable\s+to\s+process|invalid\s+input|not\s+working|went\s+wrong)[.!]?$/i;

export const genericError: Rule = {
  id: "SLOP007",
  name: "generic-error",
  description: "A thrown error whose message says nothing: \"Something went wrong\", \"Error\", \"failed\".",
  defaultSeverity: "high",
  example: {
    bad: 'throw new Error("Something went wrong");',
    good: "throw new Error(`loadUser: no user with id ${id}`);",
  },
  check(context) {
    const findings: RuleFinding[] = [];
    for (const line of context.lines) {
      let matched = false;
      for (const pattern of PATTERNS) {
        const match = pattern.exec(line.text);
        if (!match) continue;
        const message = (match[2] ?? "").trim();
        if (message === "" || VAGUE.test(message)) {
          findings.push({
            line: line.number,
            message: `Generic error message${message ? `: "${message}"` : " (empty)"}.`,
            fix: "Say what failed and include the inputs or IDs. Attach the cause (Error options) instead of flattening it.",
          });
        }
        matched = true;
        break;
      }
      if (matched) continue;
      if (/throw\s+new\s+[\w$.]*Error\s*\(\s*\)/.test(line.text)) {
        findings.push({
          line: line.number,
          message: "Thrown error has no message.",
          fix: "Describe the failure and include context; an empty Error is a dead end for whoever debugs it.",
        });
      }
    }
    return findings;
  },
};
