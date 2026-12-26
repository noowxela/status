#!/usr/bin/env bash
# Verification-only build of the x.ai-style status site into ./_site (gitignored).
# Uses an empty incidents list so the build never calls the GitHub issues API and is deterministic.
set -euo pipefail
cd "$(dirname "$0")/../../../.."
ISSUES="$(mktemp)"
echo '[]' > "$ISSUES"
node scripts/build-xai-site.mjs --out _site --issues "$ISSUES"
rm -f "$ISSUES"
