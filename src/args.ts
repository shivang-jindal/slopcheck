import { isSeverity, type Severity } from "./types.ts";
import { VERSION } from "./version.ts";

export class UsageError extends Error {}

export interface CliOptions {
  path: string;
  diff?: string;
  staged: boolean;
  json: boolean;
  sarif: boolean;
  lsp: boolean;
  github: boolean;
  noColor: boolean;
  minSeverity?: Severity;
  config?: string;
  explain?: string;
  docs: boolean;
  baseline?: string;
  updateBaseline: boolean;
  fix: boolean;
  help: boolean;
  version: boolean;
}

export const STAGED_DIFF_RANGE = "--cached";

export const HELP_TEXT = `slopcheck ${VERSION}
ESLint for AI-generated slop. Fails CI when a diff contains the classic
signatures of machine-generated half-work: stubs, swallowed errors, debug
leftovers, placeholder copy and duplicated blocks.

Usage:
  slopcheck [path] [options]

Arguments:
  path                   File or directory to scan (default: .)

Options:
  --diff <git range>     Only scan added lines in a range, e.g. origin/main...HEAD
  --staged               Only scan lines staged for commit (pre-commit hook)
  --json                 Print a machine-readable JSON report
  --sarif                Print a SARIF 2.1.0 report for GitHub code scanning
  --lsp                  Print LSP-style diagnostics (0-based ranges) as JSON
  --github               Print GitHub Actions annotations
  --min-severity <level> low | medium | high (default: high)
  --config <file>        Config file (default: slopcheck.json if present)
  --explain <rule>       Explain one rule with examples, or "all" to list them
  --docs                 Print the full Markdown rule reference
  --baseline <file>      Suppress findings recorded in a baseline file
  --update-baseline      Rewrite the baseline file with the current findings
  --fix                  Delete the lines behind the safest findings, then rescan
  --no-color             Disable ANSI colors
  -h, --help             Show this help
  -v, --version          Print the version

Exit codes:
  0  no findings at or above the minimum severity
  1  findings at or above the minimum severity
  2  usage, config or scan error

Docs: https://github.com/shivang-jindal/slopcheck
`;

function takeValue(args: string[], index: number, flag: string): string {
  const value = args[index + 1];
  if (value === undefined || value.startsWith("-")) {
    throw new UsageError(`${flag} needs a value.`);
  }
  return value;
}

export function parseArgs(argv: readonly string[]): CliOptions {
  const options: CliOptions = {
    path: ".",
    staged: false,
    json: false,
    sarif: false,
    lsp: false,
    github: false,
    updateBaseline: false,
    fix: false,
    noColor: false,
    docs: false,
    help: false,
    version: false,
  };
  const positionals: string[] = [];
  const args = argv.slice();

  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    if (arg === "--") {
      positionals.push(...args.slice(index + 1));
      break;
    }
    if (arg === "-h" || arg === "--help") {
      options.help = true;
    } else if (arg === "-v" || arg === "--version") {
      options.version = true;
    } else if (arg === "--json") {
      options.json = true;
    } else if (arg === "--sarif") {
      options.sarif = true;
    } else if (arg === "--lsp") {
      options.lsp = true;
    } else if (arg === "--github") {
      options.github = true;
    } else if (arg === "--no-color") {
      options.noColor = true;
    } else if (arg === "--diff") {
      options.diff = takeValue(args, index, "--diff");
      index++;
    } else if (arg.startsWith("--diff=")) {
      options.diff = arg.slice("--diff=".length);
    } else if (arg === "--staged") {
      options.staged = true;
    } else if (arg === "--min-severity") {
      const value = takeValue(args, index, "--min-severity");
      if (!isSeverity(value)) throw new UsageError(`Invalid severity: ${value}`);
      options.minSeverity = value;
      index++;
    } else if (arg.startsWith("--min-severity=")) {
      const value = arg.slice("--min-severity=".length);
      if (!isSeverity(value)) throw new UsageError(`Invalid severity: ${value}`);
      options.minSeverity = value;
    } else if (arg === "--config") {
      options.config = takeValue(args, index, "--config");
      index++;
    } else if (arg.startsWith("--config=")) {
      options.config = arg.slice("--config=".length);
    } else if (arg === "--explain") {
      options.explain = takeValue(args, index, "--explain");
      index++;
    } else if (arg.startsWith("--explain=")) {
      options.explain = arg.slice("--explain=".length);
    } else if (arg === "--docs") {
      options.docs = true;
    } else if (arg === "--baseline") {
      options.baseline = takeValue(args, index, "--baseline");
      index++;
    } else if (arg.startsWith("--baseline=")) {
      options.baseline = arg.slice("--baseline=".length);
    } else if (arg === "--update-baseline") {
      options.updateBaseline = true;
    } else if (arg === "--fix") {
      options.fix = true;
    } else if (arg.startsWith("-")) {
      throw new UsageError(`Unknown option: ${arg}`);
    } else {
      positionals.push(arg);
    }
  }

  if (positionals.length > 1) {
    throw new UsageError(`Expected at most one path, got: ${positionals.join(" ")}`);
  }
  if (options.staged && options.diff !== undefined) {
    throw new UsageError("--staged and --diff cannot be combined.");
  }
  if (options.json && options.sarif) {
    throw new UsageError("--json and --sarif cannot be combined.");
  }
  if (options.lsp && (options.json || options.sarif)) {
    throw new UsageError("--lsp cannot be combined with --json or --sarif.");
  }
  if (options.github && (options.json || options.sarif || options.lsp)) {
    throw new UsageError("--github cannot be combined with --json, --sarif or --lsp.");
  }
  if (options.fix && options.updateBaseline) {
    throw new UsageError("--fix and --update-baseline cannot be combined; fix first, then refresh the baseline.");
  }
  if (positionals[0]) options.path = positionals[0];
  return options;
}
