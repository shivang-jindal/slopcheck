import test from "node:test";
import assert from "node:assert/strict";
import { appendFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { getDiffAddedLines, getRepoPrefix, parseUnifiedDiff } from "../src/diff.ts";
import { scan } from "../src/engine.ts";
import { fullConfig, hasGit, makeTempDir, runGit } from "./helpers.ts";

test("parseUnifiedDiff collects added lines and skips deleted files", () => {
  const diff = [
    "diff --git a/src/a.ts b/src/a.ts",
    "index 111..222 100644",
    "--- a/src/a.ts",
    "+++ b/src/a.ts",
    "@@ -1,2 +1,3 @@",
    " const a = 1;",
    "+const b = 2;",
    " const c = 3;",
    "diff --git a/src/deleted.ts b/src/deleted.ts",
    "--- a/src/deleted.ts",
    "+++ /dev/null",
    "@@ -1 +0,0 @@",
    "-old",
    "diff --git a/src/new.ts b/src/new.ts",
    "--- /dev/null",
    "+++ b/src/new.ts",
    "@@ -0,0 +1,2 @@",
    "+line one",
    "+line two",
  ].join("\n");

  const files = parseUnifiedDiff(diff);
  assert.deepEqual([...files.get("src/a.ts") ?? []], [2]);
  assert.equal(files.has("src/deleted.ts"), false);
  assert.deepEqual([...files.get("src/new.ts") ?? []], [1, 2]);
});

test("parseUnifiedDiff handles multiple hunks in one file", () => {
  const diff = [
    "diff --git a/x.ts b/x.ts",
    "--- a/x.ts",
    "+++ b/x.ts",
    "@@ -1,1 +1,2 @@",
    " keep",
    "+added one",
    "@@ -20,1 +21,2 @@",
    " keep again",
    "+added two",
  ].join("\n");
  const files = parseUnifiedDiff(diff);
  assert.deepEqual([...files.get("x.ts") ?? []], [2, 22]);
});

test("parseUnifiedDiff unquotes git paths", () => {
  const diff = [
    "diff --git a/src/space name.ts b/src/space name.ts",
    "--- a/src/space name.ts",
    "+++ b/src/space name.ts",
    "@@ -0,0 +1 @@",
    "+hello",
  ].join("\n");
  const files = parseUnifiedDiff(diff);
  assert.deepEqual([...files.keys()], ["src/space name.ts"]);
});

test("diff mode only reports added lines", { skip: !hasGit }, async () => {
  const directory = await makeTempDir();
  const file = path.join(directory, "app.ts");
  await writeFile(
    file,
    [
      "export function old() {",
      '  console.log("old debug");',
      "  return 1;",
      "}",
      "",
    ].join("\n"),
  );
  runGit(directory, "init", "-b", "main");
  runGit(directory, "add", ".");
  runGit(
    directory,
    "-c",
    "user.name=slopcheck test",
    "-c",
    "user.email=test@example.com",
    "commit",
    "-m",
    "initial",
  );

  await appendFile(
    file,
    ["export function broken() {", "  // TODO: implement", "}", ""].join("\n"),
  );
  runGit(directory, "add", ".");
  runGit(
    directory,
    "-c",
    "user.name=slopcheck test",
    "-c",
    "user.email=test@example.com",
    "commit",
    "-m",
    "add a stub",
  );

  const added = getDiffAddedLines(directory, "HEAD~1...HEAD");
  assert.deepEqual([...added.get("app.ts") ?? []], [5, 6, 7]);

  const result = await scan({ root: directory, config: fullConfig(), diffRange: "HEAD~1...HEAD" });
  assert.ok(
    result.findings.some((finding) => finding.ruleId === "SLOP001" && finding.line === 5),
    "the added stub should be flagged",
  );
  assert.equal(
    result.findings.some((finding) => finding.ruleId === "SLOP004"),
    false,
    "the unchanged console.log must not be flagged",
  );
});

test("getRepoPrefix returns the subdirectory path, empty at the root", { skip: !hasGit }, async () => {
  const directory = await makeTempDir();
  runGit(directory, "init", "-b", "main");
  await mkdir(path.join(directory, "packages", "app"), { recursive: true });
  assert.equal(getRepoPrefix(directory), "");
  assert.equal(getRepoPrefix(path.join(directory, "packages", "app")), "packages/app");
});

test("diff mode in a subdirectory attributes paths to the scan root", { skip: !hasGit }, async () => {
  const directory = await makeTempDir();
  const nested = path.join(directory, "packages", "app");
  await mkdir(nested, { recursive: true });
  const nestedFile = path.join(nested, "app.ts");
  const topFile = path.join(directory, "top.ts");
  await writeFile(nestedFile, "export const a = 1;\n");
  await writeFile(topFile, "export const b = 1;\n");
  runGit(directory, "init", "-b", "main");
  runGit(directory, "add", ".");
  runGit(
    directory,
    "-c",
    "user.name=slopcheck test",
    "-c",
    "user.email=test@example.com",
    "commit",
    "-m",
    "initial",
  );

  await appendFile(nestedFile, "// TODO: implement\n");
  await appendFile(topFile, "// TODO: implement\n");
  runGit(directory, "add", ".");
  runGit(
    directory,
    "-c",
    "user.name=slopcheck test",
    "-c",
    "user.email=test@example.com",
    "commit",
    "-m",
    "add stubs",
  );

  const result = await scan({ root: nested, config: fullConfig(), diffRange: "HEAD~1...HEAD" });
  assert.ok(result.findings.length > 0);
  assert.ok(result.findings.every((finding) => finding.file === "app.ts"));
});

test("a staged diff only reports the index, not unstaged edits", { skip: !hasGit }, async () => {
  const directory = await makeTempDir();
  const file = path.join(directory, "app.ts");
  await writeFile(file, "export const a = 1;\n");
  runGit(directory, "init", "-b", "main");
  runGit(directory, "add", ".");
  runGit(
    directory,
    "-c",
    "user.name=slopcheck test",
    "-c",
    "user.email=test@example.com",
    "commit",
    "-m",
    "initial",
  );

  await appendFile(file, "console.log('staged');\n");
  runGit(directory, "add", "app.ts");
  await appendFile(file, "debugger;\n");

  const result = await scan({ root: directory, config: fullConfig(), diffRange: "--cached" });
  const debugFindings = result.findings.filter((finding) => finding.snippet === "debugger;");
  assert.deepEqual(debugFindings, [], "the unstaged debugger must not be reported");
  assert.ok(
    result.findings.some((finding) => finding.ruleId === "SLOP004" && finding.line === 2),
    "the staged console.log should be reported",
  );
});

test("an invalid git range is a clear error", { skip: !hasGit }, async () => {
  const directory = await makeTempDir();
  runGit(directory, "init", "-b", "main");
  assert.throws(
    () => getDiffAddedLines(directory, "origin/main...HEAD"),
    /git diff origin\/main\.\.\.HEAD failed/,
  );
});
