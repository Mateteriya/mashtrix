// Collects live facts about each project: git activity (or file changes when
// there is no git), and whether the public site answers. Writes content/pulse.json.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const site = JSON.parse(fs.readFileSync(path.join(root, "content/site.json"), "utf8"));
const WEEKS = 12;
const DAY = 86400000;
const SKIP = new Set(["node_modules", ".git", "dist", "build", ".next", ".vercel", "coverage", "__pycache__"]);
const CODE = /\.(m?[jt]sx?|html|css|py|json|md|sql)$/i;

function weekIndex(ms, now) {
  const w = Math.floor((now - ms) / (7 * DAY));
  return w >= 0 && w < WEEKS ? WEEKS - 1 - w : -1;
}

function fromGit(repo, now) {
  const git = (...args) => execFileSync("git", ["-C", repo, ...args], { encoding: "utf8" }).trim();
  const dates = git("log", "--all", `--since=${WEEKS * 7} days ago`, "--format=%ct").split("\n").filter(Boolean).map((s) => Number(s) * 1000);
  const weeks = Array(WEEKS).fill(0);
  for (const d of dates) { const i = weekIndex(d, now); if (i >= 0) weeks[i]++; }
  return {
    source: "git",
    total: Number(git("rev-list", "--all", "--count")),
    last: new Date(Number(git("log", "--all", "-1", "--format=%ct")) * 1000).toISOString().slice(0, 10),
    month: dates.filter((d) => now - d < 30 * DAY).length,
    weeks,
  };
}

function fromFiles(repo, now) {
  const weeks = Array(WEEKS).fill(0);
  let last = 0, month = 0;
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (SKIP.has(e.name)) continue;
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (CODE.test(e.name)) {
        const t = fs.statSync(p).mtimeMs;
        if (t > last) last = t;
        if (now - t < 30 * DAY) month++;
        const i = weekIndex(t, now);
        if (i >= 0) weeks[i]++;
      }
    }
  };
  walk(repo);
  return { source: "files", last: last ? new Date(last).toISOString().slice(0, 10) : null, month, weeks };
}

async function checkLive(url) {
  try {
    const res = await fetch(url, { method: "GET", redirect: "follow", signal: AbortSignal.timeout(10000) });
    return { url, ok: res.ok, status: res.status };
  } catch (e) {
    // Network failure on this machine (VPN, blocking) says nothing about the site itself.
    return { url, ok: null, status: String(e.cause?.code ?? e.name) };
  }
}

const now = Date.now();
const out = { generatedAt: new Date(now).toISOString(), projects: {} };
for (const [id, cfg] of Object.entries(site.pulse ?? {})) {
  const entry = {};
  if (cfg.repo && fs.existsSync(cfg.repo)) {
    try {
      const files = fromFiles(cfg.repo, now);
      entry.activity = fs.existsSync(path.join(cfg.repo, ".git")) ? fromGit(cfg.repo, now) : files;
      entry.activity.filesMonth = files.month;
      entry.activity.fileWeeks = files.weeks;
    } catch (e) {
      entry.activity = { error: e.message };
    }
  }
  if (cfg.live) entry.live = await checkLive(cfg.live);
  out.projects[id] = entry;
  console.log(id.padEnd(12), entry.activity?.source ?? "-", "last", entry.activity?.last ?? "-", "month", entry.activity?.month ?? "-", entry.live ? `live ${entry.live.ok ? "ok" : entry.live.status}` : "");
}
fs.writeFileSync(path.join(root, "content/pulse.json"), JSON.stringify(out, null, 1) + "\n");
console.log("pulse.json written");
