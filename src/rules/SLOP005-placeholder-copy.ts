import type { Rule, RuleFinding } from "../types.ts";

const PATTERNS: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /\blorem\s+ipsum\b/i, label: "lorem ipsum filler text" },
  { pattern: /\bcoming\s+soon\b/i, label: '"coming soon" placeholder' },
  { pattern: /\bTODO\s*:\s*implement\b/i, label: '"TODO: implement"' },
  { pattern: /\bimplement\s+me\b/i, label: '"implement me"' },
  { pattern: /\byour\s+code\s+here\b/i, label: '"your code here"' },
  { pattern: /\bplaceholder\s+text\b/i, label: "placeholder text" },
  { pattern: /\b(?:insert|add)\s+(?:your\s+)?(?:code|logic)\s+here\b/i, label: "insert-code-here placeholder" },
];

export const placeholderCopy: Rule = {
  id: "SLOP005",
  name: "placeholder-copy",
  description: "Filler text or template placeholders shipped as real content: lorem ipsum, coming soon, TODO: implement.",
  defaultSeverity: "high",
  example: {
    bad: "<p>Coming soon</p>",
    good: "<p>Saved searches ship in March; follow issue #42 for updates.</p>",
  },
  check(context) {
    const findings: RuleFinding[] = [];
    for (const line of context.lines) {
      for (const entry of PATTERNS) {
        if (entry.pattern.test(line.text)) {
          findings.push({
            line: line.number,
            message: `Placeholder content: ${entry.label}.`,
            fix: "Write the real content or remove the placeholder. If it is intentional documentation, rephrase it so readers know it is deliberate.",
          });
          break;
        }
      }
    }
    return findings;
  },
};
