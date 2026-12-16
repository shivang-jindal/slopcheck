import test from "node:test";
import assert from "node:assert/strict";
import { isIgnored, matchesPattern, parseGitignore } from "../src/glob.ts";

test("glob: dist/** matches nested files", () => {
  assert.equal(matchesPattern("dist/app.js", "dist/**"), true);
  assert.equal(matchesPattern("dist/deep/app.js", "dist/**"), true);
  assert.equal(matchesPattern("src/app.js", "dist/**"), false);
});

test("glob: **/*.ts matches at any depth, including the root", () => {
  assert.equal(matchesPattern("src/app.ts", "**/*.ts"), true);
  assert.equal(matchesPattern("app.ts", "**/*.ts"), true);
  assert.equal(matchesPattern("src/app.js", "**/*.ts"), false);
});

test("glob: a bare pattern matches any path segment", () => {
  assert.equal(matchesPattern("a/b/c.log", "*.log"), true);
  assert.equal(matchesPattern("logs/a/b.txt", "logs"), true);
  assert.equal(matchesPattern("src/logs.ts", "logs"), false);
});

test("glob: trailing slash matches a directory and its contents", () => {
  assert.equal(matchesPattern("vendor", "vendor/"), true);
  assert.equal(matchesPattern("vendor/lib/a.ts", "vendor/"), true);
  assert.equal(matchesPattern("src/vendor.ts", "vendor/"), false);
});

test("isIgnored honors ordered negation", () => {
  const patterns = ["dist/", "!dist/keep.js"];
  assert.equal(isIgnored("dist/app.js", patterns), true);
  assert.equal(isIgnored("dist/keep.js", patterns), false);
  assert.equal(isIgnored("src/app.ts", patterns), false);
});

test("parseGitignore keeps patterns, drops comments and blanks", () => {
  assert.deepEqual(
    parseGitignore("# comment\nnode_modules/\n\n!important.log\n  dist  \n"),
    ["node_modules/", "!important.log", "dist"],
  );
});
