import test from "node:test";
import assert from "node:assert/strict";
import type { ScanResult } from "../src/engine.ts";
import { formatSarif } from "../src/report.ts";
import { ALL_RULES } from "../src/rules/index.ts";
import type { Finding, Severity } from "../src/types.ts";

const OPTIONS = { color: false, minSeverity: "high" as const, version: "0.1.0" };

function finding(overrides: Partial<Finding> = {}): Finding {
  return {
    ruleId: "SLOP004",
    ruleName: "debug-leftover",
    severity: "medium",
    message: "Leftover debug code: console.log-style debug output.",
    file: "src/a.ts",
    line: 3,
    snippet: "console.log(x)",
    fix: "Remove it.",
    ...overrides,
  };
}

function result(findings: Finding[], extra: Partial<ScanResult> = {}): ScanResult {
  const counts: Record<Severity, number> = { low: 0, medium: 0, high: 0 };
  for (const item of findings) counts[item.severity]++;
  return {
    root: ".",
    filesScanned: 2,
    findings,
    score: 12,
    counts,
    total: findings.length,
    failing: findings.filter((item) => item.severity === "high").length,
    suppressed: 0,
    ...extra,
  };
}

function parse(report: ScanResult) {
  return JSON.parse(formatSarif(report, OPTIONS));
}

test("sarif: valid envelope with a rule descriptor for every rule", () => {
  const sarif = parse(result([finding()]));
  assert.equal(sarif.version, "2.1.0");
  assert.match(sarif.$schema, /sarif-2\.1\.0/);
  const driver = sarif.runs[0].tool.driver;
  assert.equal(driver.name, "slopcheck");
  assert.equal(driver.version, "0.1.0");
  assert.deepEqual(
    driver.rules.map((rule: { id: string }) => rule.id),
    ALL_RULES.map((rule) => rule.id),
  );
});

test("sarif: results carry the rule, level, message and location", () => {
  const sarif = parse(
    result([
      finding({ severity: "high", endLine: 5, column: 7 }),
      finding({ severity: "medium", line: 9, snippet: "debugger;", ruleId: "SLOP004" }),
    ]),
  );
  const [first, second] = sarif.runs[0].results;
  assert.equal(first.ruleId, "SLOP004");
  assert.equal(first.level, "error");
  assert.equal(second.level, "warning");
  assert.match(first.message.markdown, /\*\*Fix:\*\* Remove it/);
  const region = first.locations[0].physicalLocation.region;
  assert.equal(region.startLine, 3);
  assert.equal(region.endLine, 5);
  assert.equal(region.startColumn, 7);
  assert.equal(first.locations[0].physicalLocation.artifactLocation.uri, "src/a.ts");
  assert.equal(first.locations[0].physicalLocation.artifactLocation.uriBaseId, "%SRCROOT%");
});

test("sarif: low findings map to note", () => {
  const sarif = parse(result([finding({ severity: "low" })]));
  assert.equal(sarif.runs[0].results[0].level, "note");
});

test("sarif: fingerprints survive line moves and differ per file", () => {
  const before = parse(result([finding({ line: 3 })]));
  const after = parse(result([finding({ line: 30 })]));
  const other = parse(result([finding({ file: "src/b.ts" })]));
  assert.equal(
    before.runs[0].results[0].partialFingerprints["slopcheckFingerprint/v1"],
    after.runs[0].results[0].partialFingerprints["slopcheckFingerprint/v1"],
  );
  assert.notEqual(
    before.runs[0].results[0].partialFingerprints["slopcheckFingerprint/v1"],
    other.runs[0].results[0].partialFingerprints["slopcheckFingerprint/v1"],
  );
});

test("sarif: run properties summarize the scan", () => {
  const sarif = parse(result([finding({ severity: "high" })], { suppressed: 4 }));
  const properties = sarif.runs[0].properties;
  assert.equal(properties.total, 1);
  assert.equal(properties.failing, 1);
  assert.equal(properties.suppressed, 4);
  assert.equal(properties.minSeverity, "high");
  assert.equal(properties.filesScanned, 2);
});
