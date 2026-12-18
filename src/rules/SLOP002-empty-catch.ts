import type { Rule, RuleFinding } from "../types.ts";
import { stripLineComment, stripStringsAndComments } from "./helpers.ts";

const CATCH_START = /\bcatch\s*(?:\([^)]*\))?\s*\{/;
const PROMISE_CATCH = /\.catch\(\s*(?:\([^)]*\)|[\w$]+)\s*=>\s*\{\s*\}\s*\)/;
const PROMISE_CATCH_FN = /\.catch\(\s*function\s*\([^)]*\)\s*\{\s*\}\s*\)/;

function withoutComments(body: string): string {
  return body
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return "";
      if (/^(?:\/\/|#|\/\*|\*|\*\/)/.test(trimmed)) return "";
      return stripLineComment(line).trim();
    })
    .filter(Boolean)
    .join("\n");
}

function hasIntentionalIgnore(body: string): boolean {
  return /\b(?:intentional(?:ly)?|expected|ignore[ds]?|best[- ]effort|optional)\b/i.test(body);
}

export const emptyCatch: Rule = {
  id: "SLOP002",
  name: "empty-catch",
  description: "A catch block (or promise rejection handler) that swallows the error without logging or rethrowing.",
  defaultSeverity: "high",
  example: {
    bad: "try { save(); } catch (error) {}",
    good: 'try { save(); } catch (error) {\n  logger.warn("save failed", error);\n  throw error;\n}',
  },
  check(context) {
    const findings: RuleFinding[] = [];

    for (let index = 0; index < context.lines.length; index++) {
      const line = context.lines[index];
      const code = stripStringsAndComments(line.text);

      if (PROMISE_CATCH.test(code) || PROMISE_CATCH_FN.test(code)) {
        findings.push({
          line: line.number,
          message: "Empty promise rejection handler swallows the error.",
          fix: "Log the rejection with context, or rethrow / return a typed failure.",
        });
      }

      const match = CATCH_START.exec(code);
      if (!match) continue;
      const openIndex = match.index + match[0].lastIndexOf("{");

      // Walk forward from the catch's opening brace until it closes.
      let depth = 0;
      let endLineIndex = -1;
      let closeIndex = -1;
      for (let cursor = index; cursor < context.lines.length && endLineIndex < 0; cursor++) {
        const text = stripStringsAndComments(context.lines[cursor].text);
        for (let position = cursor === index ? openIndex : 0; position < text.length; position++) {
          if (text[position] === "{") depth++;
          else if (text[position] === "}") {
            depth--;
            if (depth === 0) {
              endLineIndex = cursor;
              closeIndex = position;
              break;
            }
          }
        }
      }

      const lastIndex = endLineIndex >= 0 ? endLineIndex : context.lines.length - 1;
      const endLine = context.lines[lastIndex]?.number ?? line.number;
      const parts: string[] = [];
      for (let cursor = index; cursor <= lastIndex; cursor++) {
        let text = context.lines[cursor].text;
        if (cursor === index) text = text.slice(openIndex + 1);
        if (cursor === lastIndex && closeIndex >= 0) text = text.slice(0, closeIndex);
        parts.push(text);
      }
      const body = parts.join("\n");

      if (withoutComments(body) === "" && !hasIntentionalIgnore(body)) {
        findings.push({
          line: line.number,
          endLine,
          message: "Empty catch block swallows the error.",
          fix: "Log it with context, rethrow it, or convert it to a typed failure. If ignoring is deliberate, say why in a comment.",
        });
      }
    }
    return findings;
  },
};
