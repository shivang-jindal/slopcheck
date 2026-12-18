import { readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Finding } from "./types.ts";

export interface FixedFile {
  file: string;
  /** Rule ids whose findings were removed from this file. */
  rules: string[];
  /** Lines deleted from this file. */
  lines: number;
}

export interface FixResult {
  /** Findings removed. */
  fixed: number;
  /** Findings with an edit that could not be applied (unreadable file, bad range). */
  skipped: number;
  filesChanged: number;
  changes: FixedFile[];
}

interface Range {
  start: number;
  end: number;
}

/** Merge overlapping and adjacent 1-based line ranges. */
function mergeRanges(ranges: readonly Range[]): Range[] {
  const sorted = [...ranges].sort((a, b) => a.start - b.start || a.end - b.end);
  const merged: Range[] = [];
  for (const range of sorted) {
    const last = merged[merged.length - 1];
    if (last && range.start <= last.end + 1) last.end = Math.max(last.end, range.end);
    else merged.push({ ...range });
  }
  return merged;
}

/**
 * Apply the whole-line deletions carried by findings. Files are rewritten only
 * when at least one edit lands, preserving the original line ending and the
 * presence of a trailing newline. `root` may be a directory or the single file
 * that was scanned.
 */
export async function applyFixes(root: string, findings: readonly Finding[]): Promise<FixResult> {
  const info = await stat(root).catch(() => null);
  const base = info?.isFile() ? path.dirname(root) : root;

  const byFile = new Map<string, Finding[]>();
  for (const finding of findings) {
    if (!finding.fixEdit) continue;
    const list = byFile.get(finding.file) ?? [];
    list.push(finding);
    byFile.set(finding.file, list);
  }

  const result: FixResult = { fixed: 0, skipped: 0, filesChanged: 0, changes: [] };
  for (const [file, list] of [...byFile.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const absolute = path.join(base, file);
    let text: string;
    try {
      text = await readFile(absolute, "utf8");
    } catch {
      result.skipped += list.length;
      continue;
    }

    const eol = text.includes("\r\n") ? "\r\n" : "\n";
    const lines = text.split(/\r?\n/);
    const ranges: Range[] = [];
    const rules = new Set<string>();
    for (const finding of list) {
      const start = Math.max(1, finding.fixEdit?.startLine ?? finding.line);
      const end = Math.max(start, finding.fixEdit?.endLine ?? finding.endLine ?? finding.line);
      if (start > lines.length) {
        result.skipped++;
        continue;
      }
      ranges.push({ start, end: Math.min(end, lines.length) });
      rules.add(finding.ruleId);
      result.fixed++;
    }

    const merged = mergeRanges(ranges);
    if (merged.length === 0) continue;
    for (const range of [...merged].sort((a, b) => b.start - a.start)) {
      lines.splice(range.start - 1, range.end - range.start + 1);
    }
    await writeFile(absolute, lines.join(eol), "utf8");
    result.filesChanged++;
    result.changes.push({
      file,
      rules: [...rules].sort(),
      lines: merged.reduce((sum, range) => sum + (range.end - range.start + 1), 0),
    });
  }

  return result;
}
