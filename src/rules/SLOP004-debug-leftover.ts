import type { Rule, RuleFinding, SourceLine } from "../types.ts";
import { isTestFile, stripStringsAndComments } from "./helpers.ts";

interface DebugPattern {
  pattern: RegExp;
  label: string;
  /** Console-style output: in a CLI or script this is the program's output, not a leftover. */
  output?: boolean;
}

const PATTERNS: DebugPattern[] = [
  { pattern: /\bconsole\.(?:log|debug|trace|dir|dirxml|table)\s*\(/, label: "console.log-style debug output", output: true },
  { pattern: /\bdebugger\b/, label: "debugger statement" },
  { pattern: /\bdbg!\s*\(/, label: "dbg! macro" },
  { pattern: /\b(?:pdb\.set_trace|breakpoint|binding\.pry|byebug)\s*\(/, label: "debugger breakpoint" },
];

/** `cli.ts`, `seed-db.ts`, `migrate.ts`, `setup.ts`, ... - a program whose output is console output. */
const SCRIPT_NAME = /(?:^|[-_.])(?:cli|bin|seed|seeds|migrate|migration|script|scripts|setup)(?:[-_.]|$)/i;
const SCRIPT_DIRECTORY = /^(?:scripts?|bin|cli|seeds?|migrations?|setup)$/i;

function isScriptEntry(relPath: string, lines: readonly SourceLine[]): boolean {
  const normalized = relPath.replace(/\\/g, "/");
  const parts = normalized.split("/");
  const base = parts.pop() ?? normalized;
  if (SCRIPT_NAME.test(base.replace(/\.[^.]+$/, ""))) return true;
  if (parts.some((segment) => SCRIPT_DIRECTORY.test(segment))) return true;
  const first = lines.find((line) => line.text.trim() !== "")?.text.trim() ?? "";
  return /^#!.*\bnode\b/.test(first);
}

export const debugLeftover: Rule = {
  id: "SLOP004",
  name: "debug-leftover",
  description: "console.log, debugger, dbg! or a breakpoint left in non-test code. Console output in a CLI entry point or script is treated as intended output.",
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
    const isScript = isScriptEntry(context.relPath, context.lines);
    const findings: RuleFinding[] = [];

    for (const line of context.lines) {
      const code = stripStringsAndComments(line.text);
      if (code.trim() === "") continue;

      let label: string | null = null;
      let isOutput = false;
      for (const entry of PATTERNS) {
        if (entry.pattern.test(code)) {
          label = entry.label;
          isOutput = entry.output === true;
          break;
        }
      }
      if (label === null && isPython && /(?:^|\s)print\s*\(/.test(code)) {
        label = "print statement";
        isOutput = true;
      }
      if (label === null) continue;
      // In a CLI, seed, migration or setup script, console output IS the output.
      // `debugger` and breakpoints are still leftovers there.
      if (isScript && isOutput) continue;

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
