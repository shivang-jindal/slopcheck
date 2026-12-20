import test from "node:test";
import assert from "node:assert/strict";
import type { ScanResult } from "../src/engine.ts";
import { formatSarif } from "../src/report.ts";
import { ALL_RULES } from "../src/rules/index.ts";
import { makeFinding, makeResult } from "./helpers.ts";

const OPTIONS = { color: false, minSeverity: "high" as const, version: "0.2.0" };

function parse(report: ScanResult) {
  return JSON.parse(formatSarif(report, OPTIONS));
}

test("sarif: valid envelope with a rule descriptor for every rule", () => {
  const sarif = parse(makeResult([makeFinding()]));
  assert.equal(sarif.version, "2.1.0");
  assert.match(sarif.$schema, /sarif-2\.1\.0/);
  const driver = sarif.runs[0].tool.driver;
  assert.equal(driver.name, "slopcheck");
  assert.equal(driver.version, "0.2.0");
  assert.deepEqual(
    driver.rules.map((rule: { id: string }) => rule.id),
    ALL_RULES.map((rule) => rule.id),
  );
});

test("sarif: results carry the rule, level, message and location", () => {
  const sarif = parse(
    makeResult([
      makeFinding({ severity: "high", endLine: 5, column: 7 }),
      makeFinding({ severity: "medium", line: 9, snippet: "debugger;" }),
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
  const sarif = parse(makeResult([makeFinding({ severity: "low" })]));
  assert.equal(sarif.runs[0].results[0].level, "note");
});

test("sarif: fingerprints survive line moves and differ per file", () => {
  const before = parse(makeResult([makeFinding({ line: 3 })]));
  const after = parse(makeResult([makeFinding({ line: 30 })]));
  const other = parse(makeResult([makeFinding({ file: "src/b.ts" })]));
  const fingerprint = (report: ReturnType<typeof parse>) =>
    report.runs[0].results[0].partialFingerprints["slopcheckFingerprint/v1"];
  assert.equal(fingerprint(before), fingerprint(after));
  assert.notEqual(fingerprint(before), fingerprint(other));
});

test("sarif: run properties summarize the scan", () => {
  const sarif = parse(makeResult([makeFinding({ severity: "high" })], { suppressed: 4 }));
  const properties = sarif.runs[0].properties;
  assert.equal(properties.total, 1);
  assert.equal(properties.failing, 1);
  assert.equal(properties.suppressed, 4);
  assert.equal(properties.minSeverity, "high");
  assert.equal(properties.filesScanned, 2);
});
