import type { Rule, RuleContext, RuleFinding } from "../types.ts";
import { stripStringsAndComments } from "./helpers.ts";

const STRONG = [
  /^\s*(?:\/\/|#|\/\*|\*)\s*(?:TODO|FIXME|XXX|implement|not implemented|fix later)/i,
  /^\s*throw\s+new\s+[\w$.]*Error\s*\(\s*['"`](?:not implemented|unimplemented|todo|fix ?me|coming soon|later)['"`]\s*\)/i,
  /^\s*throw\s+['"`](?:not implemented|todo)['"`]/i,
  /^\s*panic\s*\(\s*['"`](?:not implemented|todo)/i,
];

const WEAK = [
  /^\s*return\s+(?:null|undefined|nil|false|0|""|''|\[\]|\{\})\s*;?\s*(?:\/\/.*|#.*)?$/i,
  /^\s*pass\s*;?\s*(?:#.*)?$/,
  /^\s*\.\.\.\s*;?$/,
  /^\s*(?:\/\/|#|\/\*|\*)\s*(?:fix later|implement|stub|placeholder|todo).*$/i,
  /^\s*\/\/\s*@ts-(?:ignore|expect-error).*$/,
];

function isFunctionStart(rawLine: string): boolean {
  const code = stripStringsAndComments(rawLine).trim();
  if (!code) return false;
  if (!code.includes("{")) return false;
  if (/\b(?:if|for|while|switch|catch|with)\s*\(/.test(code)) return false;
  if (/\b(?:else|do|try|finally)\s*\{?\s*$/.test(code) && !/\bfunction\b/.test(code)) return false;
  return (
    /(?:^|\s)(?:export\s+)?(?:default\s+)?(?:async\s+)?function\b/.test(code) ||
    /=>\s*\{\s*$/.test(code) ||
    /(?:^|\s)(?:async\s+)?[A-Za-z_$][\w$]*\s*\([^;{}]*\)\s*(?::\s*[^={]+)?\{\s*$/.test(code) ||
    /(?:get|set|constructor)\s*\([^)]*\)\s*\{\s*$/.test(code)
  );
}

function bodyOf(
  context: RuleContext,
  startLine: number,
  endLine: number,
  openIndex: number,
): string {
  const slice = context.lines.slice(startLine - 1, endLine);
  return slice
    .map((line, index) => {
      let text = line.text;
      if (index === 0) text = text.slice(openIndex + 1);
      if (index === slice.length - 1) {
        const close = text.lastIndexOf("}");
        if (close >= 0) text = text.slice(0, close);
      }
      return text;
    })
    .join("\n");
}

function inspectBody(
  context: RuleContext,
  startLine: number,
  endLine: number,
  openIndex: number,
): RuleFinding | null {
  const statements = bodyOf(context, startLine, endLine, openIndex)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "" && !/^[{}]+;?$/.test(line));

  if (statements.length === 0) return null;

  const allPlaceholder = statements.every(
    (line) => STRONG.some((pattern) => pattern.test(line)) || WEAK.some((pattern) => pattern.test(line)),
  );
  if (!allPlaceholder) return null;

  const hasStrong = statements.some((line) => STRONG.some((pattern) => pattern.test(line)));
  const hasFixLaterComment = statements.some(
    (line) => /(?:\/\/|#|\/\*)/.test(line) && /(?:fix later|implement|stub|placeholder|todo)/i.test(line),
  );
  if (!hasStrong && !hasFixLaterComment) return null;

  return {
    line: startLine,
    endLine,
    message: "Function body is a placeholder stub (TODO / not-implemented / bare fallback).",
    fix: "Implement it, or remove the function. A stub that silently returns is worse than an explicit failure.",
  };
}

export const placeholderStub: Rule = {
  id: "SLOP001",
  name: "placeholder-stub",
  description: "A function whose entire body is a TODO, a not-implemented throw, or a bare fallback return.",
  defaultSeverity: "high",
  example: {
    bad: "function loadUser(id) {\n  // TODO: implement\n}",
    good: "function loadUser(id) {\n  return users.get(id) ?? null;\n}",
  },
  check(context) {
    const findings: RuleFinding[] = [];
    const stack: Array<{ start: number; depthBefore: number; openIndex: number }> = [];
    let depth = 0;

    for (const line of context.lines) {
      const code = stripStringsAndComments(line.text);
      const before = depth;
      let openIndex = -1;
      for (let position = 0; position < code.length; position++) {
        if (code[position] === "{") {
          depth++;
          if (depth === before + 1 && openIndex < 0) openIndex = position;
        } else if (code[position] === "}") {
          depth--;
        }
      }

      if (isFunctionStart(line.text) && openIndex >= 0) {
        stack.push({ start: line.number, depthBefore: before, openIndex });
      }

      while (stack.length > 0 && depth <= stack[stack.length - 1].depthBefore) {
        const candidate = stack.pop();
        if (!candidate) break;
        const finding = inspectBody(context, candidate.start, line.number, candidate.openIndex);
        if (finding) findings.push(finding);
      }
    }
    return findings;
  },
};
