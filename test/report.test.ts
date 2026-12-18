import test from "node:test";
import assert from "node:assert/strict";
import { formatText } from "../src/report.ts";
import { makeFinding, makeResult } from "./helpers.ts";

const OPTIONS = { color: false, minSeverity: "high" as const, version: "0.1.0" };

test("report: a clean scan says OK and names the file count", () => {
  const output = formatText(makeResult([], { filesScanned: 4 }), OPTIONS);
  assert.match(output, /OK {2}No slop found in 4 file\(s\)\./);
  assert.doesNotMatch(output, /By file/);
});

test("report: findings in several files get a per-file breakdown, heaviest first", () => {
  const output = formatText(
    makeResult([
      makeFinding({ file: "src/a.ts", severity: "high" }),
      makeFinding({ file: "src/a.ts", severity: "high", line: 8 }),
      makeFinding({ file: "src/b.ts", severity: "low", line: 2 }),
    ]),
    OPTIONS,
  );
  assert.match(output, /By file/);
  const a = output.indexOf("src/a.ts");
  const b = output.indexOf("src/b.ts");
  assert.ok(a >= 0 && b > a, "the two-high file should come before the one-low file");
  assert.match(output, /2 high/);
  assert.match(output, /1 low/);
});

test("report: a single file gets no breakdown section", () => {
  const output = formatText(makeResult([makeFinding(), makeFinding({ line: 9 })]), OPTIONS);
  assert.doesNotMatch(output, /By file/);
});

test("report: suppressed findings are counted, not hidden", () => {
  const output = formatText(
    makeResult([makeFinding({ severity: "high" })], { suppressed: 3 }),
    OPTIONS,
  );
  assert.match(output, /baseline: 3 suppressed/);
});

test("report: a fully suppressed scan reads as no new slop", () => {
  const output = formatText(makeResult([], { suppressed: 5 }), OPTIONS);
  assert.match(output, /No new slop/);
  assert.match(output, /5 suppressed by baseline/);
});

test("report: inline suppressions are counted, not hidden", () => {
  const output = formatText(makeResult([makeFinding()], { ignored: 2 }), OPTIONS);
  assert.match(output, /inline: 2 suppressed/);

  const clean = formatText(makeResult([], { ignored: 2 }), OPTIONS);
  assert.match(clean, /No new slop/);
  assert.match(clean, /2 suppressed inline/);
});
