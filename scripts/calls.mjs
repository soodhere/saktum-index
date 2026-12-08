// Verified agent calls (the north star), from anonymous totals people choose to share with `saktum receipts contribute`.
// Each contributor's logs were checked on their own machine (signatures and hash chain); here we can only check that the
// totals are well-formed. They are self-reported: the page says so. The issue body is DATA: parsed and checked against a
// strict allowlist, never executed. Usage:
//   node scripts/calls.mjs ingest <body.md> <issue-number>   -> appends to docs/calls/contributions.jsonl, exit 1 if invalid
//   node scripts/calls.mjs render                            -> writes docs/calls/index.html and summary.json
import { readFileSync, writeFileSync, appendFileSync, existsSync, mkdirSync } from "node:fs";

const DIR = "docs/calls", LOG = `${DIR}/contributions.jsonl`;
const PROTOCOLS = ["mcp", "a2a", "http", "agent-tool", "other"];
const int = (x, max = 10_000_000) => Number.isInteger(x) && x >= 0 && x <= max;

export function validate(c) {
  const allowed = ["saktumCalls", "version", "week", "verifiedCalls", "calls", "blocked", "asked", "logs", "verifiedLogs", "protocols"];
  if (!c || typeof c !== "object" || Array.isArray(c)) return "not a JSON object";
  const extra = Object.keys(c).filter((k) => !allowed.includes(k)); if (extra.length) return `unexpected field(s): ${extra.join(", ")}`;
  if (c.saktumCalls !== "0.1") return "saktumCalls must be \"0.1\"";
  if (typeof c.version !== "string" || !/^\d+\.\d+\.\d+$/.test(c.version)) return "version must look like 0.22.0";
  if (typeof c.week !== "string" || !/^20\d\d-W(0[1-9]|[1-4]\d|5[0-3])$/.test(c.week)) return "week must look like 2026-W50";
  if (!int(c.calls) || !int(c.verifiedCalls) || c.verifiedCalls > c.calls) return "calls and verifiedCalls must be counts (verified no more than calls)";
  if (!int(c.blocked) || !int(c.asked) || c.blocked > c.calls || c.asked > c.calls) return "blocked and asked must be counts no more than calls";
  if (!int(c.logs, 100_000) || !int(c.verifiedLogs, 100_000) || c.verifiedLogs > c.logs) return "logs and verifiedLogs must be counts";
  if (!c.protocols || typeof c.protocols !== "object" || Array.isArray(c.protocols) || !Object.entries(c.protocols).every(([k, v]) => PROTOCOLS.includes(k) && int(v))) return "protocols must be counts by known protocol";
  if (Object.values(c.protocols).reduce((a, v) => a + v, 0) !== c.calls) return "protocol counts must add up to calls";
  return null;
}

function ingest(bodyFile, issue) {
  const body = readFileSync(bodyFile, "utf8").slice(0, 20000);
  const m = body.match(/```json\s*([\s\S]*?)```/);
  if (!m) { console.log("No ```json block found. Use the link printed by: npx saktum receipts contribute <logs>"); process.exit(1); }
  let c; try { c = JSON.parse(m[1]); } catch { console.log("The json block is not valid JSON."); process.exit(1); }
  const err = validate(c); if (err) { console.log(`Not recorded: ${err}.`); process.exit(1); }
  if (!/^\d+$/.test(String(issue))) { console.log("Bad issue number."); process.exit(1); }
  mkdirSync(DIR, { recursive: true });
  const seen = existsSync(LOG) ? readFileSync(LOG, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [];
  if (seen.some((s) => s.issue === Number(issue))) { console.log("Already recorded."); return; }
  appendFileSync(LOG, JSON.stringify({ issue: Number(issue), receivedAt: new Date().toISOString().slice(0, 10), ...c }) + "\n");
  console.log(`Recorded: ${c.verifiedCalls} verified call(s) in ${c.week}.`);
}

const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
const fmt = (v) => Number(v).toLocaleString("en-US");
function render() {
  mkdirSync(DIR, { recursive: true });
  const strip = (c) => Object.fromEntries(Object.entries(c).filter(([k]) => k !== "issue" && k !== "receivedAt"));
  const rows = existsSync(LOG) ? readFileSync(LOG, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((c) => !validate(strip(c))) : [];
  const sum = (k) => rows.reduce((a, c) => a + c[k], 0);
  const weeks = [...new Set(rows.map((c) => c.week))].sort();
  const byWeek = weeks.map((w) => ({ week: w, verifiedCalls: rows.filter((c) => c.week === w).reduce((a, c) => a + c.verifiedCalls, 0), contributions: rows.filter((c) => c.week === w).length }));
  const summary = { updated: new Date().toISOString().slice(0, 10), contributions: rows.length, verifiedCalls: sum("verifiedCalls"), calls: sum("calls"), blocked: sum("blocked"), asked: sum("asked"), byWeek };
  writeFileSync(`${DIR}/summary.json`, JSON.stringify(summary, null, 2) + "\n");
  const max = Math.max(1, ...byWeek.map((w) => w.verifiedCalls));
  const body = rows.length === 0 ? `<p class="lede">No contributions yet. The first ones will appear here within minutes of being submitted.</p>`
    : `<div class="grid"><div class="kv"><small>Verified agent calls reported</small><b>${fmt(summary.verifiedCalls)}</b></div><div class="kv"><small>Blocked by rules</small><b>${fmt(summary.blocked)}</b></div><div class="kv"><small>Sent to a person</small><b>${fmt(summary.asked)}</b></div><div class="kv"><small>Contributions</small><b>${rows.length}</b></div></div>
<h2>By week</h2><table>${byWeek.slice(-26).map((w) => `<tr><td>${esc(w.week)}</td><td style="width:55%"><div class="bar"><span style="width:${Math.round((w.verifiedCalls / max) * 100)}%"></span></div></td><td class="num">${fmt(w.verifiedCalls)}</td></tr>`).join("")}</table>`;
  writeFileSync(`${DIR}/index.html`, `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Verified agent calls · Saktum</title>
<meta name="description" content="Saktum's north star, verified agent calls per week, from anonymous totals people choose to share.">
<style>:root{--ink:#16151d;--ink2:#55536a;--line:#e3e1ec;--bg:#fbfaff;--card:#fff;--acc:#5b3fd1}@media (prefers-color-scheme:dark){:root{--ink:#eeedf5;--ink2:#a9a6bf;--line:#2c2a3a;--bg:#121119;--card:#1a1924;--acc:#a593ff}}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 Inter,system-ui,-apple-system,Segoe UI,sans-serif}main{max-width:900px;margin:0 auto;padding:32px 16px 64px}h1{font-size:34px;line-height:1.15;margin:6px 0 10px}
.k{color:var(--acc);font-weight:700;font-size:12px;letter-spacing:.08em;text-transform:uppercase}.lede{font-size:18px;color:var(--ink2)}.muted{color:var(--ink2)}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;margin:18px 0}
.kv{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:12px}.kv small{color:var(--ink2)}.kv b{display:block;font-size:26px}table{width:100%;border-collapse:collapse}td{padding:7px 6px;border-bottom:1px solid var(--line)}
.num{text-align:right;font-variant-numeric:tabular-nums;width:90px}.bar{background:var(--line);border-radius:6px;height:10px;overflow:hidden}.bar span{display:block;height:100%;background:var(--acc)}pre{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:10px 12px;overflow-x:auto}a{color:var(--acc)}</style></head>
<body><main><div class="k">Open data · north star · updated ${summary.updated}</div><h1>Verified agent calls</h1>
<p class="lede">Agent actions decided by Saktum and recorded in signed receipts that verified on the contributor's machine. Shared by choice, as anonymous totals: counts only, no tools, names, reasons, keys or machines.</p>
${body}
<h2>Add yours</h2><pre>npx saktum receipts contribute .saktum/receipts</pre><p class="muted"><b>Self-reported.</b> Each contributor's logs were checked on their own machine; this page can only check that the totals are well-formed, so treat them as a floor of reported use, not an audited number. Raw data: <a href="contributions.jsonl">contributions.jsonl</a> · <a href="summary.json">summary.json</a>. <a href="../adoption/">Open numbers</a> · <a href="../">Census</a></p>
</main></body></html>\n`);
  console.log(`Rendered ${rows.length} contribution(s).`);
}

const [cmd, a, b] = process.argv.slice(2);
if (cmd === "ingest") ingest(a, b); else if (cmd === "render") render(); else { console.log("usage: calls.mjs ingest <body.md> <issue> | render"); process.exit(2); }
