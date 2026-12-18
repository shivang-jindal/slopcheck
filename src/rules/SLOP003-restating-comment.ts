import type { Rule, RuleFinding } from "../types.ts";
import { commentContent, stripLineComment } from "./helpers.ts";

const STOP_WORDS = new Set([
  "the", "a", "an", "this", "that", "these", "those", "to", "of", "and", "or",
  "is", "are", "was", "were", "be", "it", "its", "in", "on", "for", "with", "we",
  "i", "you", "here", "now", "just", "so", "if", "then", "else", "from", "as",
  "by", "at", "into", "via", "when", "while", "after", "before", "also", "all",
]);

function singular(word: string): string {
  if (word.length > 3 && word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1);
  return word;
}

function wordsOf(text: string): string[] {
  return (text.match(/[A-Za-z][A-Za-z0-9]*/g) ?? [])
    .map((word) => singular(word.toLowerCase()))
    .filter((word) => word.length >= 3 && !STOP_WORDS.has(word));
}

function identifiersOf(code: string): Set<string> {
  const identifiers = new Set<string>();
  for (const match of code.matchAll(/[A-Za-z_$][\w$]*/g)) {
    const raw = match[0];
    identifiers.add(singular(raw.toLowerCase()));
    for (const part of raw.replace(/([a-z0-9])([A-Z])/g, "$1 $2").split(/[^A-Za-z0-9]+/)) {
      if (part) identifiers.add(singular(part.toLowerCase()));
    }
  }
  return identifiers;
}

function isDirective(comment: string): boolean {
  return /^(?:@|eslint|prettier|ts-|slopcheck|region|endregion|istanbul|v8\s|sourceMappingURL)/i.test(
    comment,
  );
}

export const restatingComment: Rule = {
  id: "SLOP003",
  name: "restating-comment",
  description: "A comment that only repeats the next line of code instead of explaining why.",
  defaultSeverity: "low",
  example: {
    bad: "// fetch the user\nconst user = fetchUser(id);",
    good: "// The upstream API rate-limits bursts, so retry once.\nconst user = await retry(() => fetchUser(id), 1);",
  },
  check(context) {
    const findings: RuleFinding[] = [];
    for (let index = 0; index < context.lines.length; index++) {
      const comment = commentContent(context.lines[index].text);
      if (!comment || isDirective(comment)) continue;

      let next = index + 1;
      while (next < context.lines.length && context.lines[next].text.trim() === "") next++;
      if (next >= context.lines.length) continue;
      if (commentContent(context.lines[next].text) !== null) continue;

      const commentWords = wordsOf(comment);
      if (commentWords.length === 0 || commentWords.length > 6) continue;

      const code = stripLineComment(context.lines[next].text);
      const identifiers = identifiersOf(code);
      if (identifiers.size === 0) continue;

      if (commentWords.every((word) => identifiers.has(word))) {
        findings.push({
          line: context.lines[index].number,
          message: "Comment restates the next line of code.",
          fix: "Explain why the code exists, not what it does. If it says the same thing, delete it.",
          fixEdit: { description: "Delete the restating comment." },
        });
      }
    }
    return findings;
  },
};
