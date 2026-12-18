import type { Rule, RuleFinding } from "../types.ts";
import { isTestFile, stripStringsAndComments } from "./helpers.ts";

interface DebugPattern {
  pattern: RegExp;
  label: string;
}

const PATTERNS: DebugPattern[] = [
  { pattern: /\bconsole\.(?:log|debug|trace|dir|dirxml|table)\s*\(/, label: "console.log-style debug output" },
  { pattern: /\bdebugger\b/, label: "debugger statement" },
  { pattern: /\bdbg!\s*\(/, label: "dbg! macro" },
  { pattern: /\b(?:pdb\.set_trace|breakpoint|binding\.pry|byebug)\s*\(/, label: "debugger breakpoint" },
];

export const debugLeftover: Rule = {
  id: "SLOP004",
  name: "debug-leftover",
  description: "console.log, debugger, dbg! or a breakpoint left in non-test code.",
  defaultSeverity: "medium",
  example: {
    bad: 'console.log("user", user);\ndebugger;',
    good: 'logger.info("user loaded", { userId: user.id });',
  },
  check(context) {
    if (isTestFile(context.relPath)) return [];
    // Markdown code samples document debugging; they are not shipped debug code.
    if (/\.md$/i.test(context.relPath)) return [];
    const isPython = /\.py$/i.test(context.relPath);
    const findings: RuleFinding[] = [];

    for (const line of context.lines) {
      const code = stripStringsAndComments(line.text);
      if (code.trim() === "") continue;

      let label: string | null = null;
      for (const entry of PATTERNS) {
        if (entry.pattern.test(code)) {
          label = entry.label;
          break;
        }
      }
      if (label === null && isPython && /(?:^|\s)print\s*\(/.test(code)) {
        label = "print statement";
      }
      if (label === null) continue;

      const finding: RuleFinding = {
        line: line.number,
        message: `Leftover debug code: ${label}.`,
        fix: "Remove it, or switch to a structured logger with a level. Debug leftovers leak noise and data into production.",
      };
      // Only a standalone `debugger;` line is safe to delete automatically:
      // debug output can wrap expressions with side effects.
      if (label === "debugger statement" && /^debugger\s*;?$/.test(line.text.trim())) {
        finding.fixEdit = { description: "Delete the debugger statement." };
      }
      findings.push(finding);
    }
    return findings;
  },
};
