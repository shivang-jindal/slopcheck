import test from "node:test";
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { loadConfig } from "../src/config.ts";
import { makeTempDir } from "./helpers.ts";

test("loadConfig returns defaults when slopcheck.json is absent", async () => {
  const directory = await makeTempDir();
  const loaded = await loadConfig(undefined, directory);
  assert.equal(loaded.path, null);
  assert.deepEqual(loaded.config, { ignore: [], rules: {}, minSeverity: "high", baseline: null });
});

test("loadConfig reads ignore, rule severities and minSeverity", async () => {
  const directory = await makeTempDir();
  await writeFile(
    path.join(directory, "slopcheck.json"),
    JSON.stringify({
      ignore: ["dist/**", "vendor/"],
      rules: {
        SLOP004: "off",
        SLOP010: "high",
        SLOP009: { severity: "medium" },
      },
      minSeverity: "low",
      baseline: ".slopcheck-baseline.json",
    }),
  );
  const loaded = await loadConfig(undefined, directory);
  assert.equal(loaded.config.minSeverity, "low");
  assert.equal(loaded.config.baseline, ".slopcheck-baseline.json");
  assert.deepEqual(loaded.config.ignore, ["dist/**", "vendor/"]);
  assert.equal(loaded.config.rules.SLOP004, "off");
  assert.equal(loaded.config.rules.SLOP010, "high");
  assert.equal(loaded.config.rules.SLOP009, "medium");
  assert.ok(loaded.path?.endsWith("slopcheck.json"));
});

test("loadConfig resolves an explicit relative path", async () => {
  const directory = await makeTempDir();
  await writeFile(path.join(directory, "custom.json"), JSON.stringify({ minSeverity: "medium" }));
  const loaded = await loadConfig("custom.json", directory);
  assert.equal(loaded.config.minSeverity, "medium");
});

test("loadConfig rejects a missing explicit config", async () => {
  const directory = await makeTempDir();
  await assert.rejects(() => loadConfig("nope.json", directory), /Config file not found/);
});

test("loadConfig rejects invalid JSON", async () => {
  const directory = await makeTempDir();
  await writeFile(path.join(directory, "slopcheck.json"), "{ not json");
  await assert.rejects(() => loadConfig(undefined, directory), /Invalid JSON/);
});

test("loadConfig rejects an invalid severity", async () => {
  const directory = await makeTempDir();
  await writeFile(path.join(directory, "slopcheck.json"), JSON.stringify({ rules: { SLOP001: "critical" } }));
  await assert.rejects(() => loadConfig(undefined, directory), /must be "off"/);
});

test("loadConfig warns about unknown rule ids", async () => {
  const directory = await makeTempDir();
  await writeFile(
    path.join(directory, "slopcheck.json"),
    JSON.stringify({ rules: { SLOP999: "high", SLOP001: "off" } }),
  );
  const loaded = await loadConfig(undefined, directory);
  assert.deepEqual(loaded.warnings, ['unknown rule "SLOP999" in config']);
});

test("loadConfig rejects an invalid baseline", async () => {
  const directory = await makeTempDir();
  await writeFile(path.join(directory, "slopcheck.json"), JSON.stringify({ baseline: 42 }));
  await assert.rejects(() => loadConfig(undefined, directory), /"baseline" must be a non-empty file path/);
});

test("loadConfig rejects a non-array ignore", async () => {
  const directory = await makeTempDir();
  await writeFile(path.join(directory, "slopcheck.json"), JSON.stringify({ ignore: "dist" }));
  await assert.rejects(() => loadConfig(undefined, directory), /"ignore" must be an array/);
});
