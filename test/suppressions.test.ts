import test from "node:test";
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { scan } from "../src/engine.ts";
import { isSuppressed, parseSuppressions } from "../src/suppressions.ts";
import { fullConfig, isolatedConfig, makeTempDir } from "./helpers.ts";

test("parse: no markers means no suppressions", () => {
  const parsed = parseSuppressions(["const a = 1;", "// just a comment"]);
  assert.equal(parsed.file, undefined);
  assert.equal(parsed.lines.size, 0);
});

test("parse: next-line, line and file markers", () => {
  const parsed = parseSuppressions([
    "// slopcheck-ignore-next-line",
    "code();",
    "// slopcheck-ignore-line SLOP004",
    "// slopcheck-ignore-file SLOP009, slop010",
  ]);
  assert.equal(parsed.lines.get(2), null);
  assert.equal(parsed.lines.get(3)?.has("SLOP004"), true);
  assert.equal(parsed.file?.has("SLOP009"), true);
  assert.equal(parsed.file?.has("SLOP010"), true);
});

test("parse: # comments work and markers must be a comment of their own", () => {
  const parsed = parseSuppressions([
    '# slopcheck-ignore-next-line SLOP002',
    "code();",
    'const text = "// slopcheck-ignore-next-line";',
    "code(); // slopcheck-ignore-line",
  ]);
  assert.equal(parsed.lines.get(2)?.has("SLOP002"), true);
  assert.equal(parsed.lines.get(4), undefined);
  assert.equal(parsed.lines.get(5), undefined);
});

test("parse: repeated markers merge, and an all-rules marker wins", () => {
  const merged = parseSuppressions([
    "// slopcheck-ignore-next-line SLOP004",
    "// slopcheck-ignore-line SLOP009",
    "code();",
  ]);
  assert.deepEqual([...(merged.lines.get(2) ?? [])].sort(), ["SLOP004", "SLOP009"]);

  const all = parseSuppressions([
    "// slopcheck-ignore-next-line SLOP004",
    "// slopcheck-ignore-line",
    "code();",
  ]);
  assert.equal(all.lines.get(2), null);
});

test("parse: a next-line marker on the last line is ignored", () => {
  const parsed = parseSuppressions(["code();", "// slopcheck-ignore-next-line"]);
  assert.equal(parsed.lines.size, 0);
});

test("isSuppressed matches rule ids case-insensitively", () => {
  const parsed = parseSuppressions(["// slopcheck-ignore-next-line slop004", "code();"]);
  assert.equal(isSuppressed(parsed, 2, "SLOP004"), true);
  assert.equal(isSuppressed(parsed, 2, "SLOP009"), false);
  assert.equal(isSuppressed(parsed, 3, "SLOP004"), false);
});

test("engine: a next-line marker hides exactly one finding", async () => {
  const directory = await makeTempDir();
  await writeFile(
    path.join(directory, "app.ts"),
    ["// slopcheck-ignore-next-line", 'console.log("a");', 'console.log("b");'].join("\n"),
  );
  const result = await scan({ root: directory, config: isolatedConfig("SLOP004") });
  assert.deepEqual(result.findings.map((finding) => finding.line), [3]);
  assert.equal(result.ignored, 1);
  assert.equal(result.total, 1);
});

test("engine: a rule list suppresses only the named rule", async () => {
  const directory = await makeTempDir();
  await writeFile(
    path.join(directory, "app.ts"),
    ["// slopcheck-ignore-next-line SLOP009", 'console.log("x"); // TODO'].join("\n"),
  );
  const debug = await scan({ root: directory, config: isolatedConfig("SLOP004") });
  assert.deepEqual(debug.findings.map((finding) => finding.ruleId), ["SLOP004"]);
  assert.equal(debug.ignored, 0);

  const todo = await scan({ root: directory, config: isolatedConfig("SLOP009") });
  assert.deepEqual(todo.findings, []);
  assert.equal(todo.ignored, 1);
});

test("engine: a file marker hides findings on every line", async () => {
  const directory = await makeTempDir();
  await writeFile(
    path.join(directory, "app.ts"),
    ["// slopcheck-ignore-file SLOP004", 'console.log("a");', 'console.log("b");'].join("\n"),
  );
  const result = await scan({ root: directory, config: isolatedConfig("SLOP004") });
  assert.deepEqual(result.findings, []);
  assert.equal(result.ignored, 2);
});

test("engine: ignoring one rule leaves the others in the same file", async () => {
  const directory = await makeTempDir();
  await writeFile(
    path.join(directory, "app.ts"),
    ["// slopcheck-ignore-next-line SLOP004", 'console.log("x"); // TODO'].join("\n"),
  );
  const result = await scan({ root: directory, config: fullConfig() });
  assert.equal(result.findings.some((finding) => finding.ruleId === "SLOP004"), false);
  assert.equal(result.findings.some((finding) => finding.ruleId === "SLOP009"), true);
});
