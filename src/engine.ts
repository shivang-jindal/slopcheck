import { stat, readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { getDiffAddedLines, getRepoPrefix } from "./diff.ts";
import { hasNegation, isIgnored, normalizePath, parseGitignore } from "./glob.ts";
import { ALL_RULES } from "./rules/index.ts";
import { computeScore } from "./score.ts";
import { isSuppressed, parseSuppressions } from "./suppressions.ts";
import { SEVERITY_RANK, type Finding, type RuleContext, type Severity, type SourceLine } from "./types.ts";
import type { ResolvedConfig } from "./config.ts";
import { truncate } from "./rules/helpers.ts";

const MAX_FILE_BYTES = 2 * 1024 * 1024;
/** Files read at once. IO-bound, so this is about hiding latency, not CPU. */
const IO_CONCURRENCY = 16;

const TEXT_EXTENSIONS = new Set([
  ".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".mts", ".cts",
  ".py", ".rb", ".go", ".rs", ".java", ".kt", ".kts", ".cs", ".php", ".swift",
  ".c", ".h", ".cc", ".cpp", ".cxx", ".hpp", ".hh",
  ".sh", ".bash", ".zsh", ".fish", ".lua",
  ".vue", ".svelte", ".astro",
  ".json", ".jsonc", ".yml", ".yaml", ".toml", ".ini",
  ".md", ".mdx", ".css", ".scss", ".sass", ".less", ".html", ".htm",
  ".sql", ".graphql", ".gql", ".proto", ".xml",
]);

const SKIP_NAMES = new Set([
  "package-lock.json",
  "pnpm-lock.yaml",
  "yarn.lock",
  "bun.lockb",
  "composer.lock",
  "Cargo.lock",
  "poetry.lock",
  "Gemfile.lock",
]);

export interface ScanOptions {
  root: string;
  config: ResolvedConfig;
  diffRange?: string;
}

export interface ScanResult {
  root: string;
  diffRange?: string;
  filesScanned: number;
  findings: Finding[];
  score: number;
  counts: Record<Severity, number>;
  total: number;
  failing: number;
  /** Findings hidden by a baseline file. */
  suppressed: number;
  /** Findings hidden by inline `slopcheck-ignore-*` comments. */
  ignored: number;
}

function isSkippedName(relPath: string): boolean {
  const base = relPath.split("/").pop() ?? relPath;
  return SKIP_NAMES.has(base) || /\.min\.(?:js|css)$/i.test(base) || base.endsWith(".map");
}

function isTextCandidate(relPath: string): boolean {
  if (isSkippedName(relPath)) return false;
  return TEXT_EXTENSIONS.has(path.extname(relPath).toLowerCase());
}

async function buildIgnorePatterns(root: string, config: ResolvedConfig): Promise<string[]> {
  const patterns = [".git/", "node_modules/", ".hg/", ".svn/"];
  try {
    const contents = await readFile(path.join(root, ".gitignore"), "utf8");
    patterns.push(...parseGitignore(contents));
  } catch {
    // A missing .gitignore is expected; keep the built-in ignores.
  }
  patterns.push(...config.ignore);
  return patterns;
}

async function discoverFiles(
  root: string,
  patterns: readonly string[],
  pruneIgnored: boolean,
): Promise<string[]> {
  const files: string[] = [];

  const walk = async (directory: string, relDirectory: string): Promise<void> => {
    let entries;
    try {
      entries = await readdir(directory, { withFileTypes: true });
    } catch {
      // Ignore unreadable directories instead of failing the whole scan.
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (entry.name === ".git" || entry.name === "node_modules") continue;
      const rel = relDirectory ? `${relDirectory}/${entry.name}` : entry.name;
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        if (pruneIgnored && isIgnored(rel, patterns)) continue;
        await walk(path.join(directory, entry.name), rel);
      } else if (entry.isFile()) {
        if (isIgnored(rel, patterns)) continue;
        if (!isTextCandidate(rel)) continue;
        files.push(rel);
      }
    }
  };

  await walk(root, "");
  return files;
}

async function loadLines(
  absolutePath: string,
  addedLines: Set<number> | null,
): Promise<SourceLine[] | null> {
  const info = await stat(absolutePath).catch(() => null);
  if (!info?.isFile() || info.size > MAX_FILE_BYTES) return null;

  const buffer = await readFile(absolutePath);
  if (buffer.includes(0)) return null;

  return buffer
    .toString("utf8")
    .split(/\r?\n/)
    .map((text, index) => ({
      number: index + 1,
      text,
      added: addedLines === null ? true : addedLines.has(index + 1),
    }));
}

/** Run `fn` over `items` with at most `limit` promises in flight, preserving order. */
async function mapLimit<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

function hasAddedLine(lines: readonly SourceLine[], start: number, end: number): boolean {
  const from = Math.max(1, start);
  const to = Math.min(lines.length, Math.max(end, start));
  for (let line = from; line <= to; line++) {
    if (lines[line - 1]?.added) return true;
  }
  return false;
}

function scanLines(
  relPath: string,
  lines: SourceLine[],
  config: ResolvedConfig,
  output: Finding[],
): number {
  const context: RuleContext = {
    relPath,
    lines,
    text: lines.map((line) => line.text).join("\n"),
  };
  const suppressions = parseSuppressions(lines.map((line) => line.text));
  let ignored = 0;

  for (const rule of ALL_RULES) {
    const setting = config.rules[rule.id] ?? rule.defaultSeverity;
    if (setting === "off") continue;

    for (const item of rule.check(context)) {
      const endLine = item.endLine ?? item.line;
      if (!hasAddedLine(lines, item.line, endLine)) continue;
      if (isSuppressed(suppressions, item.line, rule.id)) {
        ignored++;
        continue;
      }
      output.push({
        ruleId: rule.id,
        ruleName: rule.name,
        severity: setting,
        message: item.message,
        file: relPath,
        line: item.line,
        column: item.column,
        endLine: item.endLine,
        snippet: truncate((lines[item.line - 1]?.text ?? "").trim(), 160),
        fix: item.fix,
        fixEdit: item.fixEdit,
      });
    }
  }
  return ignored;
}

export async function scan(options: ScanOptions): Promise<ScanResult> {
  const root = path.resolve(options.root);
  const info = await stat(root).catch(() => null);
  if (!info) throw new Error(`Path not found: ${root}`);

  const rootDirectory = info.isDirectory() ? root : path.dirname(root);
  const patterns = await buildIgnorePatterns(rootDirectory, options.config);
  const findings: Finding[] = [];
  let filesScanned = 0;
  let ignored = 0;

  if (info.isDirectory()) {
    const collect = async (relPath: string, added: Set<number> | null): Promise<void> => {
      const lines = await loadLines(path.join(root, relPath), added);
      if (!lines) return;
      filesScanned++;
      ignored += scanLines(relPath, lines, options.config, findings);
    };

    if (options.diffRange) {
      const diff = getDiffAddedLines(root, options.diffRange);
      // git reports paths from the repository root; the scan root may be nested.
      const prefix = getRepoPrefix(root);
      const targets: Array<{ relPath: string; added: Set<number> }> = [];
      for (const [rawPath, added] of diff) {
        let relPath = normalizePath(rawPath);
        if (prefix) {
          if (!relPath.startsWith(`${prefix}/`)) continue;
          relPath = relPath.slice(prefix.length + 1);
        }
        if (added.size === 0 || isIgnored(relPath, patterns) || !isTextCandidate(relPath)) continue;
        targets.push({ relPath, added });
      }
      await mapLimit(targets, IO_CONCURRENCY, (target) => collect(target.relPath, target.added));
    } else {
      const files = await discoverFiles(root, patterns, !hasNegation(patterns));
      await mapLimit(files, IO_CONCURRENCY, (relPath) => collect(relPath, null));
    }
  } else {
    if (options.diffRange) {
      throw new Error("--diff/--staged requires a directory path, not a file.");
    }
    const relPath = path.basename(root);
    const lines = await loadLines(root, null);
    if (!lines) throw new Error(`Not a readable text file: ${root}`);
    filesScanned = 1;
    ignored = scanLines(relPath, lines, options.config, findings);
  }

  const seen = new Set<string>();
  const unique = findings.filter((finding) => {
    const key = `${finding.ruleId}:${finding.file}:${finding.line}:${finding.message}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  unique.sort(
    (a, b) =>
      a.file.localeCompare(b.file) ||
      a.line - b.line ||
      a.ruleId.localeCompare(b.ruleId) ||
      a.message.localeCompare(b.message),
  );

  const counts: Record<Severity, number> = { low: 0, medium: 0, high: 0 };
  for (const finding of unique) counts[finding.severity]++;
  const failing = unique.filter(
    (finding) => SEVERITY_RANK[finding.severity] >= SEVERITY_RANK[options.config.minSeverity],
  ).length;

  return {
    root,
    diffRange: options.diffRange,
    filesScanned,
    findings: unique,
    score: computeScore(unique, filesScanned),
    counts,
    total: unique.length,
    failing,
    suppressed: 0,
    ignored,
  };
}
