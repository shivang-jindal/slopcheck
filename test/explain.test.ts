import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { ALL_RULES } from "../src/rules/index.ts";
import { explainRule, findRule, listRules, renderRuleDocs } from "../src/explain.ts";
import { repoRoot } from "./helpers.ts";

test("every rule ships a non-empty, distinct example", () => {
  for (const rule of ALL_RULES) {
    assert.ok(rule.example.bad.trim().length > 0, `${rule.id} needs a bad example`);
    assert.ok(rule.example.good.trim().length > 0, `${rule.id} needs a good example`);
    assert.notEqual(rule.example.bad, rule.example.good, `${rule.id} examples must differ`);
  }
});

test("explainRule shows the id, severity, examples and config hint", () => {
  const output = explainRule("SLOP002");
  assert.match(output, /SLOP002 {2}empty-catch {2}· {2}high by default/);
  assert.match(output, /catch \(error\) \{\}/);
  assert.match(output, /logger\.warn/);
  assert.match(output, /"rules": \{ "SLOP002": "off" \}/);
});

test("explainRule resolves a rule by name, case-insensitively", () => {
  assert.equal(findRule("Empty-Catch")?.id, "SLOP002");
  assert.equal(findRule("slop007")?.id, "SLOP007");
});

test("explainRule rejects an unknown rule", () => {
  assert.throws(() => explainRule("SLOP999"), /Unknown rule: SLOP999/);
});

test("listRules includes every rule id and the follow-up hint", () => {
  const output = listRules();
  for (const rule of ALL_RULES) assert.ok(output.includes(rule.id), `missing ${rule.id}`);
  assert.match(output, /--explain <rule id or name>/);
});

test("renderRuleDocs documents every rule with examples", () => {
  const docs = renderRuleDocs();
  for (const rule of ALL_RULES) {
    assert.ok(docs.includes(`## ${rule.id} · ${rule.name}`), `missing section for ${rule.id}`);
    assert.ok(docs.includes(rule.description), `missing description for ${rule.id}`);
    assert.ok(docs.includes(rule.example.bad), `missing bad example for ${rule.id}`);
    assert.ok(docs.includes(rule.example.good), `missing good example for ${rule.id}`);
  }
  assert.match(docs, /\| ID \| Rule \| Default \| Catches \|/);
  assert.match(docs, /"rules": \{ "SLOP002": "off" \}/);
});

test("docs/rules.md is up to date", () => {
  const checkedIn = readFileSync(path.join(repoRoot, "docs", "rules.md"), "utf8");
  assert.equal(checkedIn, `${renderRuleDocs()}\n`, "run `npm run docs`");
});
