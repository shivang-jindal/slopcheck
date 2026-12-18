import type { Rule, RuleFinding } from "../types.ts";
import { commentContent } from "./helpers.ts";

function looksLikeCode(content: string): boolean {
  if (!content) return false;
  if (/[;{}]\s*$/.test(content)) return true;
  if (/^(?:const|let|var|function|class|import|export|return|throw|async|await|def|from|elif|try|except|finally)\b/.test(content)) return true;
  if (/^(?:if|for|while|switch|catch)\s*\(/.test(content)) return true;
  if (/=>/.test(content)) return true;
  if (/^[\w.$]+\s*=\s*[^=]/.test(content)) return true;
  if (/^[\w.$]+\([^)]*\)\s*;?$/.test(content)) return true;
  if (/^(?:console|window|document|self|this)\./.test(content)) return true;
  return false;
}

export const commentedOutCode: Rule = {
  id: "SLOP006",
  name: "commented-out-code",
  description: "Three or more consecutive commented-out lines that still look like code.",
  defaultSeverity: "medium",
  example: {
    bad: "// const total = items.reduce(sum);\n// if (total > 0) {\n//   return total;\n// }",
    good: "// Totals moved to PricingService; see ADR-12.",
  },
  check(context) {
    const findings: RuleFinding[] = [];
    let block: Array<{ line: number; content: string }> = [];

    const flush = () => {
      if (block.length >= 3) {
        const codeLines = block.filter((entry) => looksLikeCode(entry.content));
        if (codeLines.length >= 3) {
          findings.push({
            line: block[0].line,
            endLine: block[block.length - 1].line,
            message: `Commented-out code block (${block.length} lines).`,
            fix: "Delete it. Version control remembers, and commented code rots silently.",
            fixEdit: {
              startLine: block[0].line,
              endLine: block[block.length - 1].line,
              description: "Delete the commented-out code block.",
            },
          });
        }
      }
      block = [];
    };

    for (const line of context.lines) {
      const content = commentContent(line.text);
      if (content === null) {
        flush();
        continue;
      }
      block.push({ line: line.number, content });
    }
    flush();
    return findings;
  },
};
