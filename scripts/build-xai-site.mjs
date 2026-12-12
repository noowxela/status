#!/usr/bin/env node
// Builds the x.ai-style status site into an output folder (default: _site).
//
// Inputs (all read-only):
//   .upptimerc.yml        site list + status-website settings (baseUrl, name, intro)
//   history/summary.json  Upptime summary (status, uptime, dailyMinutesDown per site)
//   history/<slug>.yml    latest check per site (status, responseTime, startTime)
//   git log of history/   which days actually had monitoring data (to show "no data" gaps)
//   GitHub issues         incidents (label "status"); --issues <file> or GITHUB_TOKEN + GITHUB_REPOSITORY
//
// Usage: node scripts/build-xai-site.mjs [--out _site] [--issues issues.json] [--prev prev-status.json]
//                                        [--now 2026-12-13T00:00:00Z] [--no-git]
// No dependencies. Needs Node 18+ (global fetch).
import { execFileSync } from "node:child_process";
import { cp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf("--" + name);
  return i >= 0 ? args[i + 1] : fallback;
};
const flag = (name) => args.includes("--" + name);

const OUT = resolve(ROOT, opt("out", "_site"));
const NOW = new Date(opt("now", new Date().toISOString()));
const DAYS = 90;
const DEGRADED_BELOW_MIN = 60; // 1-59 min down in a day => amber, >= 60 => red

const dayKey = (d) => d.toISOString().slice(0, 10);
const slugify = (s) =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

// ---------- config (.upptimerc.yml, tiny purpose-built reader) ----------
function readConfig(text) {
  const cfg = { owner: "", repo: "", baseUrl: "/", name: "Status", intro: "", introMessage: "", sites: [] };
  const grab = (re) => (text.match(re) || [])[1]?.trim().replace(/^["']|["']$/g, "") ?? "";
  cfg.owner = grab(/^owner:\s*(.+)$/m);
  cfg.repo = grab(/^repo:\s*(.+)$/m);
  const sw = text.split(/^status-website:\s*$/m)[1] || "";
  cfg.baseUrl = (sw.match(/^\s+baseUrl:\s*(.+)$/m) || [])[1]?.trim() || "/";
  cfg.name = (sw.match(/^\s+name:\s*(.+)$/m) || [])[1]?.trim().replace(/^["']|["']$/g, "") || "Status";
  cfg.intro = (sw.match(/^\s+introTitle:\s*(.+)$/m) || [])[1]?.trim().replace(/^["']|["']$/g, "") || "";
  const sitesBlock = (text.split(/^sites:\s*$/m)[1] || "").split(/^\S/m)[0];
  for (const m of sitesBlock.matchAll(/^\s*-\s+name:\s*(.+)\n\s+url:\s*(.+)$/gm)) {
    cfg.sites.push({ name: m[1].trim().replace(/^["']|["']$/g, ""), url: m[2].trim() });
  }
  return cfg;
}

const parseYml = (t) =>
  Object.fromEntries(
    t.split("\n").map((l) => l.match(/^([A-Za-z]+):\s*(.*)$/)).filter(Boolean).map((m) => [m[1], m[2].trim()]),
  );

function groupOf(url) {
  const host = new URL(url).hostname;
  if (host.endsWith(".vercel.app")) return "Vercel apps";
  if (host.endsWith(".onrender.com")) return "APIs";
  if (host.endsWith(".github.io")) return "GitHub Pages";
  return "Other";
}
const GROUP_ORDER = ["Vercel apps", "APIs", "GitHub Pages", "Other"];

// ---------- git: which UTC days have history commits ----------
function daysWithCommits(slug) {
  if (flag("no-git")) return null;
  try {
    const shallow = execFileSync("git", ["rev-parse", "--is-shallow-repository"], { cwd: ROOT, encoding: "utf8" }).trim();
    if (shallow === "true") return null;
    const out = execFileSync(
      "git",
      ["log", "--format=%cd", "--date=format-local:%Y-%m-%d", "--", "history/" + slug + ".yml"],
      { cwd: ROOT, encoding: "utf8", env: { ...process.env, TZ: "UTC" } },
    );
    const set = new Set(out.split("\n").filter(Boolean));
    return set.size ? set : null;
  } catch {
    return null;
  }
}

// ---------- issues ----------
async function loadIssues(cfg) {
  const file = opt("issues");
  let raw;
  if (file) raw = JSON.parse(await readFile(resolve(file), "utf8"));
  else {
    const repo = process.env.GITHUB_REPOSITORY || cfg.owner + "/" + cfg.repo;
    const headers = { Accept: "application/vnd.github+json", "User-Agent": "xai-status-build" };
    if (process.env.GITHUB_TOKEN) headers.Authorization = "Bearer " + process.env.GITHUB_TOKEN;
    raw = [];
    for (let page = 1; page <= 5; page++) {
      const res = await fetch("https://api.github.com/repos/" + repo + "/issues?labels=status&state=all&per_page=100&page=" + page, { headers });
      if (!res.ok) throw new Error("GitHub issues API: HTTP " + res.status);
      const batch = await res.json();
      raw.push(...batch);
      if (batch.length < 100) break;
    }
  }
  return raw.filter((i) => !i.pull_request);
}

const cleanTitle = (t) => t.replace(/^[^\p{L}\p{N}]+/u, "").trim();

// ---------- main ----------
const cfgText = await readFile(join(ROOT, ".upptimerc.yml"), "utf8");
const cfg = readConfig(cfgText);
const summary = JSON.parse(await readFile(join(ROOT, "history/summary.json"), "utf8"));
const issues = await loadIssues(cfg);
const today = dayKey(NOW);

const windowDays = [];
for (let i = DAYS - 1; i >= 0; i--) windowDays.push(dayKey(new Date(NOW.getTime() - i * 86400000)));

const bySlug = new Map(summary.map((s) => [s.slug, s]));
const openIssuesBySlug = new Map();
for (const i of issues) {
  if (i.state !== "open") continue;
  for (const l of i.labels) if (l.name !== "status") openIssuesBySlug.set(l.name, i);
}

const services = [];
for (const site of cfg.sites) {
  const slug = slugify(site.name);
  const s = bySlug.get(slug) || bySlug.get(summary.find((x) => x.name === site.name)?.slug);
  const realSlug = s?.slug || slug;
  let hist = {};
  const hp = join(ROOT, "history", realSlug + ".yml");
  if (existsSync(hp)) hist = parseYml(await readFile(hp, "utf8"));
  const status = hist.status || s?.status || "up";
  const minutes = s?.dailyMinutesDown || {};
  const startDay = hist.startTime ? hist.startTime.slice(0, 10) : windowDays[0];
  const commits = daysWithCommits(realSlug);
  const open = openIssuesBySlug.get(realSlug);

  const days = windowDays.map((d) => {
    let m = minutes[d] || 0;
    if (d === today && status !== "up") {
      const since = open ? Math.max(1, Math.round((NOW - new Date(open.created_at)) / 60000)) : 1;
      m = Math.max(m, Math.min(since, 1440));
    }
    const recent = d === today; // the current day is never a "gap" (its commit may not exist yet)
    const covered = m > 0 || recent || !commits || commits.has(d);
    let st;
    if (d < startDay || !covered) st = "none";
    else if (d === today && status === "degraded" && m === 0) st = "degraded";
    else if (m >= DEGRADED_BELOW_MIN) st = "down";
    else if (m > 0) st = "degraded";
    else st = "up";
    return { d, s: st, m };
  });

  const covered = days.filter((x) => x.s !== "none");
  const down = covered.reduce((a, x) => a + x.m, 0);
  const uptime90 = covered.length ? Math.max(0, 100 - (down / (covered.length * 1440)) * 100) : null;
  const rt = Number(hist.responseTime ?? s?.timeDay ?? s?.time ?? 0);

  services.push({
    name: site.name,
    slug: realSlug,
    url: site.url,
    group: groupOf(site.url),
    status,
    uptime90: uptime90 === null ? null : Math.round(uptime90 * 100) / 100,
    uptimeAll: s?.uptime ? parseFloat(s.uptime) : null,
    responseTime: rt || null,
    lastCheck: hist.lastUpdated || null,
    days,
  });
}
services.sort((a, b) => GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group));

const nameBySlug = new Map(services.map((s) => [s.slug, s.name]));
const incidents = issues
  .map((i) => {
    const slugs = i.labels.map((l) => l.name).filter((n) => n !== "status");
    return {
      number: i.number,
      title: cleanTitle(i.title),
      state: i.state,
      createdAt: i.created_at,
      closedAt: i.closed_at,
      url: i.html_url,
      services: slugs.map((n) => ({ slug: n, name: nameBySlug.get(n) || n })),
      kind: /degraded/i.test(i.title) ? "degraded" : "down",
    };
  })
  .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

const data = {
  site: { name: cfg.name, intro: cfg.intro, repo: cfg.owner + "/" + cfg.repo, owner: cfg.owner, baseUrl: cfg.baseUrl, timezone: "Asia/Kuala_Lumpur" },
  windowDays: DAYS,
  services,
  incidents,
};

// Keep generatedAt stable when nothing visible changed, so CI can skip redundant deploys.
let generatedAt = NOW.toISOString();
const prevPath = opt("prev");
if (prevPath && existsSync(prevPath)) {
  try {
    const prev = JSON.parse(await readFile(prevPath, "utf8"));
    const { generatedAt: pg, ...rest } = prev;
    if (JSON.stringify(rest) === JSON.stringify(data)) generatedAt = pg;
  } catch {}
}
const payload = { generatedAt, ...data };

// ---------- write site ----------
await rm(OUT, { recursive: true, force: true });
await mkdir(join(OUT, "data"), { recursive: true });
await cp(join(ROOT, "status-page"), OUT, { recursive: true });
await writeFile(join(OUT, "data/status.json"), JSON.stringify(payload) + "\n");
await writeFile(join(OUT, ".nojekyll"), "");

// Old Upptime URLs (README badges link to <baseUrl>/history/<slug>) keep working: redirect to the service row.
const base = cfg.baseUrl.replace(/\/$/, "");
const redirect = (to) =>
  '<!DOCTYPE html><meta charset="utf-8"><title>Redirecting…</title><meta http-equiv="refresh" content="0; url=' + to +
  '"><link rel="canonical" href="' + to + '"><script>location.replace(' + JSON.stringify(to) + ")<\/script>\n";
for (const s of services) {
  await mkdir(join(OUT, "history", s.slug), { recursive: true });
  await writeFile(join(OUT, "history", s.slug, "index.html"), redirect(base + "/#" + s.slug));
}
await writeFile(join(OUT, "404.html"), redirect(base + "/"));

const files = (await readdir(OUT)).sort();
console.log("Built " + services.length + " services, " + incidents.length + " incidents -> " + OUT);
console.log("Files: " + files.join(", "));
