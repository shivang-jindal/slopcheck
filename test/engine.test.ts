import test from "node:test";
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { scan } from "../src/engine.ts";
import { fullConfig, makeTempDir } from "./helpers.ts";

test("tree scan respects .gitignore", async () => {
  const directory = await makeTempDir();
  await writeFile(path.join(directory, ".gitignore"), "ignored.ts\n");
  await writeFile(path.join(directory, "ignored.ts"), "// TODO: implement\n");
  await writeFile(path.join(directory, "kept.ts"), "// TODO: implement\n");
  const result = await scan({ root: directory, config: fullConfig() });
  assert.ok(result.findings.length > 0);
  assert.ok(result.findings.every((finding) => finding.file === "kept.ts"));
});

test("tree scan skips binary files", async () => {
  const directory = await makeTempDir();
  await writeFile(path.join(directory, "binary.ts"), Buffer.from([0x00, 0x01, 0x02, 0x00]));
  const result = await scan({ root: directory, config: fullConfig() });
  assert.equal(result.filesScanned, 0);
  assert.equal(result.total, 0);
});

test("tree scan skips unknown extensions", async () => {
  const directory = await makeTempDir();
  await writeFile(path.join(directory, "notes.txt"), "TODO: implement\n");
  const result = await scan({ root: directory, config: fullConfig() });
  assert.equal(result.filesScanned, 0);
});

test("an explicitly named file is scanned regardless of extension", async () => {
  const directory = await makeTempDir();
  const file = path.join(directory, "notes.txt");
  await writeFile(file, "TODO: implement\n");
  const result = await scan({ root: file, config: fullConfig() });
  assert.equal(result.filesScanned, 1);
  assert.equal(result.findings[0]?.ruleId, "SLOP005");
});

test("scanning many files reports every finding, sorted by file", async () => {
  const directory = await makeTempDir();
  const count = 40;
  await Promise.all(
    Array.from({ length: count }, (_, index) =>
      writeFile(
        path.join(directory, `file-${String(index).padStart(2, "0")}.ts`),
        "console.log('x');\n",
      ),
    ),
  );
  const result = await scan({ root: directory, config: fullConfig() });
  assert.equal(result.filesScanned, count);
  assert.equal(result.findings.length, count);
  const files = result.findings.map((finding) => finding.file);
  assert.deepEqual(files, [...files].sort());
});

test("per-rule severity override and off are honored", async () => {
  const directory = await makeTempDir();
  await writeFile(path.join(directory, "app.ts"), "console.log('x');\n");

  const raised = await scan({ root: directory, config: fullConfig({ rules: { SLOP004: "high" } }) });
  assert.equal(raised.findings[0]?.severity, "high");

  const disabled = await scan({ root: directory, config: fullConfig({ rules: { SLOP004: "off" } }) });
  assert.equal(disabled.total, 0);
});

test("counts and failing respect minSeverity", async () => {
  const directory = await makeTempDir();
  await writeFile(
    path.join(directory, "app.ts"),
    ["export function a() {", "  // TODO: implement", "}", "console.log('x');", ""].join("\n"),
  );
  const low = await scan({ root: directory, config: fullConfig({ minSeverity: "low" }) });
  const high = await scan({ root: directory, config: fullConfig({ minSeverity: "high" }) });
  assert.equal(low.total, high.total);
  assert.ok(low.counts.high > 0);
  assert.ok(low.counts.low > 0);
  assert.equal(low.failing, low.total);
  assert.equal(high.failing, high.counts.high);
  assert.ok(high.failing < low.failing);
});
