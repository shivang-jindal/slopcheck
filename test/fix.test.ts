import test from "node:test";
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { applyFixes } from "../src/fix.ts";
import type { Finding } from "../src/types.ts";
import { makeTempDir } from "./helpers.ts";

function finding(file: string, line: number, extra: Partial<Finding> = {}): Finding {
  return {
    ruleId: "SLOP003",
    ruleName: "restating-comment",
    severity: "low",
    message: "Comment restates the next line of code.",
    file,
    line,
    snippet: "// fetch user",
    fixEdit: { description: "Delete the restating comment." },
    ...extra,
  };
}

test("fix: deletes whole-line ranges and preserves CRLF and the trailing newline", async () => {
  const directory = await makeTempDir();
  await writeFile(path.join(directory, "app.ts"), "one\r\ntwo\r\nthree\r\nfour\r\n");

  const result = await applyFixes(directory, [finding("app.ts", 2), finding("app.ts", 3, { endLine: 4 })]);
  assert.equal(result.fixed, 2);
  assert.equal(result.skipped, 0);
  assert.equal(result.filesChanged, 1);
  assert.deepEqual(result.changes, [{ file: "app.ts", rules: ["SLOP003"], lines: 3 }]);
  assert.equal(await readFile(path.join(directory, "app.ts"), "utf8"), "one\r\n");
});

test("fix: overlapping ranges merge but every finding counts", async () => {
  const directory = await makeTempDir();
  await writeFile(path.join(directory, "app.ts"), "a\nb\nc\nd\n");
  const result = await applyFixes(directory, [
    finding("app.ts", 2, { endLine: 3 }),
    finding("app.ts", 3, { endLine: 4, ruleId: "SLOP006", ruleName: "commented-out-code" }),
  ]);
  assert.equal(result.fixed, 2);
  assert.deepEqual(result.changes, [{ file: "app.ts", rules: ["SLOP003", "SLOP006"], lines: 3 }]);
  assert.equal(await readFile(path.join(directory, "app.ts"), "utf8"), "a\n");
});

test("fix: an unreadable file is skipped without failing the others", async () => {
  const directory = await makeTempDir();
  await writeFile(path.join(directory, "app.ts"), "a\nb\n");
  const result = await applyFixes(directory, [finding("missing.ts", 1), finding("app.ts", 1)]);
  assert.equal(result.fixed, 1);
  assert.equal(result.skipped, 1);
  assert.equal(result.filesChanged, 1);
});

test("fix: a range past the end of the file is skipped, not clamped into a wrong line", async () => {
  const directory = await makeTempDir();
  await writeFile(path.join(directory, "app.ts"), "a\nb\n");
  const result = await applyFixes(directory, [finding("app.ts", 99)]);
  assert.equal(result.fixed, 0);
  assert.equal(result.skipped, 1);
  assert.equal(await readFile(path.join(directory, "app.ts"), "utf8"), "a\nb\n");
});

test("fix: root may be the scanned file itself", async () => {
  const directory = await makeTempDir();
  const file = path.join(directory, "app.ts");
  await writeFile(file, "keep\ndrop\n");
  const result = await applyFixes(file, [finding("app.ts", 2)]);
  assert.equal(result.fixed, 1);
  assert.equal(await readFile(file, "utf8"), "keep\n");
});

test("fix: findings without an edit are ignored", async () => {
  const directory = await makeTempDir();
  await writeFile(path.join(directory, "app.ts"), "a\n");
  const result = await applyFixes(directory, [finding("app.ts", 1, { fixEdit: undefined })]);
  assert.deepEqual(result, { fixed: 0, skipped: 0, filesChanged: 0, changes: [] });
});
