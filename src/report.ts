import type { ScanResult } from "./engine.ts";
import type { Severity } from "./types.ts";
import { scoreLabel } from "./score.ts";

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

export function formatText(result: ScanResult, options: ReportOptions): string {
  const color = options.color;
  const out: string[] = [];

  const mode = result.diffRange ? `diff ${result.diffRange}` : "whole tree";
  out.push(
    `${paint(`slopcheck ${options.version}`, CODES.bold, color)}  ${paint("·", CODES.dim, color)}  ${result.filesScanned} file(s) scanned  ${paint("·", CODES.dim, color)}  ${mode}`,
  );

  if (result.findings.length === 0) {
    out.push("");
    out.push(
      paint(
        `OK  No slop found in ${result.filesScanned} file(s). Slop score: 0/100 (clean).`,
        CODES.green,
        color,
      ),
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

  out.push("");
  out.push(paint("Summary", CODES.bold, color));
  out.push(`  ${paint("high", CODES.red, color)}    ${result.counts.high}`);
  out.push(`  ${paint("medium", CODES.yellow, color)}  ${result.counts.medium}`);
  out.push(`  ${paint("low", CODES.cyan, color)}     ${result.counts.low}`);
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

export function formatJson(result: ScanResult, options: ReportOptions): string {
  return JSON.stringify(
    {
      version: options.version,
      mode: result.diffRange ? "diff" : "tree",
      diffRange: result.diffRange ?? null,
      root: result.root,
      filesScanned: result.filesScanned,
      minSeverity: options.minSeverity,
      score: result.score,
      scoreLabel: scoreLabel(result.score),
      counts: result.counts,
      total: result.total,
      failing: result.failing,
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
