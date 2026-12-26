# status verification map

This directory is the maintained source for verifying the user-facing behaviour of `status`. Read this index first, then open the feature file for the behaviour you are proving.

## Baseline preconditions

- Launch at `http://127.0.0.1:4715` (serves the local `_site/` build).
- Run `$V doctor` and require `ok: true`.

## Proof and skip reporting

- Capture the user action and the resulting state, not only the final screen.
- Name artifacts with the feature id, e.g. `<feature>-01-before.png`, `<feature>-02-after.png`.
- Report an unreachable path with the attempted command and the unmet precondition. Do not report a skipped entry point as verified through a different path.
- Never weaken a journey to make it pass; record the failure and the reason in that feature's `Gotchas`.

## Features

- [Service overview](./service-overview.md) — status banner, groups and service rows
- [Theme toggle](./theme-toggle.md) — light/dark switch persisted in localStorage
- [Past incidents](./incidents.md) — incident list from GitHub issues
