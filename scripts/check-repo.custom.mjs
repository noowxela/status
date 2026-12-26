// status: the custom x.ai-style site must still build, and the Upptime + xAI workflows must stay present.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
export default function ({ trackedSet, err }) {
  for (const f of ['graphs.yml','response-time.yml','setup.yml','site.yml','summary.yml','update-template.yml','updates.yml','uptime.yml','xai-status-site.yml']) {
    if (!trackedSet.has('.github/workflows/' + f)) err('.github/workflows/' + f, 'status workflow is missing; do not delete or rename Upptime/xAI workflows');
  }
  try {
    fs.writeFileSync('/tmp/status-guard-issues.json', '[]');
    execFileSync('node', ['scripts/build-xai-site.mjs', '--out', '_site', '--issues', '/tmp/status-guard-issues.json'], { stdio: 'pipe' });
    for (const f of ['_site/index.html', '_site/app.js', '_site/data/status.json']) if (!fs.existsSync(f)) err(f, 'status site build did not produce this file');
    const n = JSON.parse(fs.readFileSync('_site/data/status.json', 'utf8'));
    if (!n) err('_site/data/status.json', 'empty');
  } catch (e) {
    err('scripts/build-xai-site.mjs', 'status site build failed: ' + String(e.stderr || e.message).slice(0, 500));
  }
}
