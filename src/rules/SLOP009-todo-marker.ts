import type { Rule, RuleFinding } from "../types.ts";
import { maskStringContents } from "./helpers.ts";

const MARKER = /\b(TODO|FIXME|XXX|HACK)\b/;

export const todoMarker: Rule = {
  id: "SLOP009",
  name: "todo-marker",
  description: "TODO, FIXME, XXX or HACK left in code.",
  defaultSeverity: "low",
  example: {
    bad: "// TODO: handle retries",
    good: "// Retries are handled by the job queue (issue #123).",
  },
  check(context) {
    const findings: RuleFinding[] = [];
    for (const line of context.lines) {
      // A TODO inside a string literal is data, not a marker left in the code.
      const match = MARKER.exec(maskStringContents(line.text));
      if (!match) continue;
      const rest = line.text.slice(match.index + match[0].length).replace(/^[\s:—-]+/, "").trim();
      findings.push({
        line: line.number,
        message: `${match[1]} marker${rest ? `: ${rest.slice(0, 80)}` : ""}.`,
        fix: "Resolve it now, or open an issue and reference it. A silent TODO becomes permanent.",
      });
    }
    return findings;
  },
};
