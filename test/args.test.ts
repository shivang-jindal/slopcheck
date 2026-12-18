import test from "node:test";
import assert from "node:assert/strict";
import { parseArgs, UsageError } from "../src/args.ts";

test("args: defaults to the current directory", () => {
  const options = parseArgs([]);
  assert.equal(options.path, ".");
  assert.equal(options.json, false);
  assert.equal(options.noColor, false);
  assert.equal(options.diff, undefined);
});

test("args: accepts a positional path", () => {
  assert.equal(parseArgs(["src"]).path, "src");
});

test("args: parses --flag value pairs", () => {
  const options = parseArgs([
    "src",
    "--diff",
    "origin/main...HEAD",
    "--min-severity",
    "low",
    "--config",
    "custom.json",
  ]);
  assert.equal(options.path, "src");
  assert.equal(options.diff, "origin/main...HEAD");
  assert.equal(options.minSeverity, "low");
  assert.equal(options.config, "custom.json");
});

test("args: parses --flag=value forms", () => {
  const options = parseArgs([
    "--diff=main...HEAD",
    "--min-severity=medium",
    "--config=slopcheck.json",
    "--json",
    "--no-color",
  ]);
  assert.equal(options.diff, "main...HEAD");
  assert.equal(options.minSeverity, "medium");
  assert.equal(options.config, "slopcheck.json");
  assert.equal(options.json, true);
  assert.equal(options.noColor, true);
});

test("args: rejects an invalid severity", () => {
  assert.throws(() => parseArgs(["--min-severity", "critical"]), UsageError);
});

test("args: parses --explain in both forms", () => {
  assert.equal(parseArgs(["--explain", "SLOP002"]).explain, "SLOP002");
  assert.equal(parseArgs(["--explain=empty-catch"]).explain, "empty-catch");
  assert.throws(() => parseArgs(["--explain"]), UsageError);
});

test("args: parses baseline flags", () => {
  const options = parseArgs(["--baseline", "b.json", "--update-baseline"]);
  assert.equal(options.baseline, "b.json");
  assert.equal(options.updateBaseline, true);
  assert.equal(parseArgs(["--baseline=c.json"]).baseline, "c.json");
  assert.equal(parseArgs([]).updateBaseline, false);
});

test("args: --staged is a flag, and conflicts with --diff", () => {
  assert.equal(parseArgs(["--staged"]).staged, true);
  assert.equal(parseArgs([]).staged, false);
  assert.throws(() => parseArgs(["--staged", "--diff", "HEAD~1...HEAD"]), UsageError);
});

test("args: rejects unknown options", () => {
  assert.throws(() => parseArgs(["--wat"]), UsageError);
});

test("args: rejects a flag without a value", () => {
  assert.throws(() => parseArgs(["--diff"]), UsageError);
});

test("args: rejects more than one path", () => {
  assert.throws(() => parseArgs(["a", "b"]), UsageError);
});
