import { ALL_RULES } from "./rules/index.ts";
import type { Rule } from "./types.ts";

const DOCS = "https://github.com/shivang-jindal/slopcheck#rules";

function indent(text: string): string {
  return text
    .split(/\r?\n/)
    .map((line) => `  ${line}`)
    .join("\n");
}

/** Resolve a rule by id or name, case-insensitively. */
export function findRule(query: string): Rule | undefined {
  const wanted = query.trim().toLowerCase();
  return ALL_RULES.find(
    (rule) => rule.id.toLowerCase() === wanted || rule.name.toLowerCase() === wanted,
  );
}

export function explainRule(query: string): string {
  const rule = findRule(query);
  if (!rule) {
    throw new Error(`Unknown rule: ${query}. Run --explain all to list every rule.`);
  }
  return [
    `${rule.id}  ${rule.name}  ·  ${rule.defaultSeverity} by default`,
    "",
    rule.description,
    "",
    "Reported:",
    indent(rule.example.bad),
    "",
    "Instead:",
    indent(rule.example.good),
    "",
    "Configure in slopcheck.json:",
    `  { "rules": { "${rule.id}": "off" } }      disable it`,
    `  { "rules": { "${rule.id}": "medium" } }   change its severity`,
    "",
    `Findings include a fix hint. Docs: ${DOCS}`,
  ].join("\n");
}

export function listRules(): string {
  const nameWidth = Math.max(...ALL_RULES.map((rule) => rule.name.length));
  const lines = ["Rules:"];
  for (const rule of ALL_RULES) {
    lines.push(
      `  ${rule.id}  ${rule.name.padEnd(nameWidth)}  ${rule.defaultSeverity.padEnd(6)}  ${rule.description}`,
    );
  }
  lines.push("");
  lines.push("Run --explain <rule id or name> for details and examples.");
  return lines.join("\n");
}
