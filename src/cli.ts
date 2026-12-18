#!/usr/bin/env node
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs, HELP_TEXT, STAGED_DIFF_RANGE, UsageError } from "./args.ts";
import { applyBaseline, baselineFingerprints, loadBaseline, writeBaseline } from "./baseline.ts";
import { loadConfig } from "./config.ts";
import { scan } from "./engine.ts";
import { explainRule, listRules, renderRuleDocs } from "./explain.ts";
import { applyFixes } from "./fix.ts";
import { formatGithub, formatJson, formatLsp, formatSarif, formatText } from "./report.ts";
import { SEVERITY_RANK } from "./types.ts";
import { VERSION } from "./version.ts";

export async function main(argv: readonly string[] = process.argv): Promise<number> {
  try {
    const options = parseArgs(argv.slice(2));
    if (options.help) {
      process.stdout.write(HELP_TEXT);
      return 0;
    }
    if (options.version) {
      process.stdout.write(`${VERSION}\n`);
      return 0;
    }
    if (options.explain !== undefined) {
      const output =
        options.explain.toLowerCase() === "all" ? listRules() : explainRule(options.explain);
      process.stdout.write(`${output}\n`);
      return 0;
    }
    if (options.docs) {
      process.stdout.write(`${renderRuleDocs()}\n`);
      return 0;
    }

    const loaded = await loadConfig(options.config, process.cwd());
    for (const warning of loaded.warnings) {
      process.stderr.write(`slopcheck: warning: ${warning}.\n`);
    }

    const minSeverity = options.minSeverity ?? loaded.config.minSeverity;
    const config = { ...loaded.config, minSeverity };
    const baselinePath = options.baseline ?? loaded.config.baseline ?? undefined;
    if (options.updateBaseline && baselinePath === undefined) {
      throw new UsageError(
        '--update-baseline needs a baseline file: pass --baseline <file> or set "baseline" in slopcheck.json.',
      );
    }

    const scanOptions = {
      root: path.resolve(options.path),
      config,
      diffRange: options.staged ? STAGED_DIFF_RANGE : options.diff,
    };
    const scanned = await scan(scanOptions);

    let result = scanned;
    if (baselinePath !== undefined) {
      const file = path.resolve(baselinePath);
      if (options.updateBaseline) {
        const written = await writeBaseline(file, scanned.findings);
        process.stderr.write(
          `slopcheck: baseline updated: ${baselinePath} (${written} fingerprint(s)).\n`,
        );
        result = applyBaseline(scanned, baselineFingerprints(scanned.findings), minSeverity);
      } else {
        result = applyBaseline(scanned, await loadBaseline(file), minSeverity);
      }
    }

    if (options.fix) {
      const targets = result.findings.filter(
        (finding) => finding.fixEdit && SEVERITY_RANK[finding.severity] >= SEVERITY_RANK[minSeverity],
      );
      if (targets.length > 0) {
        const applied = await applyFixes(result.root, targets);
        if (applied.fixed > 0) {
          const files = applied.changes.map((change) => `${change.file} (${change.rules.join(", ")})`).join(", ");
          process.stderr.write(
            `slopcheck: fixed ${applied.fixed} finding(s) in ${applied.filesChanged} file(s): ${files}.\n`,
          );
        }
        if (applied.skipped > 0) {
          process.stderr.write(`slopcheck: could not apply ${applied.skipped} fix(es).\n`);
        }
        if (applied.fixed > 0) {
          const rescanned = await scan(scanOptions);
          result =
            baselinePath === undefined
              ? rescanned
              : applyBaseline(rescanned, await loadBaseline(path.resolve(baselinePath)), minSeverity);
        }
      }
    }

    const color =
      !options.json &&
      !options.sarif &&
      !options.lsp &&
      !options.github &&
      !options.noColor &&
      process.stdout.isTTY === true &&
      process.env.NO_COLOR === undefined;
    const reportOptions = { color, minSeverity, version: VERSION };
    const output = options.sarif
      ? formatSarif(result, reportOptions)
      : options.lsp
        ? formatLsp(result, reportOptions)
        : options.github
          ? formatGithub(result)
          : options.json
            ? formatJson(result, reportOptions)
            : formatText(result, reportOptions);

    process.stdout.write(`${output}\n`);
    return result.failing > 0 ? 1 : 0;
  } catch (error) {
    if (error instanceof UsageError) {
      process.stderr.write(`slopcheck: ${error.message}\n\n`);
      process.stderr.write(HELP_TEXT);
      return 2;
    }
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`slopcheck: ${message}\n`);
    return 2;
  }
}

const entry = process.argv[1] ? path.resolve(process.argv[1]) : "";
const self = path.resolve(fileURLToPath(import.meta.url));
const isWindows = process.platform === "win32";
const isEntry =
  entry !== "" && (isWindows ? entry.toLowerCase() === self.toLowerCase() : entry === self);

if (isEntry) {
  process.exitCode = await main();
}
