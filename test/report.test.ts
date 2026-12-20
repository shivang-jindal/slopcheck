import test from "node:test";
import assert from "node:assert/strict";
import { formatGithub, formatLsp, formatText } from "../src/report.ts";
import { makeFinding, makeResult } from "./helpers.ts";

const OPTIONS = { color: false, minSeverity: "high" as const, version: "0.2.0" };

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

interface LspDiagnostic {
  range: { start: { line: number; character: number }; end: { line: number; character: number } };
  severity: number;
  code: string;
  source: string;
  message: string;
  data: { fix: string | null; ruleName: string; severity: string };
}

test("lsp: diagnostics are grouped per file with 0-based ranges and numeric severities", () => {
  const report = JSON.parse(
    formatLsp(
      makeResult([
        makeFinding({ line: 3, column: 5, severity: "high" }),
        makeFinding({
          line: 3,
          column: 5,
          severity: "low",
          ruleId: "SLOP009",
          ruleName: "todo-marker",
          message: "TODO marker.",
          snippet: "// TODO",
          endLine: 4,
        }),
        makeFinding({ file: "src/b.ts", line: 1, severity: "medium" }),
      ]),
      OPTIONS,
    ),
  ) as { format: string; publishes: Array<{ uri: string; diagnostics: LspDiagnostic[] }> };

  assert.equal(report.format, "lsp-diagnostics/v1");
  assert.equal(report.publishes.length, 2);

  const first = report.publishes[0];
  assert.ok(first?.uri.startsWith("file:///"));
  assert.match(first?.uri ?? "", /\/src\/a\.ts$/);
  assert.equal(first?.diagnostics.length, 2);

  const [debug, todo] = first?.diagnostics ?? [];
  assert.equal(debug?.severity, 1);
  assert.equal(debug?.code, "SLOP004");
  assert.equal(debug?.source, "slopcheck");
  assert.deepEqual(debug?.range.start, { line: 2, character: 4 });
  assert.deepEqual(debug?.range.end, { line: 2, character: 4 + "console.log(x)".length });
  assert.equal(debug?.data.fix, "Remove it.");

  assert.equal(todo?.severity, 3);
  assert.deepEqual(todo?.range.start, { line: 2, character: 4 });
  assert.deepEqual(todo?.range.end, { line: 3, character: 0 });

  assert.equal(report.publishes[1]?.diagnostics[0]?.severity, 2);
});

test("github: one annotation per finding with mapped levels and escaped text", () => {
  const output = formatGithub(
    makeResult([
      makeFinding({
        file: "src/a.ts",
        severity: "high",
        ruleId: "SLOP002",
        ruleName: "empty-catch",
        message: "Bad % thing\nnext",
        fix: "Fix it.",
      }),
      makeFinding({ file: "b.ts", severity: "medium", line: 2 }),
      makeFinding({ file: "c.ts", severity: "low", line: 3 }),
    ]),
  );
  const lines = output.split("\n");
  assert.equal(lines.length, 3);
  assert.equal(
    lines[0],
    "::error file=src/a.ts,line=3,title=SLOP002 empty-catch (high)::Bad %25 thing%0Anext Fix: Fix it.",
  );
  assert.match(lines[1] ?? "", /^::warning file=b\.ts,line=2,title=SLOP004 debug-leftover \(medium\)::/);
  assert.match(lines[2] ?? "", /^::notice file=c\.ts,line=3/);
  assert.equal(formatGithub(makeResult([])), "");
});

test("github: commas and colons in properties are escaped", () => {
  const output = formatGithub(makeResult([makeFinding({ file: "a,b:c.ts", ruleName: "x,y" })]));
  assert.match(output, /file=a%2Cb%3Ac\.ts,line=3/);
  assert.match(output, /title=SLOP004 x%2Cy \(medium\)/);
});
