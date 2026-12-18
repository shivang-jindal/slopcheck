import { commentContent } from "./rules/helpers.ts";

/**
 * Inline suppressions parsed from comment lines:
 *
 *   // slopcheck-ignore-next-line
 *   // slopcheck-ignore-next-line SLOP004, SLOP009
 *   // slopcheck-ignore-line SLOP010
 *   // slopcheck-ignore-file
 *
 * A marker with no rule ids suppresses every rule. Markers are only honored
 * on their own comment line (`//` or `#`), never inside string literals or
 * trailing after code.
 */
export interface Suppressions {
  /** Rules ignored for the whole file; null means every rule. */
  file?: Set<string> | null;
  /** 1-based line number to ignored rules; null means every rule. */
  lines: Map<number, Set<string> | null>;
}

const MARKER = /slopcheck-ignore-(next-line|line|file)\b(.*)$/i;

/** Rule ids after the marker, or null when the marker names none (all rules). */
function parseRuleList(rest: string): Set<string> | null {
  const ids = [...rest.matchAll(/SLOP\d{3}/gi)].map((match) => match[0].toUpperCase());
  return ids.length === 0 ? null : new Set(ids);
}

function merge(
  existing: Set<string> | null | undefined,
  incoming: Set<string> | null,
): Set<string> | null {
  if (existing === null || incoming === null) return null;
  const merged = new Set(existing ?? []);
  for (const id of incoming) merged.add(id);
  return merged;
}

export function parseSuppressions(texts: readonly string[]): Suppressions {
  const lines = new Map<number, Set<string> | null>();
  let file: Set<string> | null | undefined;

  texts.forEach((text, index) => {
    const content = commentContent(text);
    if (content === null) return;
    const marker = MARKER.exec(content);
    if (!marker) return;

    const kind = marker[1]?.toLowerCase();
    const rules = parseRuleList(marker[2] ?? "");
    if (kind === "file") {
      file = file === undefined ? rules : merge(file, rules);
      return;
    }
    const line = index + 1;
    const target = kind === "next-line" ? line + 1 : line;
    if (target > texts.length) return;
    lines.set(target, merge(lines.get(target), rules));
  });

  return { ...(file === undefined ? {} : { file }), lines };
}

export function isSuppressed(
  suppressions: Suppressions,
  line: number,
  ruleId: string,
): boolean {
  const id = ruleId.toUpperCase();
  const matches = (entry: Set<string> | null | undefined): boolean =>
    entry !== undefined && (entry === null || entry.has(id));

  if (matches(suppressions.file)) return true;
  return matches(suppressions.lines.get(line));
}
