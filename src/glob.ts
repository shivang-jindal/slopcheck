/** Path matching shared by .gitignore handling and slopcheck.json `ignore` globs. */

export function normalizePath(value: string): string {
  return value.replace(/\\/g, "/").replace(/^\.\//, "");
}

function escapeRegExpChar(char: string): string {
  return /[\\^$.*+?()[\]{}|]/.test(char) ? `\\${char}` : char;
}

/** Translate a glob (without anchors) to a regular expression source string. */
function globToSource(glob: string): string {
  let source = "";
  for (let i = 0; i < glob.length; i++) {
    const char = glob[i];
    if (char === "*") {
      if (glob[i + 1] === "*") {
        i++;
        if (glob[i + 1] === "/") {
          i++;
          // `**/` matches zero or more directories.
          source += "(?:[^/]+/)*";
        } else {
          source += ".*";
        }
      } else {
        source += "[^/]*";
      }
    } else if (char === "?") {
      source += "[^/]";
    } else {
      source += escapeRegExpChar(char);
    }
  }
  return source;
}

/**
 * Match one path against one gitignore-style pattern.
 * Supports `*`, `**`, `?`, leading `/`, trailing `/` (directory) and no-slash
 * patterns that match at any depth. Negation is handled by `isIgnored`.
 */
export function matchesPattern(path: string, rawPattern: string): boolean {
  const target = normalizePath(path).replace(/^\/+/, "");
  let pattern = normalizePath(rawPattern).trim();
  if (!pattern || pattern.startsWith("#")) return false;
  if (pattern.startsWith("!")) pattern = pattern.slice(1);

  let directoryOnly = false;
  if (pattern.endsWith("/")) {
    directoryOnly = true;
    pattern = pattern.slice(0, -1);
  }
  if (pattern.startsWith("/")) pattern = pattern.slice(1);
  if (!pattern) return false;

  const anchored = pattern.includes("/");
  const prefix = anchored ? "^" : "(?:^|/)";
  const suffix = directoryOnly ? "(?:/.*)?$" : "(?:$|/)";
  return new RegExp(prefix + globToSource(pattern) + suffix).test(target);
}

/** Apply an ordered gitignore-style list, honoring `!` negation. */
export function isIgnored(path: string, patterns: readonly string[]): boolean {
  let ignored = false;
  for (const raw of patterns) {
    const pattern = raw.trim();
    if (!pattern || pattern.startsWith("#")) continue;
    const negated = pattern.startsWith("!");
    if (matchesPattern(path, pattern)) ignored = !negated;
  }
  return ignored;
}

export function hasNegation(patterns: readonly string[]): boolean {
  return patterns.some((pattern) => pattern.trim().startsWith("!"));
}

/** Minimal .gitignore reader: comments, blank lines and negation are supported. */
export function parseGitignore(contents: string): string[] {
  const patterns: string[] = [];
  for (const raw of contents.split(/\r?\n/)) {
    let line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    // Escaped leading `#` or `!` is a literal character.
    if (line.startsWith("\\#") || line.startsWith("\\!")) line = line.slice(1);
    else if (line.startsWith("!")) {
      patterns.push(`!${line.slice(1).trim()}`);
      continue;
    }
    // Trailing spaces are ignored unless escaped; dropping them is enough for basic use.
    patterns.push(line.replace(/\s+$/, ""));
  }
  return patterns;
}
