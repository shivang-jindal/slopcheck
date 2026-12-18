import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { RULES_BY_ID } from "./rules/index.ts";
import { isSeverity, type Severity } from "./types.ts";

export type RuleSetting = Severity | "off";

export interface ResolvedConfig {
  ignore: string[];
  rules: Record<string, RuleSetting>;
  minSeverity: Severity;
  /** Baseline file of known findings, or null. */
  baseline: string | null;
}

export interface ConfigLoadResult {
  config: ResolvedConfig;
  path: string | null;
  warnings: string[];
}

export function defaultConfig(): ResolvedConfig {
  return { ignore: [], rules: {}, minSeverity: "high", baseline: null };
}

function isRuleSetting(value: unknown): value is RuleSetting {
  return value === "off" || isSeverity(value);
}

interface ParsedConfig {
  config: ResolvedConfig;
  warnings: string[];
}

function parseConfig(raw: unknown, file: string): ParsedConfig {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error(`Config ${file} must be a JSON object.`);
  }
  const input = raw as Record<string, unknown>;
  const config = defaultConfig();

  if (input.ignore !== undefined) {
    if (!Array.isArray(input.ignore) || input.ignore.some((item) => typeof item !== "string")) {
      throw new Error(`Config ${file}: "ignore" must be an array of strings.`);
    }
    config.ignore = input.ignore as string[];
  }

  if (input.rules !== undefined) {
    if (input.rules === null || typeof input.rules !== "object" || Array.isArray(input.rules)) {
      throw new Error(`Config ${file}: "rules" must be an object.`);
    }
    for (const [ruleId, value] of Object.entries(input.rules as Record<string, unknown>)) {
      let setting: unknown = value;
      if (value !== null && typeof value === "object" && !Array.isArray(value)) {
        setting = (value as Record<string, unknown>).severity;
      }
      if (!isRuleSetting(setting)) {
        throw new Error(
          `Config ${file}: rule "${ruleId}" must be "off", "low", "medium", "high", or { "severity": ... }.`,
        );
      }
      config.rules[ruleId] = setting;
    }
  }
  const warnings = Object.keys(config.rules)
    .filter((ruleId) => !RULES_BY_ID.has(ruleId))
    .map((ruleId) => `unknown rule "${ruleId}" in config`);

  if (input.minSeverity !== undefined) {
    if (!isSeverity(input.minSeverity)) {
      throw new Error(`Config ${file}: "minSeverity" must be "low", "medium" or "high".`);
    }
    config.minSeverity = input.minSeverity;
  }

  if (input.baseline !== undefined) {
    if (typeof input.baseline !== "string" || input.baseline.trim() === "") {
      throw new Error(`Config ${file}: "baseline" must be a non-empty file path.`);
    }
    config.baseline = input.baseline;
  }

  return { config, warnings };
}

/**
 * Load slopcheck.json from `cwd` (or an explicit path). An explicit missing
 * file is an error; an absent default file is fine.
 */
export async function loadConfig(
  explicitPath?: string,
  cwd: string = process.cwd(),
): Promise<ConfigLoadResult> {
  const file = explicitPath
    ? path.resolve(cwd, explicitPath)
    : path.join(cwd, "slopcheck.json");

  if (!existsSync(file)) {
    if (explicitPath) throw new Error(`Config file not found: ${file}`);
    return { config: defaultConfig(), path: null, warnings: [] };
  }

  let contents: string;
  try {
    contents = await readFile(file, "utf8");
  } catch (error) {
    throw new Error(`Could not read config ${file}: ${(error as Error).message}`);
  }

  let raw: unknown;
  try {
    raw = JSON.parse(contents);
  } catch (error) {
    throw new Error(`Invalid JSON in config ${file}: ${(error as Error).message}`);
  }

  const parsed = parseConfig(raw, file);
  return { config: parsed.config, path: file, warnings: parsed.warnings };
}
