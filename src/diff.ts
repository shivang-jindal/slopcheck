import { spawnSync } from "node:child_process";
import path from "node:path";
import { normalizePath } from "./glob.ts";

/** Map of repo-relative path -> set of added line numbers (1-based). */
export type AddedLines = Map<string, Set<number>>;

function unquoteGitPath(value: string): string {
  const bytes: number[] = [];
  for (let i = 0; i < value.length; i++) {
    const char = value[i];
    if (char !== "\\") {
      bytes.push(...Buffer.from(char, "utf8"));
      continue;
    }
    const next = value[++i];
    if (next === undefined) break;
    if (/[0-7]/.test(next)) {
      const octal = next + (value[i + 1] ?? "") + (value[i + 2] ?? "");
      i += 2;
      bytes.push(Number.parseInt(octal, 8));
    } else {
      const escapes: Record<string, string> = {
        n: "\n",
        r: "\r",
        t: "\t",
        '"': '"',
        "\\": "\\",
      };
      bytes.push(...Buffer.from(escapes[next] ?? next, "utf8"));
    }
  }
  return Buffer.from(bytes).toString("utf8");
}

function normalizeDiffPath(raw: string): string | null {
  let value = raw.trim();
  if (!value || value === "/dev/null") return null;
  if (value.startsWith('"') && value.endsWith('"')) {
    value = unquoteGitPath(value.slice(1, -1));
  }
  if (value.startsWith("b/") || value.startsWith("a/")) value = value.slice(2);
  return value.replace(/\\/g, "/");
}

/**
 * Parse `git diff --unified=0` output into added line numbers per file.
 * Deleted files and binary diffs are skipped.
 */
export function parseUnifiedDiff(diff: string): AddedLines {
  const files: AddedLines = new Map();
  let current: Set<number> | null = null;
  let newLine = 0;
  let inHunk = false;

  for (const line of diff.split(/\r?\n/)) {
    if (line.startsWith("diff --git ")) {
      current = null;
      inHunk = false;
      continue;
    }
    if (line.startsWith("+++ ")) {
      const path = normalizeDiffPath(line.slice(4));
      if (path === null) {
        current = null;
        continue;
      }
      current = files.get(path) ?? new Set<number>();
      files.set(path, current);
      inHunk = false;
      continue;
    }
    if (line.startsWith("@@")) {
      const match = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
      if (match) {
        newLine = Number(match[1]);
        inHunk = true;
      }
      continue;
    }
    if (!inHunk || current === null) continue;
    if (line.startsWith("+")) {
      current.add(newLine);
      newLine++;
    } else if (line.startsWith(" ")) {
      newLine++;
    }
    // '-' lines do not advance the new-file counter; '\ No newline' is ignored.
  }
  return files;
}

/**
 * Path of `dir` relative to its git repository root, "" when it is the root
 * (or when git is unavailable). Diff paths are repo-relative, so a scan rooted
 * in a subdirectory has to strip this prefix before touching files.
 */
export function getRepoPrefix(dir: string): string {
  const result = spawnSync("git", ["-C", dir, "rev-parse", "--show-toplevel"], {
    encoding: "utf8",
  });
  if (result.status !== 0 || !result.stdout) return "";
  const repoRoot = path.resolve(result.stdout.trim());
  const relative = path.relative(repoRoot, path.resolve(dir));
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) return "";
  return normalizePath(relative);
}

/** Run `git diff` for a range and return only the added lines. */
export function getDiffAddedLines(repoDir: string, range: string): AddedLines {
  const result = spawnSync(
    "git",
    ["-C", repoDir, "diff", "--unified=0", "--no-color", "--no-ext-diff", range],
    { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );
  if (result.error) {
    throw new Error(`Could not run git: ${result.error.message}`);
  }
  if (result.status !== 0) {
    const detail = (result.stderr || "").trim() || `exit code ${result.status}`;
    throw new Error(`git diff ${range} failed: ${detail}`);
  }
  return parseUnifiedDiff(result.stdout);
}
