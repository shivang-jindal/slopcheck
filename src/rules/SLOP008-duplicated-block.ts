import type { Rule, RuleFinding, SourceLine } from "../types.ts";
import { stripStringsAndComments } from "./helpers.ts";

/** A line with nothing to compare: blank, a brace, punctuation only, or very short. */
function isTrivial(value: string): boolean {
  return value.length < 6 || /^[{}()[\];,]+$/.test(value);
}

const CONTROL_FLOW =
  /^(?:case\b|default\b|if\b|else\b|for\b|while\b|switch\b|return\b|throw\b|try\b|catch\b|finally\b|do\b|function\b|class\b|import\b|export\b|const\b|let\b|var\b)/;

/** `key: value` or `key = value` - the shape of schema, type and config data. */
function isPropertyDeclaration(value: string): boolean {
  return !CONTROL_FLOW.test(value) && /^[\w$"']+\s*[:=](?!=)/.test(value);
}

/**
 * Property-line flags over the significant lines, following `.method()` chains:
 * `createdBy: uuid(...)` and the `.notNull()` continuation below it are one
 * schema field, not two statements.
 */
function propertyLineFlags(values: readonly string[]): boolean[] {
  const flags: boolean[] = [];
  let previous = false;
  for (const value of values) {
    const property = isPropertyDeclaration(value) || (previous && value.startsWith("."));
    flags.push(property);
    previous = property;
  }
  return flags;
}

/** Brace depth at the start of each line, so a `key: value` line is only data inside a literal. */
function braceDepths(lines: readonly SourceLine[]): number[] {
  const depths: number[] = [];
  let depth = 0;
  for (const line of lines) {
    depths.push(depth);
    for (const char of stripStringsAndComments(line.text)) {
      if (char === "{") depth++;
      else if (char === "}") depth = Math.max(0, depth - 1);
    }
  }
  return depths;
}

export const duplicatedBlock: Rule = {
  id: "SLOP008",
  name: "duplicated-block",
  description: "Four or more identical non-trivial lines, or a 4-significant-line block repeated in the same file. Repeated schema/type property blocks are ignored.",
  defaultSeverity: "medium",
  example: {
    bad: 'function a(user?: User) {\n  if (!user) {\n    log("missing user");\n    metrics.increment("missing_user");\n    return null;\n  }\n  return user.name;\n}\n\nfunction b(user?: User) {\n  if (!user) {\n    log("missing user");\n    metrics.increment("missing_user");\n    return null;\n  }\n  return user.email;\n}',
    good: "function requireUser(user?: User): User {\n  if (!user) throw new Error(\"missing user\");\n  return user;\n}",
  },
  check(context) {
    const findings: RuleFinding[] = [];
    const lines = context.lines.map((line) => line.text.trim());
    const numbers = context.lines.map((line) => line.number);
    const depths = braceDepths(context.lines);

    // A single line repeated four or more times in a row.
    let index = 0;
    while (index < lines.length) {
      if (!isTrivial(lines[index])) {
        let end = index + 1;
        while (end < lines.length && lines[end] === lines[index]) end++;
        const isData = depths[index] > 0 && isPropertyDeclaration(lines[index]);
        if (end - index >= 4 && !isData) {
          findings.push({
            line: numbers[index],
            endLine: numbers[end - 1],
            message: `Identical line repeated ${end - index} times.`,
            fix: "Use a loop or a helper. Repetition hides the one line that was supposed to differ.",
          });
        }
        index = end;
      } else {
        index++;
      }
    }

    // Windows of four significant lines repeated in the file. Braces, blank
    // lines and punctuation are dropped before comparing, so formatting and
    // block delimiters cannot make two different blocks look identical. A
    // window made only of `key: value` data inside an object/type literal is
    // schema or type repetition, not duplicated logic, and is skipped.
    const significant = lines
      .map((text, position) => ({ text, position }))
      .filter((entry) => !isTrivial(entry.text));
    const propertyLike = propertyLineFlags(significant.map((entry) => entry.text));

    const windowSize = 4;
    const seen = new Map<string, number>();
    for (let start = 0; start + windowSize <= significant.length; start++) {
      const window = significant.slice(start, start + windowSize);
      if (new Set(window.map((entry) => entry.text)).size === 1) continue;
      const dataOnly = window.every(
        (entry, offset) => depths[entry.position] > 0 && propertyLike[start + offset],
      );
      if (dataOnly) continue;
      const key = window.map((entry) => entry.text).join("\n");
      if (key.length < 40) continue;

      const previous = seen.get(key);
      if (previous === undefined) {
        seen.set(key, start);
        continue;
      }
      const first = window[0];
      const last = window[windowSize - 1];
      findings.push({
        line: numbers[first.position],
        endLine: numbers[last.position],
        message: `Duplicated ${windowSize}-line block (also at line ${numbers[significant[previous].position]}).`,
        fix: "Extract the shared block into a function or constant so a fix lands in one place.",
      });
      start += windowSize - 1;
    }

    return findings;
  },
};
