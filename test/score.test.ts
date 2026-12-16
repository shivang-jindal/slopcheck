import test from "node:test";
import assert from "node:assert/strict";
import { computeScore, scoreLabel } from "../src/score.ts";
import type { Finding, Severity } from "../src/types.ts";

function finding(severity: Severity): Finding {
  return {
    ruleId: "SLOP999",
    ruleName: "test",
    severity,
    message: "test",
    file: "a.ts",
    line: 1,
    snippet: "",
  };
}

test("score is 0 with no findings", () => {
  assert.equal(computeScore([], 10), 0);
});

test("score grows with severity", () => {
  const low = computeScore([finding("low")], 3);
  const medium = computeScore([finding("medium")], 3);
  const high = computeScore([finding("high")], 3);
  assert.ok(low < medium);
  assert.ok(medium < high);
});

test("more files scanned dampen the same findings", () => {
  const findings = [finding("high"), finding("high")];
  assert.ok(computeScore(findings, 50) < computeScore(findings, 2));
});

test("scoreLabel maps ranges to words", () => {
  assert.equal(scoreLabel(0), "clean");
  assert.equal(scoreLabel(5), "low");
  assert.equal(scoreLabel(20), "moderate");
  assert.equal(scoreLabel(45), "sloppy");
  assert.equal(scoreLabel(80), "severe");
});
