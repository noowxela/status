---
name: verify-status
description: Build the custom x.ai-style status page of noowxela/status locally into _site and drive it like a visitor in headless Chrome to prove a status-page change works. Use after editing status-page/ or scripts/build-xai-site.mjs, before claiming a change is done.
---

# Verify status

`status` is Alex's public status site (https://noowxela.github.io/status/). Upptime workflows commit monitoring data (`history/summary.json`, `history/<slug>.yml`, `api/`, `graphs/`) to `master`; the custom **x.ai-style** page in `status-page/` is built by `scripts/build-xai-site.mjs` and published to `gh-pages` by `.github/workflows/xai-status-site.yml`. Visitors see **Service Status**, an updated time, service groups with 90-day strips, tooltips, **Past incidents**, and a theme toggle (`#theme`).

**Do not edit, disable or rename the Upptime workflows or `xai-status-site.yml`.** Upptime's Update Template CI rewrites its own 8 workflow files; keep verification files outside `.github/workflows/` except the separate `guardrails.yml`.

All commands run from the repo root. The driver is `.cursor/skills/verify-status/scripts/verify-web.cjs` (Node 22+, no dependencies; browser commands need Chrome/Chromium, override with `CHROME=/path/to/chrome`). Run it with no arguments to list its commands. Settings (port, build, serve command, ready check) are in `.cursor/skills/verify-status/verify.config.json`.

```bash
V=.cursor/skills/verify-status/scripts/verify-web.cjs
```

Read `features/README.md` first, then the feature file for the behaviour you are proving.

## Launch

```bash
$V launch --port 4715 --evidence /tmp/verify-status-evidence
```

- Runs `.cursor/skills/verify-status/scripts/build-local.sh` (builds `status-page/` + repo data into `_site/`, which is gitignored, with an empty incidents list so it never calls the GitHub API), then serves `_site/` with `python3 -m http.server` on `127.0.0.1:<port>`. Ready means `GET /` returns 200 and contains `Service Status`.
- Never push, never trigger workflows, and never write to `history/`, `api/` or `graphs/`: those are owned by the Upptime bot.

- Options: `--port` (default 4715), `--evidence` (default `/tmp/verify-status-evidence`), `--no-build` (skip the build step and reuse the previous output).
- State (pids, port, evidence dir, HEAD at launch) is written to `${VERIFY_STATE:-/tmp/verify-status-state.json}`. For a parallel run give each run its own `VERIFY_STATE`, port and evidence dir.
- `launch` refuses a port that already answers HTTP and a second launch while the state file's instance is alive. Never drive a server someone else started.

## Doctor

```bash
$V doctor
```

Read-only. Prints JSON and exits non-zero when the instance is not worth driving. Checks: server pid alive; `GET /` is 200; the port is owned by our server (`ss`); HEAD at launch vs HEAD now (relaunch after code changes when the server serves a build). Run it first whenever something looks off.

## Drive

```bash
$V browser goto [PATH]                 # open BASE_URL + PATH (resets any selected iframe)
$V browser click 'CSS'                 # real mouse click at the element's centre
$V browser fill 'CSS' 'text'           # focus, clear, type (inputs)
$V browser select 'CSS' 'value'        # choose an <option>
$V browser press Enter                 # Enter, Escape, Tab, Space, arrows, single keys
$V browser text [CSS]                  # visible text (default body)
$V browser aria [CSS]                  # roles/tags + accessible names
$V browser eval "JS expression"        # evaluate in the page, prints JSON
$V browser frame [CSS]                 # drive inside an <iframe> (default first iframe, same-origin only)
$V browser main                        # back to the top-level page
$V browser viewport 390 844            # resize (phone)
$V browser screenshot NAME             # -> <evidence>/NAME.png
$V browser console                     # console errors / uncaught exceptions so far
$V http GET /some/path                 # plain HTTP against the verification server
```

Stable handles: heading `h1.title` (`Service Status`); updated line `#updated`; banner `#banner`; service groups `#groups`; incidents `#incidents`; theme toggle `button#theme` (state is `document.documentElement.dataset.theme`); tooltip `#tip`.

Prefer clicking real controls over setting state. Use `browser aria` to find the accessible name before clicking.

## Evidence

```bash
$V evidence NAME.txt "$($V browser text)"
some-command | $V evidence transcript.txt
```

- Evidence goes to the `--evidence` directory (default `/tmp/verify-status-evidence`), outside the run dir, so cleanup keeps it. The build log is saved there as `build.log`; `cleanup` also copies recorded console errors there as `console-errors.jsonl`.
- Proof standard: exercise the real user path (click the button, type in the search box), capture the action and the resulting state (screenshot before + after, plus visible text or a DOM value), and check side effects where there are any.
- The data is whatever the Upptime bot last committed, so assert structure (16 services render, strips have days) rather than specific uptime numbers.
- The local build uses an empty incidents list, so `Past incidents` shows the empty state. That differs from production, where incidents come from GitHub issues labelled `status`; say so when reporting incident-related changes.

## Cleanup

```bash
$V cleanup
```

Stops only the Chrome and server processes recorded by this run's `launch` (plus their children), deletes the run dir under `/tmp`, removes the state file, and reports whether anything is still alive or listening. It never deletes the evidence directory and lists the evidence files that remain. Never kill processes by name (`pkill chrome`, `pkill node`): other runs or agents share the machine.

## Helpers

- `.cursor/skills/verify-status/scripts/verify-web.cjs` — executable Node script, the only helper. Commands: `launch`, `doctor`, `browser <goto|eval|click|click-at|fill|select|press|text|aria|screenshot|frame|main|console|viewport>`, `http`, `evidence`, `cleanup`, `status`.
- `.cursor/skills/verify-status/verify.config.json` — app name, default port, build and serve commands, base path, ready check.
