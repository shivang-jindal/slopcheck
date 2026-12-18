import type { Rule, RuleFinding } from "../types.ts";

function isTrivial(value: string): boolean {
  return value.length < 6 || /^[{}()[\];,]+$/.test(value);
}

export const duplicatedBlock: Rule = {
  id: "SLOP008",
  name: "duplicated-block",
  description: "Four or more identical non-trivial lines, or a 4-line block repeated in the same file.",
  defaultSeverity: "medium",
  example: {
    bad: 'function a(user?: User) {\n  if (!user) {\n    log("missing user");\n    return null;\n  }\n  return user.name;\n}\n\nfunction b(user?: User) {\n  if (!user) {\n    log("missing user");\n    return null;\n  }\n  return user.email;\n}',
    good: "function requireUser(user?: User): User {\n  if (!user) throw new Error(\"missing user\");\n  return user;\n}",
  },
  check(context) {
    const findings: RuleFinding[] = [];
    const lines = context.lines.map((line) => line.text.trim());
    const numbers = context.lines.map((line) => line.number);

    // A single line repeated four or more times in a row.
    let index = 0;
    while (index < lines.length) {
      if (!isTrivial(lines[index])) {
        let end = index + 1;
        while (end < lines.length && lines[end] === lines[index]) end++;
        if (end - index >= 4) {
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

    // A four-line window that appears more than once in the file.
    const windowSize = 4;
    const seen = new Map<string, number>();
    for (let start = 0; start + windowSize <= lines.length; start++) {
      const window = lines.slice(start, start + windowSize);
      const meaningful = window.filter((line) => !isTrivial(line)).length;
      if (meaningful < 3) continue;
      if (new Set(window).size === 1) continue;
      const key = window.join("\n");
      if (key.length < 40) continue;

      const previous = seen.get(key);
      if (previous === undefined) {
        seen.set(key, start);
        continue;
      }
      findings.push({
        line: numbers[start],
        endLine: numbers[start + windowSize - 1],
        message: `Duplicated ${windowSize}-line block (also at line ${numbers[previous]}).`,
        fix: "Extract the shared block into a function or constant so a fix lands in one place.",
      });
      start += windowSize - 1;
    }

    return findings;
  },
};
