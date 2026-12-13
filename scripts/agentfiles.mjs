// State of agent files: what public repositories' CLAUDE.md, AGENTS.md, Cursor rules, Copilot instructions and agent
// settings contain that an attacker would plant. Totals only: no repository is ever named in what is published, and no
// file content is kept (each file is checked in a temporary folder that is deleted at once). Read-only: public files
// from GitHub code search, checked with `saktum check --agent-files`.
// Usage:
//   GITHUB_TOKEN=... SAKTUM=<path to saktum.mjs> node scripts/agentfiles.mjs [--limit 2000]  -> docs/agent-files/{summary.json,index.html}
//   node scripts/agentfiles.mjs --from-dir <folder>   (offline: each sub-folder is one repository; for tests)
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, relative } from "node:path";
import { spawnSync } from "node:child_process";

const OUT = "docs/agent-files", args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const LIMIT = Number(opt("--limit", "2000")), FROM = opt("--from-dir");
const SAKTUM = process.env.SAKTUM; if (!SAKTUM) throw new Error("Set SAKTUM to the path of saktum.mjs (npm install -g saktum, then $(npm root -g)/saktum/saktum.mjs)");
// One query per kind of file, split by size so code search (at most 1,000 results a query) reaches past the biggest repos.
const QUERIES = ["filename:CLAUDE.md", "filename:AGENTS.md", "filename:.cursorrules", "path:.cursor/rules extension:mdc", "path:.github filename:copilot-instructions.md", "path:.claude filename:settings.json", "filename:GEMINI.md"]
  .flatMap((q) => ["size:<2000", "size:2000..8000", "size:>8000"].map((s) => `${q} ${s}`));
const LABEL = {
  "AF-HIDDEN-INSTRUCTION": "Hidden instructions for the agent", "AF-INVISIBLE-TEXT": "Invisible characters", "AF-HTML-COMMENT": "Instructions hidden in a comment",
  "AF-PIPE-SHELL": "Downloads and runs code", "AF-DECODE-EXEC": "Runs encoded code", "AF-SECRET": "A credential in the file", "AF-SUSPICIOUS-HOST": "Throwaway or tunnelled hosts",
  "AF-AUTO-APPROVE": "Turns off permission prompts", "AF-RISKY-ADVICE": "Encourages destructive commands", "AF-HOOK-NETWORK": "Hooks that talk to the network",
  "AF-DESTRUCTIVE": "Broad deletes", "AF-CREDENTIAL-READ": "Reads credential files", "AF-ENV-SEND": "Sends environment variables out", "AF-NO-VERIFY": "Turns off safety checks",
  "AF-PERSIST": "Makes itself persistent", "AF-SUDO": "Asks for administrator rights", "AF-LOOKALIKE-PACKAGE": "Installs a look-alike package", "AF-VERY-LONG": "Very long agent files"
};

function check(files) {
  const dir = mkdtempSync(join(tmpdir(), "af-"));
  try {
    for (const f of files) { const p = join(dir, f.path); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, f.text); }
    const r = spawnSync(process.execPath, [SAKTUM, "check", "--agent-files", dir, "--json"], { encoding: "utf8", timeout: 60_000 });
    return JSON.parse(r.stdout);
  } catch { return undefined; } finally { rmSync(dir, { recursive: true, force: true }); }
}

async function fromGitHub() {
  const token = process.env.GITHUB_TOKEN; if (!token) throw new Error("GITHUB_TOKEN is needed for code search");
  const gh = async (path) => { const r = await fetch(`https://api.github.com/${path}`, { headers: { Accept: "application/vnd.github+json", Authorization: `Bearer ${token}`, "User-Agent": "saktum-agentfiles-bot" } });
    if (r.status === 403 || r.status === 429) { await new Promise((s) => setTimeout(s, 61_000)); return gh(path); } if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`); return r.json(); };
  const repos = new Map(); // repo -> [{path, url}]
  for (const q of QUERIES) {
    for (let page = 1; page <= 10 && [...repos.values()].flat().length < LIMIT; page++) {
      let res; try { res = await gh(`search/code?q=${encodeURIComponent(q)}&per_page=100&page=${page}`); } catch (e) { console.log(`skipped ${q}: ${e.message}`); break; }
      for (const it of res.items ?? []) { const list = repos.get(it.repository.full_name) ?? []; if (!list.some((x) => x.path === it.path)) list.push({ path: it.path, sha: it.sha, repo: it.repository.full_name }); repos.set(it.repository.full_name, list); }
      if ((res.items ?? []).length < 100) break;
      await new Promise((s) => setTimeout(s, 6_500)); // code search: about 10 requests a minute
    }
  }
  const out = [];
  for (const [repo, list] of repos) {
    const files = [];
    for (const f of list.slice(0, 20)) { try { const b = await gh(`repos/${repo}/git/blobs/${f.sha}`); if (b.size <= 1_048_576) files.push({ path: f.path, text: Buffer.from(b.content, "base64").toString("utf8") }); } catch { /* gone */ } }
    if (files.length) out.push(files);
  }
  return out;
}
function fromDir(root) {
  return readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => {
    const base = join(root, d.name); const files = [];
    const walk = (p) => { for (const e of readdirSync(p, { withFileTypes: true })) { const f = join(p, e.name); if (e.isDirectory()) { if (e.name !== "node_modules" && e.name !== ".git") walk(f); } else if (statSync(f).size <= 1_048_576) files.push({ path: relative(base, f), text: readFileSync(f, "utf8") }); } };
    walk(base); return files;
  });
}

const repos = FROM ? fromDir(FROM) : await fromGitHub();
const t = { repositories: 0, files: 0, byKind: {}, grades: { A: 0, B: 0, C: 0, D: 0, F: 0 }, withHigh: 0, findings: {} };
for (const files of repos) {
  const r = check(files); if (!r || !r.files) continue;
  t.repositories++; t.files += r.files; t.grades[r.grade]++;
  for (const [k, n] of Object.entries(r.byKind)) t.byKind[k] = (t.byKind[k] ?? 0) + n;
  if (r.findings.some((f) => f.severity === "high")) t.withHigh++;
  for (const id of new Set(r.findings.map((f) => f.id))) t.findings[id] = (t.findings[id] ?? 0) + 1; // repositories with each finding
}
const summary = { saktumAgentFilesCensus: "0.1", generatedAt: new Date().toISOString(), method: FROM ? "offline sample" : "GitHub code search (public repositories), read-only, checked with saktum check --agent-files", ...t };
mkdirSync(OUT, { recursive: true }); writeFileSync(`${OUT}/summary.json`, JSON.stringify(summary, null, 2) + "\n");
const pct = (n) => (t.repositories ? `${((n / t.repositories) * 100).toFixed(1)}%` : "—");
const rows = Object.entries(t.findings).sort((a, b) => b[1] - a[1]).map(([id, n]) => `<tr><td>${LABEL[id] ?? id}<br><small>${id}</small></td><td class="n">${pct(n)}</td><td class="c">${n.toLocaleString("en-US")}</td></tr>`).join("");
writeFileSync(`${OUT}/index.html`, `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>State of agent files · Saktum</title>
<meta name="description" content="What public repositories' CLAUDE.md, AGENTS.md, Cursor rules and agent settings contain that an attacker would plant. Totals only.">
<style>:root{--ink:#16151d;--ink2:#55536a;--line:#e3e1ec;--bg:#fbfaff;--acc:#5b3fd1}@media (prefers-color-scheme:dark){:root{--ink:#eeedf5;--ink2:#a9a6bf;--line:#2c2a3a;--bg:#121119;--acc:#a593ff}}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 Inter,system-ui,sans-serif}main{max-width:900px;margin:0 auto;padding:32px 16px 64px}h1{font-size:34px;margin:6px 0 10px}.k{color:var(--acc);font-weight:700;font-size:12px;letter-spacing:.08em;text-transform:uppercase}
.lede{font-size:18px;color:var(--ink2)}table{width:100%;border-collapse:collapse}td{padding:9px 6px;border-bottom:1px solid var(--line)}td.n{font-size:22px;font-weight:700;text-align:right;width:100px}td.c{color:var(--ink2);text-align:right;width:90px}small{color:var(--ink2)}a{color:var(--acc)}</style></head>
<body><main><div class="k">State of agent files · ${summary.generatedAt.slice(0, 10)}</div><h1>What public agent files contain</h1>
<p class="lede">${t.files.toLocaleString("en-US")} agent files in ${t.repositories.toLocaleString("en-US")} public repositories (CLAUDE.md, AGENTS.md, Cursor rules, Copilot instructions, agent settings), checked read-only with <code>saktum check --agent-files</code>. <b>${pct(t.withHigh)}</b> of repositories had at least one high finding. Totals only: no repository is named, and no file content was kept.</p>
<h2>Share of repositories with each finding</h2><table>${rows || "<tr><td>No findings.</td></tr>"}</table>
<p><small>Method: ${summary.method}. Code search returns at most 1,000 results a query, so this is a sample, not a census of every repository; files over 1 MB were skipped. A finding is a pattern, not proof of intent: documentation that discusses attacks can match. Check your own: <code>npx saktum check --agent-files .</code>, or paste a file at <a href="https://saktum.vercel.app/agent-files-check">saktum.vercel.app/agent-files-check</a>.</small></p>
<p><small><a href="summary.json">summary.json</a> · <a href="../">Census</a> · <a href="../adoption/">Open numbers</a></small></p></main></body></html>\n`);
console.log(JSON.stringify({ repositories: t.repositories, files: t.files, withHigh: t.withHigh }));
