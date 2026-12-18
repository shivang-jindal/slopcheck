import path from "node:path";
import { pathToFileURL } from "node:url";
import type { ScanResult } from "./engine.ts";
import { findingFingerprint } from "./fingerprint.ts";
import { ALL_RULES } from "./rules/index.ts";
import type { Finding, Severity } from "./types.ts";
import { SEVERITY_WEIGHTS, scoreLabel } from "./score.ts";

const HOMEPAGE = "https://github.com/shivang-jindal/slopcheck";

export interface ReportOptions {
  color: boolean;
  minSeverity: Severity;
  version: string;
}

const CODES = {
  reset: "\x1b[0m",
  bold: "\x1b[1m",
  dim: "\x1b[2m",
  red: "\x1b[31m",
  yellow: "\x1b[33m",
  cyan: "\x1b[36m",
  green: "\x1b[32m",
  magenta: "\x1b[35m",
};

function paint(text: string, code: string, enabled: boolean): string {
  return enabled ? `${code}${text}${CODES.reset}` : text;
}

function severityColor(severity: Severity): string {
  if (severity === "high") return CODES.red;
  if (severity === "medium") return CODES.yellow;
  return CODES.cyan;
}

function severityWeight(counts: Record<Severity, number>): number {
  return (
    counts.high * SEVERITY_WEIGHTS.high +
    counts.medium * SEVERITY_WEIGHTS.medium +
    counts.low * SEVERITY_WEIGHTS.low
  );
}

/** Per-file finding counts, heaviest files first. Empty when one file or less. */
function fileBreakdown(findings: readonly Finding[]): string[] {
  const byFile = new Map<string, Record<Severity, number>>();
  for (const finding of findings) {
    const counts = byFile.get(finding.file) ?? { low: 0, medium: 0, high: 0 };
    counts[finding.severity]++;
    byFile.set(finding.file, counts);
  }
  if (byFile.size < 2) return [];

  const entries = [...byFile.entries()].sort(
    ([fileA, countsA], [fileB, countsB]) =>
      severityWeight(countsB) - severityWeight(countsA) || fileA.localeCompare(fileB),
  );
  const shown = entries.slice(0, 10);
  const width = Math.min(Math.max(...shown.map(([file]) => file.length)), 48);
  const lines = shown.map(([file, counts]) => {
    const parts: string[] = [];
    for (const severity of ["high", "medium", "low"] as const) {
      if (counts[severity] > 0) parts.push(`${counts[severity]} ${severity}`);
    }
    return `  ${file.padEnd(width)}  ${parts.join(" · ")}`;
  });
  if (entries.length > shown.length) {
    lines.push(`  … and ${entries.length - shown.length} more file(s)`);
  }
  return lines;
}

export function formatText(result: ScanResult, options: ReportOptions): string {
  const color = options.color;
  const out: string[] = [];

  const mode = result.diffRange ? `diff ${result.diffRange}` : "whole tree";
  out.push(
    `${paint(`slopcheck ${options.version}`, CODES.bold, color)}  ${paint("·", CODES.dim, color)}  ${result.filesScanned} file(s) scanned  ${paint("·", CODES.dim, color)}  ${mode}`,
  );

  if (result.findings.length === 0) {
    const notes: string[] = [];
    if (result.suppressed > 0) notes.push(`${result.suppressed} suppressed by baseline`);
    if (result.ignored > 0) notes.push(`${result.ignored} suppressed inline`);
    const headline =
      notes.length > 0
        ? `OK  No new slop in ${result.filesScanned} file(s) (${notes.join(", ")}).`
        : `OK  No slop found in ${result.filesScanned} file(s).`;
    out.push("");
    out.push(
      paint(`${headline} Slop score: ${result.score}/100 (${scoreLabel(result.score)}).`, CODES.green, color),
    );
    return out.join("\n");
  }

  let currentFile = "";
  for (const finding of result.findings) {
    if (finding.file !== currentFile) {
      currentFile = finding.file;
      out.push("");
      out.push(paint(currentFile, CODES.bold, color));
    }
    const location = finding.column ? `${finding.line}:${finding.column}` : `${finding.line}`;
    const severity = finding.severity.padEnd(6);
    out.push(
      `  ${location.padStart(7)}  ${paint(severity, severityColor(finding.severity), color)} ${paint(finding.ruleId, CODES.magenta, color)}  ${finding.message}`,
    );
    if (finding.snippet) out.push(`           ${paint(finding.snippet, CODES.dim, color)}`);
    if (finding.fix) out.push(`           ${paint(`fix: ${finding.fix}`, CODES.dim, color)}`);
  }

  const breakdown = fileBreakdown(result.findings);
  if (breakdown.length > 0) {
    out.push("");
    out.push(paint("By file", CODES.bold, color));
    out.push(...breakdown);
  }

  out.push("");
  out.push(paint("Summary", CODES.bold, color));
  out.push(`  ${paint("high", CODES.red, color)}    ${result.counts.high}`);
  out.push(`  ${paint("medium", CODES.yellow, color)}  ${result.counts.medium}`);
  out.push(`  ${paint("low", CODES.cyan, color)}     ${result.counts.low}`);
  if (result.suppressed > 0) {
    out.push(`  ${paint(`baseline: ${result.suppressed} suppressed`, CODES.dim, color)}`);
  }
  if (result.ignored > 0) {
    out.push(`  ${paint(`inline: ${result.ignored} suppressed`, CODES.dim, color)}`);
  }
  out.push("");
  out.push(
    `Slop score: ${paint(`${result.score}/100`, CODES.bold, color)} (${scoreLabel(result.score)})`,
  );

  if (result.failing > 0) {
    out.push(
      paint(
        `FAIL  ${result.failing} finding(s) at or above "${options.minSeverity}" severity.`,
        CODES.red,
        color,
      ),
    );
  } else {
    out.push(
      paint(
        `OK  No findings at or above "${options.minSeverity}" severity.`,
        CODES.green,
        color,
      ),
    );
  }
  return out.join("\n");
}

/** Fields shared by the JSON and SARIF reports. */
function summaryOf(result: ScanResult) {
  return {
    score: result.score,
    scoreLabel: scoreLabel(result.score),
    counts: result.counts,
    total: result.total,
    failing: result.failing,
    suppressed: result.suppressed,
    ignored: result.ignored,
  };
}

const SARIF_LEVEL: Record<Severity, "error" | "warning" | "note"> = {
  high: "error",
  medium: "warning",
  low: "note",
};

/** SARIF 2.1.0 for GitHub code scanning and other SARIF consumers. */
export function formatSarif(result: ScanResult, options: ReportOptions): string {
  const ruleIndex = new Map(ALL_RULES.map((rule, index) => [rule.id, index]));
  const rules = ALL_RULES.map((rule) => ({
    id: rule.id,
    name: rule.name,
    shortDescription: { text: rule.description },
    fullDescription: { text: rule.description },
    defaultConfiguration: { level: SARIF_LEVEL[rule.defaultSeverity] },
    helpUri: `${HOMEPAGE}#rules`,
    help: { text: `${rule.description}\n\nRun: slopcheck --explain ${rule.id}` },
  }));

  const results = result.findings.map((finding) => {
    const region: Record<string, unknown> = {
      startLine: finding.line,
      snippet: { text: finding.snippet },
    };
    if (finding.endLine !== undefined && finding.endLine !== finding.line) {
      region.endLine = finding.endLine;
    }
    if (finding.column !== undefined) region.startColumn = finding.column;

    const index = ruleIndex.get(finding.ruleId);
    return {
      ruleId: finding.ruleId,
      ...(index === undefined ? {} : { ruleIndex: index }),
      level: SARIF_LEVEL[finding.severity],
      message: {
        text: finding.message,
        ...(finding.fix ? { markdown: `${finding.message}\n\n**Fix:** ${finding.fix}` } : {}),
      },
      locations: [
        {
          physicalLocation: {
            artifactLocation: { uri: finding.file, uriBaseId: "%SRCROOT%" },
            region,
          },
        },
      ],
      partialFingerprints: { "slopcheckFingerprint/v1": findingFingerprint(finding) },
      properties: { ruleName: finding.ruleName, severity: finding.severity },
    };
  });

  return JSON.stringify(
    {
      $schema: "https://json.schemastore.org/sarif-2.1.0.json",
      version: "2.1.0",
      runs: [
        {
          tool: {
            driver: {
              name: "slopcheck",
              informationUri: HOMEPAGE,
              version: options.version,
              rules,
            },
          },
          invocations: [{ executionSuccessful: true }],
          results,
          properties: {
            ...summaryOf(result),
            minSeverity: options.minSeverity,
            mode: result.diffRange ? "diff" : "tree",
            diffRange: result.diffRange ?? null,
            filesScanned: result.filesScanned,
          },
        },
      ],
    },
    null,
    2,
  );
}

const LSP_SEVERITY: Record<Severity, 1 | 2 | 3> = {
  high: 1, // Error
  medium: 2, // Warning
  low: 3, // Information
};

/**
 * LSP-shaped diagnostics: one publish entry per file with a `file://` URI,
 * 0-based ranges and numeric severities, so an editor extension can forward
 * them to a language client without translating positions.
 */
export function formatLsp(result: ScanResult, options: ReportOptions): string {
  const publishes = new Map<string, Array<Record<string, unknown>>>();

  for (const finding of result.findings) {
    const uri = pathToFileURL(path.resolve(result.root, finding.file)).href;
    const startLine = Math.max(0, finding.line - 1);
    const endLine = Math.max(startLine, (finding.endLine ?? finding.line) - 1);
    const startCharacter = Math.max(0, (finding.column ?? 1) - 1);
    const endCharacter =
      endLine === startLine ? startCharacter + Math.max(1, finding.snippet.length) : 0;

    const diagnostics = publishes.get(uri) ?? [];
    diagnostics.push({
      range: {
        start: { line: startLine, character: startCharacter },
        end: { line: endLine, character: endCharacter },
      },
      severity: LSP_SEVERITY[finding.severity],
      code: finding.ruleId,
      codeDescription: { href: `${HOMEPAGE}#rules` },
      source: "slopcheck",
      message: finding.fix ? `${finding.message} Fix: ${finding.fix}` : finding.message,
      data: {
        ruleName: finding.ruleName,
        severity: finding.severity,
        fix: finding.fix ?? null,
      },
    });
    publishes.set(uri, diagnostics);
  }

  return JSON.stringify(
    {
      tool: "slopcheck",
      toolVersion: options.version,
      format: "lsp-diagnostics/v1",
      publishes: [...publishes.entries()].map(([uri, diagnostics]) => ({ uri, diagnostics })),
    },
    null,
    2,
  );
}

const GITHUB_LEVEL: Record<Severity, "error" | "warning" | "notice"> = {
  high: "error",
  medium: "warning",
  low: "notice",
};

function escapeGithubData(value: string): string {
  return value.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
}

function escapeGithubProperty(value: string): string {
  return escapeGithubData(value).replace(/:/g, "%3A").replace(/,/g, "%2C");
}

/**
 * GitHub Actions workflow commands: one annotation per finding, so a PR shows
 * the finding on the changed file. There are no line numbers to point at, so
 * annotations are file-level.
 */
export function formatGithub(result: ScanResult): string {
  return result.findings
    .map((finding) => {
      const level = GITHUB_LEVEL[finding.severity];
      const title = escapeGithubProperty(`${finding.ruleId} ${finding.ruleName} (${finding.severity})`);
      const file = escapeGithubProperty(finding.file);
      const message = finding.fix ? `${finding.message} Fix: ${finding.fix}` : finding.message;
      const properties = [`file=${file}`, `line=${finding.line}`];
      if (finding.endLine !== undefined && finding.endLine !== finding.line) {
        properties.push(`endLine=${finding.endLine}`);
      }
      if (finding.column !== undefined) properties.push(`col=${finding.column}`);
      properties.push(`title=${title}`);
      return `::${level} ${properties.join(",")}::${escapeGithubData(message)}`;
    })
    .join("\n");
}

export function formatJson(result: ScanResult, options: ReportOptions): string {
  return JSON.stringify(
    {
      version: options.version,
      mode: result.diffRange ? "diff" : "tree",
      diffRange: result.diffRange ?? null,
      root: result.root,
      filesScanned: result.filesScanned,
      minSeverity: options.minSeverity,
      ...summaryOf(result),
      ok: result.failing === 0,
      findings: result.findings.map((finding) => ({
        ruleId: finding.ruleId,
        ruleName: finding.ruleName,
        severity: finding.severity,
        message: finding.message,
        file: finding.file,
        line: finding.line,
        column: finding.column ?? null,
        endLine: finding.endLine ?? null,
        snippet: finding.snippet,
        fix: finding.fix ?? null,
      })),
    },
    null,
    2,
  );
}
