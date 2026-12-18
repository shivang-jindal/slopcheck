import test from "node:test";
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  applyBaseline,
  baselineFingerprints,
  filterByBaseline,
  loadBaseline,
  writeBaseline,
} from "../src/baseline.ts";
import { findingFingerprint } from "../src/fingerprint.ts";
import { makeFinding, makeResult, makeTempDir } from "./helpers.ts";

test("baseline: fingerprints ignore line moves but not different snippets", () => {
  const moved = findingFingerprint(makeFinding({ line: 99 }));
  assert.equal(findingFingerprint(makeFinding()), moved);
  assert.notEqual(findingFingerprint(makeFinding({ snippet: "debugger;" })), moved);
});

test("baseline: entries are consumed one at a time", () => {
  const findings = [makeFinding(), makeFinding()];
  const oneEntry = filterByBaseline(findings, [findingFingerprint(makeFinding())]);
  assert.equal(oneEntry.suppressed, 1);
  assert.equal(oneEntry.kept.length, 1);

  const twoEntries = filterByBaseline(findings, baselineFingerprints(findings));
  assert.equal(twoEntries.suppressed, 2);
  assert.equal(twoEntries.kept.length, 0);
});

test("baseline: write then load round-trips a sorted document", async () => {
  const directory = await makeTempDir();
  const file = path.join(directory, "nested", "baseline.json");
  const findings = [makeFinding({ snippet: "b" }), makeFinding({ snippet: "a" })];

  const written = await writeBaseline(file, findings);
  assert.equal(written, 2);

  const document = JSON.parse(await readFile(file, "utf8"));
  assert.equal(document.version, 1);
  assert.equal(document.tool, "slopcheck");
  assert.deepEqual(document.fingerprints, [...document.fingerprints].sort());

  const loaded = await loadBaseline(file);
  assert.deepEqual(loaded, baselineFingerprints(findings));
});

test("baseline: load rejects missing, malformed and unsupported files", async () => {
  const directory = await makeTempDir();
  await assert.rejects(
    () => loadBaseline(path.join(directory, "missing.json")),
    /Baseline file not found/,
  );

  const invalidJson = path.join(directory, "invalid.json");
  await writeFile(invalidJson, "{ not json");
  await assert.rejects(() => loadBaseline(invalidJson), /Invalid baseline/);

  const wrongVersion = path.join(directory, "version.json");
  await writeFile(wrongVersion, JSON.stringify({ version: 2, fingerprints: [] }));
  await assert.rejects(() => loadBaseline(wrongVersion), /unsupported version 2/);

  const wrongShape = path.join(directory, "shape.json");
  await writeFile(wrongShape, JSON.stringify({ version: 1, fingerprints: "nope" }));
  await assert.rejects(() => loadBaseline(wrongShape), /array of strings/);
});

test("baseline: applyBaseline recomputes counts, failing and score", () => {
  const suppressed = makeFinding({ severity: "high", snippet: "known" });
  const kept = makeFinding({ severity: "medium", snippet: "new" });
  const original = makeResult([suppressed, kept]);
  const filtered = applyBaseline(original, [findingFingerprint(suppressed)], "high");

  assert.equal(filtered.total, 1);
  assert.equal(filtered.suppressed, 1);
  assert.equal(filtered.counts.high, 0);
  assert.equal(filtered.counts.medium, 1);
  assert.equal(filtered.failing, 0);
  assert.ok(filtered.score < original.score);
});
