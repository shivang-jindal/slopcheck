#!/usr/bin/env node
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs, HELP_TEXT, STAGED_DIFF_RANGE, UsageError } from "./args.ts";
import { loadConfig } from "./config.ts";
import { scan } from "./engine.ts";
import { explainRule, listRules } from "./explain.ts";
import { formatJson, formatSarif, formatText } from "./report.ts";
import { RULES_BY_ID } from "./rules/index.ts";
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

    const loaded = await loadConfig(options.config, process.cwd());
    for (const ruleId of Object.keys(loaded.config.rules)) {
      if (!RULES_BY_ID.has(ruleId)) {
        process.stderr.write(`slopcheck: warning: unknown rule "${ruleId}" in config.\n`);
      }
    }

    const minSeverity = options.minSeverity ?? loaded.config.minSeverity;
    const config = { ...loaded.config, minSeverity };
    const result = await scan({
      root: path.resolve(options.path),
      config,
      diffRange: options.staged ? STAGED_DIFF_RANGE : options.diff,
    });

    const color =
      !options.json &&
      !options.sarif &&
      !options.noColor &&
      process.stdout.isTTY === true &&
      process.env.NO_COLOR === undefined;
    const reportOptions = { color, minSeverity, version: VERSION };
    const output = options.sarif
      ? formatSarif(result, reportOptions)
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
