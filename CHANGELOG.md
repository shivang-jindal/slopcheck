# Changelog

All notable changes to `slopcheck` are documented here. Format: Keep a Changelog; versioning: SemVer.

## [Unreleased]

## [0.2.0] - 2026-12-20

### Added

- `--explain` for rule details and examples.
- SARIF 2.1.0 output for GitHub code scanning.
- A baseline file to freeze existing findings.
- Per-file severity breakdown in the text report.
- Inline suppression comments (ignore line, next line, file).
- `--lsp` diagnostic output with 0-based ranges.
- The full rule reference generated from the rule definitions.
- `--fix` for the safest rules, with a post-fix rescan.
- `--github` workflow annotations.
- `diff --staged`, and repo-relative paths now resolve against the scan root.

### Changed

- Published under the `@nexhigh` scope; bin paths are relative without `./` so npm links the CLI.
- Config loading warns about unknown rules.
- Files are read with bounded concurrency.

### Fixed

- Several known false positives across the rule set.

## [0.1.0] - 2026-12-16

### Added

- Initial release: slopcheck - ESLint for AI-generated slop.
