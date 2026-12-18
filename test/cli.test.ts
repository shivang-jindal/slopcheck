import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fixture, makeTempDir, repoRoot } from "./helpers.ts";

const cli = path.join(repoRoot, "src", "cli.ts");

function run(args: string[], cwd = repoRoot) {
  return spawnSync(process.execPath, [cli, ...args], { encoding: "utf8", cwd });
}

test("cli: --help prints usage and exits 0", () => {
  const result = run(["--help"]);
  assert.equal(result.status, 0);
  assert.match(result.stdout, /Usage:/);
  assert.match(result.stdout, /--diff <git range>/);
});

test("cli: --version prints the version", () => {
  const result = run(["--version"]);
  assert.equal(result.status, 0);
  assert.equal(result.stdout.trim(), "0.1.0");
});

test("cli: --explain prints one rule and exits 0", () => {
  const result = run(["--explain", "SLOP002"]);
  assert.equal(result.status, 0);
  assert.match(result.stdout, /empty-catch/);
  assert.match(result.stdout, /Instead:/);
});

test("cli: --explain all lists every rule", () => {
  const result = run(["--explain=all"]);
  assert.equal(result.status, 0);
  assert.match(result.stdout, /SLOP001/);
  assert.match(result.stdout, /SLOP010/);
});

test("cli: --docs prints the full rule reference", () => {
  const result = run(["--docs"]);
  assert.equal(result.status, 0);
  assert.match(result.stdout, /# slopcheck rules/);
  assert.match(result.stdout, /## SLOP001 · placeholder-stub/);
  assert.match(result.stdout, /## SLOP010 · magic-fallback/);
});

test("cli: an unknown rule in --explain exits 2", () => {
  const result = run(["--explain", "SLOP999"]);
  assert.equal(result.status, 2);
  assert.match(result.stderr, /Unknown rule/);
});

test("cli: an unknown option exits 2", () => {
  const result = run(["--nope"]);
  assert.equal(result.status, 2);
  assert.match(result.stderr, /Unknown option/);
});

test("cli: --json emits a parseable report", () => {
  const result = run(["fixtures/SLOP007", "--json", "--min-severity", "high"]);
  assert.equal(result.status, 1);
  const report = JSON.parse(result.stdout);
  assert.equal(report.ok, false);
  assert.equal(report.total, 3);
  assert.equal(report.counts.high, 3);
  assert.ok(report.score > 0);
  assert.equal(report.findings[0].file, "bad.ts");
});

test("cli: --sarif emits a parseable SARIF report", () => {
  const result = run(["fixtures/SLOP007", "--sarif"]);
  assert.equal(result.status, 1);
  const report = JSON.parse(result.stdout);
  assert.equal(report.version, "2.1.0");
  assert.equal(report.runs[0].tool.driver.name, "slopcheck");
  assert.equal(report.runs[0].results.length, 3);
  assert.equal(report.runs[0].results[0].level, "error");
  assert.ok(report.runs[0].results[0].locations[0].physicalLocation.region.startLine > 0);
});

test("cli: --staged requires a directory", () => {
  const result = run(["--staged", "fixtures/SLOP004/bad.ts"]);
  assert.equal(result.status, 2);
  assert.match(result.stderr, /requires a directory/);
});

test("cli: --json and --sarif cannot be combined", () => {
  const result = run(["fixtures/SLOP007", "--json", "--sarif"]);
  assert.equal(result.status, 2);
  assert.match(result.stderr, /cannot be combined/);
});

test("cli: low findings pass the default high threshold", () => {
  const result = run(["fixtures/SLOP009"]);
  assert.equal(result.status, 0);
  assert.match(result.stdout, /OK/);
});

test("cli: --min-severity low makes low findings fail", () => {
  const result = run(["fixtures/SLOP009", "--min-severity", "low"]);
  assert.equal(result.status, 1);
});

test("cli: --no-color never emits ANSI escapes", () => {
  const result = run(["fixtures/SLOP004", "--no-color", "--min-severity", "low"]);
  assert.equal(result.stdout.includes("\x1b["), false);
});

test("cli: a config can turn a rule off", async () => {
  const directory = await makeTempDir();
  const configFile = path.join(directory, "slopcheck.json");
  await writeFile(configFile, JSON.stringify({ rules: { SLOP007: "off" } }));
  const result = run(["fixtures/SLOP007", "--config", configFile]);
  assert.equal(result.status, 0);
});

test("cli: --update-baseline freezes findings and new ones still fail", async () => {
  const project = await makeTempDir();
  const store = await makeTempDir();
  const file = path.join(project, "app.ts");
  const baselineFile = path.join(store, "baseline.json");
  await writeFile(file, "console.log('old');\n");

  const update = run([project, "--baseline", baselineFile, "--update-baseline", "--min-severity", "low"]);
  assert.equal(update.status, 0);
  assert.match(update.stderr, /baseline updated/);

  const clean = run([project, "--baseline", baselineFile, "--min-severity", "low"]);
  assert.equal(clean.status, 0);
  assert.match(clean.stdout, /No new slop/);
  assert.match(clean.stdout, /suppressed by baseline/);

  await writeFile(file, "console.log('old');\ndebugger;\n");
  const regressed = run([project, "--baseline", baselineFile, "--min-severity", "low"]);
  assert.equal(regressed.status, 1);
  assert.match(regressed.stdout, /SLOP004/);
});

test("cli: a missing baseline file exits 2", async () => {
  const project = await makeTempDir();
  await writeFile(path.join(project, "app.ts"), "console.log('x');\n");
  const result = run([project, "--baseline", path.join(project, "nope.json")]);
  assert.equal(result.status, 2);
  assert.match(result.stderr, /Baseline file not found/);
});

test("cli: --update-baseline without a baseline path exits 2", async () => {
  const project = await makeTempDir();
  await writeFile(path.join(project, "app.ts"), "console.log('x');\n");
  const result = run([project, "--update-baseline"]);
  assert.equal(result.status, 2);
  assert.match(result.stderr, /--update-baseline needs a baseline file/);
});

test("cli: an unknown rule in config warns without failing", async () => {
  const directory = await makeTempDir();
  const configFile = path.join(directory, "slopcheck.json");
  await writeFile(configFile, JSON.stringify({ rules: { SLOP999: "high" } }));
  const result = run(["fixtures/SLOP009", "--config", configFile]);
  assert.equal(result.status, 0);
  assert.match(result.stderr, /unknown rule "SLOP999"/);
});

test("cli: --github emits workflow annotations", () => {
  const result = run(["fixtures/SLOP007", "--github"]);
  assert.equal(result.status, 1);
  const lines = result.stdout.trim().split("\n");
  assert.equal(lines.length, 3);
  assert.match(lines[0] ?? "", /^::error file=bad\.ts,line=2,title=SLOP007 generic-error \(high\)::/);
});

test("cli: --github cannot be combined with --sarif", () => {
  const result = run(["fixtures/SLOP007", "--github", "--sarif"]);
  assert.equal(result.status, 2);
  assert.match(result.stderr, /cannot be combined/);
});

test("cli: --lsp emits parseable LSP diagnostics", () => {
  const result = run(["fixtures/SLOP007", "--lsp"]);
  assert.equal(result.status, 1);
  const report = JSON.parse(result.stdout);
  assert.equal(report.format, "lsp-diagnostics/v1");
  assert.equal(report.publishes.length, 1);
  assert.match(report.publishes[0].uri, /bad\.ts$/);
  assert.equal(report.publishes[0].diagnostics.length, 3);
  assert.equal(report.publishes[0].diagnostics[0].severity, 1);
  assert.equal(report.publishes[0].diagnostics[0].code, "SLOP007");
});

test("cli: --lsp cannot be combined with --json", () => {
  const result = run(["fixtures/SLOP007", "--lsp", "--json"]);
  assert.equal(result.status, 2);
  assert.match(result.stderr, /cannot be combined/);
});

test("cli: inline suppression comments are reported as ignored", async () => {
  const project = await makeTempDir();
  await writeFile(
    path.join(project, "app.ts"),
    ["// slopcheck-ignore-next-line", "console.log('x');", "console.log('y');"].join("\n"),
  );
  const result = run([project, "--json", "--min-severity", "low"]);
  assert.equal(result.status, 1);
  const report = JSON.parse(result.stdout);
  assert.equal(report.ignored, 1);
  assert.equal(report.total, 1);
});

test("cli: --fix deletes safe findings and rescans", async () => {
  const project = await makeTempDir();
  const file = path.join(project, "app.ts");
  await writeFile(
    file,
    [
      "// fetch user",
      "const user = fetchUser(id);",
      "// const total = items.reduce(sum);",
      "// if (total > 0) {",
      "//   return total;",
      "// }",
      "debugger;",
      "console.log('kept');",
    ].join("\n") + "\n",
  );

  const result = run([project, "--fix", "--min-severity", "low", "--no-color"]);
  assert.equal(result.status, 1, "the console.log finding remains");
  assert.match(result.stderr, /fixed 3 finding\(s\) in 1 file\(s\)/);

  const fixed = await readFile(file, "utf8");
  assert.doesNotMatch(fixed, /fetch user/);
  assert.doesNotMatch(fixed, /debugger/);
  assert.doesNotMatch(fixed, /const total/);
  assert.match(fixed, /console\.log\('kept'\)/);
  assert.match(fixed, /const user = fetchUser\(id\);/);
});

test("cli: --fix and --update-baseline cannot be combined", async () => {
  const project = await makeTempDir();
  const result = run([project, "--fix", "--update-baseline", "--baseline", path.join(project, "b.json")]);
  assert.equal(result.status, 2);
  assert.match(result.stderr, /cannot be combined/);
});

test("cli: a missing config file exits 2", () => {
  const result = run(["fixtures/SLOP007", "--config", "does-not-exist.json"]);
  assert.equal(result.status, 2);
  assert.match(result.stderr, /Config file not found/);
});

test("cli: a missing path exits 2", () => {
  const result = run(["definitely-not-here"]);
  assert.equal(result.status, 2);
  assert.match(result.stderr, /Path not found/);
});
