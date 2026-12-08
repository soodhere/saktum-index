// State of agent exposure: anonymous totals people choose to share with `saktum exposure --contribute`.
// The issue body is DATA: read from a file, the JSON block parsed and checked against a strict allowlist (counts and fixed
// labels only), never executed. Usage:
//   node scripts/exposure.mjs ingest <body.md> <issue-number>   -> appends to docs/exposure/contributions.jsonl, exit 1 if invalid
//   node scripts/exposure.mjs render                            -> writes docs/exposure/index.html and summary.json
import { readFileSync, writeFileSync, appendFileSync, existsSync, mkdirSync } from "node:fs";

const DIR = "docs/exposure", LOG = `${DIR}/contributions.jsonl`;
const FINDINGS = ["EXP-UNGOVERNED", "EXP-TRIFECTA", "EXP-SECRETS", "EXP-LOOKALIKE", "EXP-UNPINNED", "EXP-HTTP", "EXP-BYPASS", "EXP-SHELL", "EXP-PROJECT-MCP", "EXP-NO-RULES", "EXP-SPRAWL", "EXP-MIXED-TRUST", "EXP-SKILLS", "EXP-SKILL-HIDDEN"];
const CLIENTS = ["Claude Desktop", "Claude Code", "Cursor", "VS Code", "Windsurf", "other"];
const CAPS = ["runs commands", "files", "private data", "untrusted content", "sends out", "money"];
const LAUNCH = ["npx", "uvx", "docker", "remote", "local", "saktum"];
const LABEL = {
  "EXP-UNGOVERNED": "Servers that can act, with nothing checking them", "EXP-TRIFECTA": "One agent can read private data, read untrusted content and send data out",
  "EXP-SECRETS": "Credentials stored in agent configuration", "EXP-LOOKALIKE": "Look-alike package names", "EXP-UNPINNED": "Servers that update themselves without review",
  "EXP-HTTP": "Remote servers without encryption", "EXP-BYPASS": "Coding agent runs every action without asking", "EXP-SHELL": "Any shell command pre-approved",
  "EXP-PROJECT-MCP": "Project servers load without review", "EXP-NO-RULES": "Coding agents without repository rules", "EXP-SPRAWL": "More than 10 MCP servers",
  "EXP-MIXED-TRUST": "Governed and ungoverned servers side by side", "EXP-SKILLS": "Agent skills that include scripts", "EXP-SKILL-HIDDEN": "Agent skills with hidden instructions"
};

const int = (x, max = 10000) => Number.isInteger(x) && x >= 0 && x <= max;
const counts = (o, keys) => o && typeof o === "object" && !Array.isArray(o) && Object.entries(o).every(([k, v]) => keys.includes(k) && int(v));

export function validate(c) {
  const allowed = ["saktumExposure", "version", "level", "score", "clients", "servers", "governed", "findings", "capabilities", "launch", "unpinned", "withCredentials", "codingAgentRules"];
  if (!c || typeof c !== "object" || Array.isArray(c)) return "not a JSON object";
  const extra = Object.keys(c).filter((k) => !allowed.includes(k)); if (extra.length) return `unexpected field(s): ${extra.join(", ")}`;
  if (c.saktumExposure !== "0.1") return "saktumExposure must be \"0.1\"";
  if (typeof c.version !== "string" || !/^\d+\.\d+\.\d+$/.test(c.version)) return "version must look like 0.21.0";
  if (!["low", "medium", "high"].includes(c.level)) return "level must be low, medium or high";
  if (!int(c.score, 100)) return "score must be 0 to 100";
  if (!Array.isArray(c.clients) || c.clients.length > CLIENTS.length || !c.clients.every((x) => CLIENTS.includes(x))) return "clients must be known client families";
  if (!int(c.servers, 500) || !int(c.governed, 500) || c.governed > c.servers) return "servers and governed must be counts (governed no more than servers)";
  if (!counts(c.findings, FINDINGS)) return "findings must be counts by known finding";
  if (!counts(c.capabilities, CAPS)) return "capabilities must be counts by known capability";
  if (!counts(c.launch, LAUNCH)) return "launch must be counts by known launch type";
  if (!int(c.unpinned, 500) || !int(c.withCredentials, 500) || c.unpinned > c.servers || c.withCredentials > c.servers) return "unpinned and withCredentials must be counts";
  if (typeof c.codingAgentRules !== "boolean") return "codingAgentRules must be true or false";
  return null;
}

function ingest(bodyFile, issue) {
  const body = readFileSync(bodyFile, "utf8").slice(0, 20000);
  const m = body.match(/```json\s*([\s\S]*?)```/);
  if (!m) { console.log("No ```json block found. Use the link printed by: npx saktum exposure --contribute"); process.exit(1); }
  let c; try { c = JSON.parse(m[1]); } catch { console.log("The json block is not valid JSON."); process.exit(1); }
  const err = validate(c); if (err) { console.log(`Not recorded: ${err}.`); process.exit(1); }
  if (!/^\d+$/.test(String(issue))) { console.log("Bad issue number."); process.exit(1); }
  mkdirSync(DIR, { recursive: true });
  const seen = existsSync(LOG) ? readFileSync(LOG, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [];
  if (seen.some((s) => s.issue === Number(issue))) { console.log("Already recorded."); return; }
  appendFileSync(LOG, JSON.stringify({ issue: Number(issue), receivedAt: new Date().toISOString().slice(0, 10), ...c }) + "\n");
  console.log(`Recorded contribution ${seen.length + 1}: ${c.servers} server(s), exposure ${c.level}.`);
}

const pct = (n, d) => (d ? Math.round((n / d) * 100) : 0);
const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
function render() {
  mkdirSync(DIR, { recursive: true });
  const rows = existsSync(LOG) ? readFileSync(LOG, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((c) => !validate(Object.fromEntries(Object.entries(c).filter(([k]) => k !== "issue" && k !== "receivedAt")))) : [];
  const n = rows.length, servers = rows.reduce((a, c) => a + c.servers, 0), governed = rows.reduce((a, c) => a + c.governed, 0);
  const machinesWith = (id) => rows.filter((c) => (c.findings[id] ?? 0) > 0).length;
  const capShare = (cap) => pct(rows.reduce((a, c) => a + (c.capabilities[cap] ?? 0), 0), servers);
  const clients = CLIENTS.map((k) => [k, rows.filter((c) => c.clients.includes(k)).length]).filter(([, v]) => v);
  const summary = { updated: new Date().toISOString().slice(0, 10), contributions: n, servers, governedShare: pct(governed, servers),
    levels: { high: rows.filter((c) => c.level === "high").length, medium: rows.filter((c) => c.level === "medium").length, low: rows.filter((c) => c.level === "low").length },
    findings: Object.fromEntries(FINDINGS.map((f) => [f, pct(machinesWith(f), n)])), capabilities: Object.fromEntries(CAPS.map((k) => [k, capShare(k)])),
    unpinnedShare: pct(rows.reduce((a, c) => a + c.unpinned, 0), servers), credentialsShare: pct(rows.reduce((a, c) => a + c.withCredentials, 0), servers),
    codingAgentRulesShare: pct(rows.filter((c) => c.codingAgentRules).length, n) };
  writeFileSync(`${DIR}/summary.json`, JSON.stringify(summary, null, 2) + "\n");
  const bars = FINDINGS.map((f) => [LABEL[f], summary.findings[f]]).sort((a, b) => b[1] - a[1])
    .map(([l, v]) => `<tr><td>${esc(l)}</td><td style="width:45%"><div class="bar"><span style="width:${v}%"></span></div></td><td class="num">${v}%</td></tr>`).join("");
  const body = n === 0
    ? `<p class="lede">No contributions yet. The first ones will appear here within minutes of being submitted.</p>`
    : `<div class="grid"><div class="kv"><small>Machines contributed</small><b>${n}</b></div><div class="kv"><small>MCP servers counted</small><b>${servers}</b></div><div class="kv"><small>Behind governance</small><b>${summary.governedShare}%</b></div><div class="kv"><small>High exposure</small><b>${pct(summary.levels.high, n)}%</b></div></div>
<h2>How often each finding appears (share of machines)</h2><table>${bars}</table>
<h2>What servers can likely do (share of servers)</h2><table>${CAPS.map((k) => `<tr><td>${esc(k)}</td><td style="width:45%"><div class="bar"><span style="width:${summary.capabilities[k]}%"></span></div></td><td class="num">${summary.capabilities[k]}%</td></tr>`).join("")}</table>
<p class="muted">${summary.unpinnedShare}% of servers are not pinned to a version; ${summary.credentialsShare}% have credentials written into configuration; ${summary.codingAgentRulesShare}% of machines have rules on their coding agents. Clients seen: ${clients.map(([k, v]) => `${esc(k)} (${v})`).join(", ")}.</p>`;
  writeFileSync(`${DIR}/index.html`, `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>State of agent exposure · Saktum</title>
<meta name="description" content="Anonymous totals from people who ran a passive agent exposure assessment and chose to share them.">
<style>:root{--ink:#16151d;--ink2:#55536a;--line:#e3e1ec;--bg:#fbfaff;--card:#fff;--acc:#5b3fd1}@media (prefers-color-scheme:dark){:root{--ink:#eeedf5;--ink2:#a9a6bf;--line:#2c2a3a;--bg:#121119;--card:#1a1924;--acc:#a593ff}}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 Inter,system-ui,-apple-system,Segoe UI,sans-serif}main{max-width:900px;margin:0 auto;padding:32px 16px 64px}
h1{font-size:34px;line-height:1.15;margin:6px 0 10px}.k{color:var(--acc);font-weight:700;font-size:12px;letter-spacing:.08em;text-transform:uppercase}.lede{font-size:18px;color:var(--ink2)}.muted{color:var(--ink2)}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;margin:18px 0}.kv{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:12px}.kv small{color:var(--ink2)}.kv b{display:block;font-size:26px}
table{width:100%;border-collapse:collapse}td{padding:7px 6px;border-bottom:1px solid var(--line);vertical-align:middle}.num{text-align:right;font-variant-numeric:tabular-nums;width:56px}
.bar{background:var(--line);border-radius:6px;height:10px;overflow:hidden}.bar span{display:block;height:100%;background:var(--acc)}pre{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:10px 12px;overflow-x:auto}a{color:var(--acc)}</style></head>
<body><main><div class="k">Open data · updated ${summary.updated}</div><h1>State of agent exposure</h1>
<p class="lede">What AI agents on real machines can reach, from people who ran Saktum's passive exposure assessment and chose to share anonymous totals: counts only, no names, packages, paths or machines.</p>
${body}
<h2>Add your machine</h2><pre>npx saktum exposure --contribute</pre><p class="muted">It reads agent configuration only, starts nothing and calls nothing, then prints a pre-filled issue you can check and submit, or close. Raw data: <a href="contributions.jsonl">contributions.jsonl</a> · <a href="summary.json">summary.json</a>. Self-selected sample: people who chose to share, not a survey. <a href="https://saktum.vercel.app/assess">About the assessment</a> · <a href="../">Saktum census</a></p>
</main></body></html>\n`);
  console.log(`Rendered ${n} contribution(s).`);
}

const [cmd, a, b] = process.argv.slice(2);
if (cmd === "ingest") ingest(a, b); else if (cmd === "render") render(); else { console.log("usage: exposure.mjs ingest <body.md> <issue> | render"); process.exit(2); }
