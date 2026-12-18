import test from "node:test";
import assert from "node:assert/strict";
import { scan } from "../src/engine.ts";
import { fixture, isolatedConfig } from "./helpers.ts";

interface Case {
  rule: string;
  dir: string;
  bad: string;
  good: string;
  lines: number[];
}

const CASES: Case[] = [
  { rule: "SLOP001", dir: "SLOP001", bad: "bad.ts", good: "good.ts", lines: [1, 5, 9] },
  { rule: "SLOP002", dir: "SLOP002", bad: "bad.ts", good: "good.ts", lines: [4, 11, 17] },
  { rule: "SLOP003", dir: "SLOP003", bad: "bad.ts", good: "good.ts", lines: [1, 4] },
  { rule: "SLOP004", dir: "SLOP004", bad: "bad.ts", good: "good.ts", lines: [2, 3] },
  { rule: "SLOP005", dir: "SLOP005", bad: "bad.md", good: "good.md", lines: [3, 5] },
  { rule: "SLOP006", dir: "SLOP006", bad: "bad.ts", good: "good.ts", lines: [2] },
  { rule: "SLOP007", dir: "SLOP007", bad: "bad.ts", good: "good.ts", lines: [2, 3, 4] },
  { rule: "SLOP008", dir: "SLOP008", bad: "bad.ts", good: "good.ts", lines: [10] },
  { rule: "SLOP009", dir: "SLOP009", bad: "bad.ts", good: "good.ts", lines: [2, 3] },
  { rule: "SLOP010", dir: "SLOP010", bad: "bad.ts", good: "good.ts", lines: [2, 3, 4] },
];

for (const entry of CASES) {
  test(`${entry.rule} flags the sloppy fixture`, async () => {
    const result = await scan({ root: fixture(entry.dir), config: isolatedConfig(entry.rule) });
    const findings = result.findings.filter((finding) => finding.file === entry.bad);
    assert.deepEqual(findings.map((finding) => finding.line), entry.lines);
    assert.ok(findings.every((finding) => finding.ruleId === entry.rule));
  });

  test(`${entry.rule} leaves the clean fixture alone`, async () => {
    const result = await scan({ root: fixture(entry.dir), config: isolatedConfig(entry.rule) });
    assert.deepEqual(
      result.findings.filter((finding) => finding.file === entry.good),
      [],
    );
  });
}

test("SLOP004 does not flag test files", async () => {
  const result = await scan({ root: fixture("SLOP004"), config: isolatedConfig("SLOP004") });
  assert.deepEqual(
    result.findings.filter((finding) => finding.file === "app.test.ts"),
    [],
  );
});

test("SLOP004 does not flag markdown code samples", async () => {
  const result = await scan({ root: fixture("SLOP004"), config: isolatedConfig("SLOP004") });
  assert.deepEqual(
    result.findings.filter((finding) => finding.file === "notes.md"),
    [],
  );
});

test("fixable rules mark only their safest findings", async () => {
  const restating = await scan({ root: fixture("SLOP003"), config: isolatedConfig("SLOP003") });
  assert.ok(restating.findings.length > 0);
  assert.ok(restating.findings.every((finding) => finding.fixEdit !== undefined));

  const commented = await scan({ root: fixture("SLOP006"), config: isolatedConfig("SLOP006") });
  const block = commented.findings[0];
  assert.ok(block?.fixEdit);
  assert.equal(block?.fixEdit.startLine, block?.line);
  assert.equal(block?.fixEdit.endLine, block?.endLine);

  const debug = await scan({ root: fixture("SLOP004"), config: isolatedConfig("SLOP004") });
  assert.ok(debug.findings.find((finding) => finding.snippet.includes("debugger"))?.fixEdit);
  assert.equal(debug.findings.find((finding) => finding.snippet.includes("console.log"))?.fixEdit, undefined);
});
