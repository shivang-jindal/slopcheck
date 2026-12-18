/** Shared helpers for the rules. All heuristics are deliberately conservative. */

export function isTestFile(relPath: string): boolean {
  const value = relPath.replace(/\\/g, "/");
  return (
    /(^|\/)(tests?|__tests__|specs?)(\/|$)/i.test(value) ||
    /\.(test|spec)\.[a-z0-9]+$/i.test(value) ||
    /_(test|spec)\.(?:go|py|rb|ts|js|tsx|jsx)$/i.test(value)
  );
}

/**
 * Remove string contents and comments while keeping code and braces.
 * Used for brace counting and for matching code-only patterns.
 */
export function stripStringsAndComments(line: string): string {
  let output = "";
  let quote: string | null = null;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (quote !== null) {
      if (char === "\\") {
        i++;
        output += " ";
        continue;
      }
      if (char === quote) quote = null;
      output += " ";
      continue;
    }
    if (char === '"' || char === "'" || char === "`") {
      quote = char;
      output += " ";
      continue;
    }
    if (char === "/" && line[i + 1] === "/") break;
    if (char === "#" && (i === 0 || /\s/.test(line[i - 1]))) break;
    output += char;
  }
  return output;
}

/**
 * Blank out string literal contents while keeping code and comments.
 * Used to look for markers in code or comments without matching text data.
 */
export function maskStringContents(line: string): string {
  let output = "";
  let quote: string | null = null;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (quote !== null) {
      if (char === "\\") {
        i++;
        output += "  ";
      } else if (char === quote) {
        quote = null;
        output += char;
      } else {
        output += " ";
      }
      continue;
    }
    if (char === '"' || char === "'" || char === "`") {
      quote = char;
      output += char;
      continue;
    }
    if (char === "/" && line[i + 1] === "/") {
      output += line.slice(i);
      break;
    }
    if (char === "#" && (i === 0 || /\s/.test(line[i - 1]))) {
      output += line.slice(i);
      break;
    }
    output += char;
  }
  return output;
}

/** Remove a trailing line comment but keep string literals intact. */
export function stripLineComment(line: string): string {
  let quote: string | null = null;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (quote !== null) {
      if (char === "\\") i++;
      else if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'" || char === "`") {
      quote = char;
      continue;
    }
    if (char === "/" && line[i + 1] === "/") return line.slice(0, i);
    if (char === "#" && (i === 0 || /\s/.test(line[i - 1]))) return line.slice(0, i);
  }
  return line;
}

/** Content of a line comment, or null when the line is not a line comment. */
export function commentContent(line: string): string | null {
  const trimmed = line.trim();
  if (trimmed.startsWith("//") && !trimmed.startsWith("///") && !trimmed.startsWith("//!")) {
    return trimmed.slice(2).trim();
  }
  if (trimmed.startsWith("#") && !trimmed.startsWith("#!")) {
    return trimmed.slice(1).trim();
  }
  return null;
}

export function truncate(value: string, max: number): string {
  return value.length <= max ? value : `${value.slice(0, max - 1)}…`;
}
