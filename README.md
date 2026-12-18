# slopcheck

[![CI](https://github.com/shivang-jindal/slopcheck/actions/workflows/ci.yml/badge.svg)](https://github.com/shivang-jindal/slopcheck/actions/workflows/ci.yml)
[![Node](https://img.shields.io/badge/node-%3E%3D24-brightgreen)](https://nodejs.org)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**ESLint for AI-generated slop.** It fails CI when a diff contains the classic
signatures of machine-generated half-work.

```text
src/api/user.ts
     42  high   SLOP002  Empty catch block swallows the error.
         } catch (error) {}
         fix: Log it with context, rethrow it, or convert it to a typed failure.
```

## Why

AI writes plausible code fast. The failure mode is rarely a syntax error. It is
code that looks finished but isn't: a function that returns `null` with a
`// fix later`, an error swallowed by an empty `catch`, a comment that narrates
the next line, a `console.log` that survives review, `coming soon` shipped as
copy, or the same four lines pasted twice with one variable renamed.

Reviewers are the scarce resource. `slopcheck` is a cheap gate that points at
the lines that deserve a second look before a human spends attention on the
rest. It does not try to detect "AI". It detects the shapes of half-work,
whatever wrote them.

## Requirements

- Node.js 24 or newer (TypeScript runs directly via native type stripping)
- No dependencies, no build step

## Install and run

From this repository:

```bash
node src/cli.ts .
```

Or install the `slopcheck` binary globally from a clone:

```bash
npm install -g .
slopcheck .
```

`npx` works too:

```bash
npx github:shivang-jindal/slopcheck .
```

### Usage

```text
slopcheck [path] [options]

  --diff <git range>     Only scan added lines in a range, e.g. origin/main...HEAD
  --staged               Only scan lines staged for commit (pre-commit hook)
  --json                 Machine-readable report
  --sarif                SARIF 2.1.0 report for GitHub code scanning
  --lsp                  LSP-style diagnostics (0-based ranges) as JSON
  --github               GitHub Actions annotations
  --min-severity <level> low | medium | high (default: high)
  --config <file>        Config file (default: slopcheck.json if present)
  --explain <rule>       Explain one rule with examples, or "all" to list them
  --docs                 Print the full Markdown rule reference
  --baseline <file>      Suppress findings recorded in a baseline file
  --update-baseline      Rewrite the baseline file with the current findings
  --fix                  Delete the lines behind the safest findings, then rescan
  --no-color             Disable ANSI colors
  -h, --help             Show help
  -v, --version          Print the version
```

Exit codes: `0` nothing at or above the threshold, `1` findings at or above the
threshold, `2` usage/config/scan error.

### Diff mode (for pull requests)

```bash
slopcheck . --diff origin/main...HEAD
```

Only added lines are reported. Unchanged legacy code is not blamed on the
current change. Deleted files and binary diffs are skipped. Fetch enough history
for the range to exist (`fetch-depth: 0` in Actions).

The scan root does not have to be the repository root: diff paths are resolved
against the directory you pass, so `slopcheck packages/app --diff main...HEAD`
reports `src/x.ts`, not `packages/app/src/x.ts`, and changes outside the scanned
directory are ignored.

`--staged` is a shortcut for `git diff --cached`: it reports only lines in the
index, which is what a pre-commit hook wants (see
[`examples/pre-commit`](examples/pre-commit)).

### Baseline (freeze existing findings)

Adopting a linter on an old codebase usually means drowning in legacy findings.
Record them once and fail only on new ones:

```bash
slopcheck . --baseline .slopcheck-baseline.json --update-baseline  # freeze
slopcheck . --baseline .slopcheck-baseline.json                    # gate CI
```

Or set `"baseline": ".slopcheck-baseline.json"` in `slopcheck.json` and drop the
flag. A baseline stores fingerprints of `rule + file + flagged text`, so entries
survive line moves and unrelated edits. Entries are consumed one at a time: if
two identical findings were frozen and you fix one, the other is reported again.
Rule changes can invalidate entries; refresh the baseline after upgrading.
Suppressed findings are reported as `suppressed` in the text, JSON and SARIF
output and do not count toward the score.

### Autofix (for the safest rules only)

`--fix` deletes whole lines for the three findings where deletion cannot change
what the program does:

| Rule | Fixed |
| --- | --- |
| SLOP003 | the restating comment line |
| SLOP006 | the whole commented-out code block |
| SLOP004 | a standalone `debugger;` statement |

It never rewrites expressions: a `console.log(user)` that is removed could drop
a getter or a call with side effects, so those stay reported with their fix
hint. Only findings at or above `--min-severity` (after baseline suppression)
are fixed, the file is rescanned, and the normal report and exit code describe
what remains. Review the edit like any other change; `--fix` cannot be combined
with `--update-baseline`.

## Rules

| ID | Name | Severity | Catches |
| --- | --- | --- | --- |
| SLOP001 | placeholder-stub | high | A function body that is only a TODO, a not-implemented throw, or a bare fallback return |
| SLOP002 | empty-catch | high | `catch` blocks and promise rejection handlers that swallow the error without logging or rethrowing |
| SLOP003 | restating-comment | low | A comment whose words are just a subset of the next line's identifiers |
| SLOP004 | debug-leftover | medium | `console.log`, `debugger`, `dbg!`, breakpoints, Python `print` in app code - console output in CLI/script entry points is exempt |
| SLOP005 | placeholder-copy | high | Lorem ipsum, "coming soon", "TODO: implement", "your code here" |
| SLOP006 | commented-out-code | medium | Three or more consecutive comment lines that still look like code |
| SLOP007 | generic-error | high | Thrown errors like "Something went wrong", "Error", "failed" with no context |
| SLOP008 | duplicated-block | medium | A line repeated 4+ times, or a 4-significant-line block repeated in the same file (schema/type property blocks are ignored) |
| SLOP009 | todo-marker | low | TODO, FIXME, XXX, HACK |
| SLOP010 | magic-fallback | low | `call() \|\| 0`, `call() ?? "unknown"` and friends silently masking failure |

Every rule reports `file:line`, a severity, a message and a fix hint. Rules are
honest heuristics, not an AST: see [Limitations](#limitations).

To read a rule's intent, a reported example and a quiet rewrite:

```bash
slopcheck --explain SLOP002      # or by name: --explain empty-catch
slopcheck --explain all          # one line per rule
slopcheck --docs                 # the full Markdown reference
```

[`docs/rules.md`](docs/rules.md) is generated by `--docs` (`npm run docs`) and a
test fails when it falls out of sync with the rule definitions.

## Configuration

Create `slopcheck.json` at the root you scan:

```json
{
  "ignore": ["dist/**", "vendor/**", "fixtures/**"],
  "rules": {
    "SLOP004": "off",
    "SLOP009": "medium",
    "SLOP010": { "severity": "high" }
  },
  "minSeverity": "high"
}
```

- `ignore` uses gitignore-style globs (`*`, `**`, `?`, `dir/`, `!keep`).
- `rules` accepts `"off"`, `"low"`, `"medium"`, `"high"`, or
  `{ "severity": ... }`.
- `minSeverity` is the default threshold; `--min-severity` overrides it.
- `baseline` points at a baseline file; `--baseline` overrides it.
- The root `.gitignore` is respected in tree mode. `.git`, `node_modules`,
  lockfiles and minified assets are always skipped.

### Suppressing a finding

Put a marker on its own comment line (`//` or `#`) when a finding is intentional:

```js
// slopcheck-ignore-next-line
console.log("legacy banner printed on purpose");

// slopcheck-ignore-next-line SLOP009
const retryLimit = 3; // TODO tighten after the migration

// slopcheck-ignore-file SLOP004
```

- `slopcheck-ignore-next-line` suppresses findings on the following line.
- `slopcheck-ignore-line` suppresses findings on that same line.
- `slopcheck-ignore-file` suppresses the whole file.
- Optional rule ids (`SLOP004, SLOP009`) restrict the marker; with no ids it
  covers every rule.

Markers are only read from a comment that is a line of its own - not from a
trailing comment after code and never from a string literal. Suppressed
findings are counted, not hidden: the text report prints `inline: N suppressed`
and JSON/SARIF expose `ignored`.

## GitHub Action

`action.yml` is a composite action. Use it from another repository:

```yaml
name: slopcheck
on: pull_request

permissions:
  contents: read

jobs:
  slopcheck:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
      - uses: shivang-jindal/slopcheck@main
        with:
          diff: origin/${{ github.base_ref }}...HEAD
          min-severity: high
```

A ready-to-copy workflow lives in [`examples/slopcheck.yml`](examples/slopcheck.yml).
Inputs: `path`, `diff`, `min-severity`, `config`, `sarif-file`, `baseline`.

## Sample output

```text
slopcheck 0.1.0  ·  14 file(s) scanned  ·  diff origin/main...HEAD

src/api/user.ts
       42  high   SLOP002  Empty catch block swallows the error.
           } catch (error) {}
           fix: Log it with context, rethrow it, or convert it to a typed failure.

src/components/Empty.tsx
        8  high   SLOP005  Placeholder content: "coming soon" placeholder.
           <p>Coming soon</p>
           fix: Write the real content or remove the placeholder.

src/utils/date.ts
       17  low    SLOP003  Comment restates the next line of code.
           // parse the date
           fix: Explain why the code exists, not what it does.

By file
  src/api/user.ts          1 high
  src/components/Empty.tsx  1 high
  src/utils/date.ts        1 low

Summary
  high    2
  medium  0
  low     1

Slop score: 27/100 (moderate)
FAIL  2 finding(s) at or above "high" severity.
```

Add `--json` for CI tooling, then slice it with `jq`:

```bash
slopcheck . --diff origin/main...HEAD --json \
  | jq -r '.findings[] | "\(.file):\(.line) \(.ruleId) \(.message)"'
```

`--sarif` emits SARIF 2.1.0 with rule descriptors, levels (`high` → `error`,
`medium` → `warning`, `low` → `note`) and stable partial fingerprints, so GitHub
code scanning can track a finding across line moves:

```bash
slopcheck . --diff origin/main...HEAD --sarif > slopcheck.sarif
```

A complete upload workflow lives in
[`examples/slopcheck-sarif.yml`](examples/slopcheck-sarif.yml).

### Editor diagnostics (`--lsp`)

`--lsp` prints JSON shaped like a batch of LSP `publishDiagnostics`
notifications, so an editor extension can forward it without translating
positions:

```json
{
  "tool": "slopcheck",
  "format": "lsp-diagnostics/v1",
  "publishes": [
    {
      "uri": "file:///work/app/src/api.ts",
      "diagnostics": [
        {
          "range": { "start": { "line": 41, "character": 6 }, "end": { "line": 41, "character": 25 } },
          "severity": 1, "code": "SLOP002", "source": "slopcheck",
          "message": "Empty catch block swallows the error. Fix: Log it with context...",
          "data": { "ruleName": "empty-catch", "severity": "high", "fix": "Log it..." }
        }
      ]
    }
  ]
}
```

Ranges are 0-based (`line` is the finding line minus one), severities are the
LSP numbers (`high` → 1 error, `medium` → 2 warning, `low` → 3 information),
and `data.fix` carries the same hint as the text report. `--lsp` cannot be
combined with `--json` or `--sarif`.

### GitHub annotations (`--github`)

`--github` prints GitHub Actions workflow commands instead of a report, one
annotation per finding:

```text
::error file=src/api.ts,line=42,title=SLOP002 empty-catch (high)::Empty catch block swallows the error. Fix: ...
```

`high` maps to `error`, `medium` to `warning`, `low` to `notice`. File, line,
end line and column are included, so the annotations land on the right line in
a pull request. Run it in a workflow step:

```yaml
- run: npx @nexhigh/slopcheck . --diff origin/${{ github.base_ref }}...HEAD --github
```

`--github` cannot be combined with `--json`, `--sarif` or `--lsp`.

## Scoring

Each finding is weighted by severity (`low` 0.5, `medium` 2, `high` 5). The
0-100 slop score is `100 × weight / (weight + 15 + filesScanned)`, capped at 100.
Zero findings is a clean `0`. More findings and higher severities raise it; a
larger codebase dampens it. Higher is sloppier.

The score is a signal, not a grade. **The exit code is driven by
`--min-severity`, not by the score.**

## Design principles

- **Honest heuristics, no false certainty.** Every finding is a hint with a
  reason and a fix. Nothing claims to know who wrote the code.
- **Review the change, not the legacy.** Diff mode is the CI default: only
  added lines are reported.
- **Zero dependencies.** Node 24 type stripping, no build, no lockfile, no
  supply chain to trust. The tool is small enough to read in one sitting.
- **Explain every finding.** A linter that says "bad code" is noise. Each rule
  says what it saw and what to do.
- **Configurable, not prescriptive.** Turn rules off, change severities, ignore
  generated trees.

## Limitations

- Rules are line- and shape-based, not a parser. Multiline constructs, unusual
  formatting and non-JS syntax can be missed or misread.
- Heuristics can flag intentional code. `SLOP010` is deliberately low severity
  and only reports sentinel strings for `??` (`?? []` and `?? 0` are treated as
  deliberate defaults). `SLOP004` skips console output in CLI entry points and
  script paths (`cli`, `bin`, `seed`, `migrate`, `script`, `setup`, `scripts/`,
  or a Node shebang), but a Python CLI that matches none of those names can
  still be flagged.
- It does not replace tests, types or review. It catches the obvious half-work
  so humans can spend time on the subtle half-work.
- `--fix` only deletes whole lines for three rules; everything else keeps its
  fix hint for a human.

## Development

```bash
npm test        # node --test, 142 tests, fixtures for every rule
npm run check   # scan this repository with slopcheck.json
node src/cli.ts --help
```

Layout: `src/rules/` one file per rule, `src/engine.ts` discovery and dispatch,
`src/diff.ts` unified-diff parsing, `src/config.ts`, `src/report.ts`,
`src/baseline.ts` fingerprint suppression, `src/suppressions.ts` inline markers,
`src/fix.ts` autofix, `src/explain.ts` rule docs,
`src/cli.ts`. Tests live in `test/`, fixtures in `fixtures/`.

## License

MIT © 2026 Shivang Jindal
