# status agent notes

Public status page: Upptime data on `master`, custom x.ai-style site published to `gh-pages` by `xai-status-site.yml`.

## Verification and guardrails

Before claiming a change is done, prove it with `.cursor/skills/verify-status/SKILL.md` (evidence in `/tmp/verify-status-evidence/`).

| Rule | Enforced by |
| --- | --- |
| Never delete, rename or disable the Upptime workflows or `xai-status-site.yml` | `node scripts/check-repo.mjs` checks they exist, run in `guardrails.yml` |
| The custom x.ai-style site builds from `status-page/` + `history/` data | `node scripts/check-repo.mjs` builds into `_site/` (gitignored), run in `guardrails.yml` |
| `history/`, `api/`, `graphs/` and the README summary are written by the Upptime bot; do not hand-edit them | review only |
| `guardrails.yml` is read-only (`contents: read`) and never publishes | workflow permissions |
