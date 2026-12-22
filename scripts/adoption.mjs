// Open numbers: public signals of Saktum's use, collected weekly by a bot from public sources only, with a history so the
// trend is visible. Nothing here comes from inside anyone's systems (Saktum has no telemetry).
// Usage: GITHUB_TOKEN=... node scripts/adoption.mjs   -> docs/adoption/history.jsonl (one row per day), index.html, latest.json
import { readFileSync, writeFileSync, appendFileSync, existsSync, mkdirSync } from "node:fs";

const DIR = "docs/adoption", HIST = `${DIR}/history.jsonl`, REPO = "soodhere/saktum-check", PKG = "saktum";
const gh = async (path) => {
  const r = await fetch(`https://api.github.com/${path}`, { headers: { Accept: "application/vnd.github+json", "User-Agent": "saktum-adoption-bot", ...(process.env.GITHUB_TOKEN ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}) } });
  if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
  return r.json();
};
const safe = async (f) => { try { return await f(); } catch (e) { console.log(`skipped: ${e.message}`); return null; } };
const lines = (f) => (existsSync(f) ? readFileSync(f, "utf8").split("\n").filter(Boolean).length : 0);

mkdirSync(DIR, { recursive: true });
const repo = await safe(() => gh(`repos/${REPO}`));
const topic = await safe(() => gh(`search/repositories?q=${encodeURIComponent("topic:saktum-rules")}&per_page=100`));
const rulesFiles = await safe(() => gh(`search/code?q=${encodeURIComponent("path:.saktum filename:agents.yml")}&per_page=100`));
const week = await safe(async () => (await fetch(`https://api.npmjs.org/downloads/point/last-week/${PKG}`)).json());
const month = await safe(async () => (await fetch(`https://api.npmjs.org/downloads/point/last-month/${PKG}`)).json());
const row = {
  date: new Date().toISOString().slice(0, 10),
  npmWeek: week?.downloads ?? null, npmMonth: month?.downloads ?? null,
  stars: repo?.stargazers_count ?? null, forks: repo?.forks_count ?? null,
  reposWithRulesTopic: topic?.total_count ?? null, publicRulesFiles: rulesFiles ? rulesFiles.items.filter((i) => i.repository.full_name !== REPO).length : null,
  exposureContributions: lines("docs/exposure/contributions.jsonl"), ledgerEntries: lines("docs/ledger/ledger.jsonl"),
  // v0.27: the trust network's first numbers, from the public ledger. Keys listed in manual.json "founderKeys" do not count.
  ...(() => { const own = new Set((() => { try { return JSON.parse(readFileSync("docs/adoption/manual.json", "utf8")).founderKeys ?? []; } catch { return []; } })());
    const st = (() => { try { return readFileSync("docs/ledger/ledger.jsonl", "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)).map((e) => e.statement).filter(Boolean); } catch { return []; } })();
    const reps = st.filter((s) => s.type === "reproduction" && s.verdict === "reproduced" && !own.has(s.mine?.signer));
    return { independentReproductions: reps.length, reproducers: new Set(reps.map((s) => s.mine?.signer)).size, findingsReported: st.filter((s) => s.type === "finding-commit" && !own.has(s.tester)).length }; })(),
  reportedVerifiedCalls: (() => { try { return JSON.parse(readFileSync("docs/calls/summary.json", "utf8")).verifiedCalls ?? 0; } catch { return 0; } })()
};
const history = existsSync(HIST) ? readFileSync(HIST, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [];
if (!history.some((h) => h.date === row.date)) { appendFileSync(HIST, JSON.stringify(row) + "\n"); history.push(row); }
const latest = history[history.length - 1];
writeFileSync(`${DIR}/latest.json`, JSON.stringify(latest, null, 2) + "\n");
const repos = (topic?.items ?? []).slice(0, 50).map((r) => r.full_name).filter((n) => /^[\w.-]+\/[\w.-]+$/.test(n));
const fmt = (v) => (v === null || v === undefined ? "—" : Number(v).toLocaleString("en-US"));
// Hand-kept counts that no public API shows (design-partner calls, pilots) and the goals for the decision gate.
// Edit docs/adoption/manual.json by hand; the bot never writes it.
const MANUAL = (() => { try { return JSON.parse(readFileSync(`${DIR}/manual.json`, "utf8")); } catch { return {}; } })();
const goals = MANUAL.goals ?? {}, gateDate = MANUAL.gateDate ?? "2027-01-31", baseline = MANUAL.baselineDate ?? history[0]?.date;
const base = history.find((h) => h.date >= (baseline ?? "")) ?? history[0] ?? {};
const val = (k) => (k in (MANUAL.counts ?? {}) ? MANUAL.counts[k] : latest[k]);
// People first: signals a person had to choose to send. Machine-heavy numbers next. Loops that need users last.
const GROUPS = [
  ["The trust network", "People other than us checking tools, from the public ledger", [
    ["independentReproductions", "Independent reproductions", "Someone reran a tool's checks and signed what they saw: <code>npx saktum reproduce</code>"],
    ["reproducers", "People reproducing", "Distinct keys; the founder's keys are excluded"],
    ["findingsReported", "Findings reported by testers", "Commitments only; details are published after 90 days"]]],
  ["People", "Signals a person chose to send", [
    ["stars", "GitHub stars", ""],
    ["publicRulesFiles", "Public repositories with .saktum/agents.yml", "From GitHub code search; private repositories are not visible"],
    ["reposWithRulesTopic", "Repositories listed with the saktum-rules topic", "Opt-in: <code>npx saktum rules badge</code>"],
    ["officeHours", "Teams helped in rules office hours", "Kept by hand: a team sent its replay summary and got a tuned rules file back"],
    ["partnerCalls", "Design-partner conversations", "Kept by hand"],
    ["pilots", "Pilots running", "Kept by hand"]]],
  ["Machines and people", "Downloads are not users", [
    ["npmWeek", "npm downloads, last 7 days", "Mostly package mirrors, security scanners and CI: every new version is fetched by machines"],
    ["npmMonth", "npm downloads, last 30 days", ""], ["forks", "GitHub forks", ""]]],
  ["Loops that start with users", "Opt-in and anonymous; these move once the numbers above do", [
    ["reportedVerifiedCalls", "Verified agent calls reported (all time)", "Self-reported totals: <a href=\"../calls/\">details</a>"],
    ["exposureContributions", "Machines in the State of agent exposure", ""],
    ["ledgerEntries", "Entries in the public trust ledger", "Signed attestations"]]]];
const spark = (k) => { const v = history.slice(-12).map((h) => h[k]).filter((x) => typeof x === "number"); if (v.length < 2 || Math.min(...v) === Math.max(...v)) return ""; const max = Math.max(...v, 1);
  return `<svg width="96" height="22" viewBox="0 0 96 22" aria-hidden="true"><polyline fill="none" stroke="currentColor" stroke-width="2" points="${v.map((x, i) => `${(i * 94) / (v.length - 1) + 1},${21 - (x / max) * 20}`).join(" ")}"/></svg>`; };
const goalCell = (k) => (goals[k] === undefined ? "" : `<small>goal ${fmt(goals[k])}</small>`);
const log = (MANUAL.log ?? []).map((e) => `<li><b>${e.date}</b> ${e.text}</li>`).join("");
writeFileSync(`${DIR}/index.html`, `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Open numbers · Saktum</title>
<meta name="description" content="Saktum's traction in public: a baseline published before launch, goals for ${gateDate}, and weekly numbers from public sources.">
<style>:root{--ink:#16151d;--ink2:#55536a;--line:#e3e1ec;--bg:#fbfaff;--card:#fff;--acc:#5b3fd1}@media (prefers-color-scheme:dark){:root{--ink:#eeedf5;--ink2:#a9a6bf;--line:#2c2a3a;--bg:#121119;--card:#1a1924;--acc:#a593ff}}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 Inter,system-ui,-apple-system,Segoe UI,sans-serif}main{max-width:900px;margin:0 auto;padding:32px 16px 64px}h1{font-size:34px;margin:6px 0 10px}
.k{color:var(--acc);font-weight:700;font-size:12px;letter-spacing:.08em;text-transform:uppercase}.lede{font-size:18px;color:var(--ink2)}.muted{color:var(--ink2)}table{width:100%;border-collapse:collapse}
td{padding:9px 6px;border-bottom:1px solid var(--line)}td.n{font-size:22px;font-weight:700;text-align:right;font-variant-numeric:tabular-nums;width:90px}td.g{text-align:right;width:90px}td.s{color:var(--acc);width:100px}small{color:var(--ink2)}a{color:var(--acc)}
.box{border:1px solid var(--line);background:var(--card);border-radius:14px;padding:14px 18px;margin:18px 0}</style></head>
<body><main><div class="k">Open numbers · updated ${latest.date}</div><h1>Traction, in public</h1>
<p class="lede">We publish our numbers from the start: a baseline taken ${baseline ?? "before launch"}, before any public launch, and the goals we will be judged against on ${gateDate}. Collected weekly by a bot from GitHub and npm, plus a few counts kept by hand. Saktum has no telemetry, so this is a floor, not a total.</p>
${log ? `<div class="box"><b>Launch log</b><ul style="margin:6px 0 0">${log}</ul></div>` : ""}
${GROUPS.map(([title, what, metrics]) => `<h2 style="margin-bottom:2px">${title}</h2>${what ? `<small>${what}</small>` : ""}<table>${metrics.map(([k, label, note]) => `<tr><td>${label}${note ? `<br><small>${note}</small>` : ""}</td><td class="s">${spark(k)}</td><td class="g">${goalCell(k)}</td><td class="n">${fmt(val(k))}</td></tr>`).join("")}</table>`).join("")}
${repos.length ? `<h2>Repositories that list their rules publicly</h2><p>${repos.map((n) => `<a href="https://github.com/${n}">${n}</a>`).join(" · ")}</p>` : ""}
<p class="muted">History: <a href="history.jsonl">history.jsonl</a> (baseline row: ${base.date ?? "—"}). Hand-kept counts: <a href="manual.json">manual.json</a>. <a href="../exposure/">State of agent exposure</a> · <a href="../">Census</a> · <a href="https://saktum.vercel.app">saktum.vercel.app</a></p>
</main></body></html>\n`);
console.log(JSON.stringify(row));
