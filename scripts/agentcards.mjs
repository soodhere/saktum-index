// Agent identity in public registries: how many agent cards are signed, and how many claim a well-known brand from a
// domain that is not that brand's. Reads each card (passive: nothing is called on the agents) with
// `saktum check --agent-card --json`, and publishes TOTALS ONLY: no agent, card or address is ever named.
// Input: data/agent-cards.txt, one public card address per line (from public registries; # for comments).
// Usage: node scripts/agentcards.mjs   -> docs/agent-identity/index.html and summary.json
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { execFile } from "node:child_process";
const SAKTUM = process.env.SAKTUM ?? "npx -y saktum@0.24.0";
const LIST = "data/agent-cards.txt", OUT = "docs/agent-identity";
const urls = existsSync(LIST) ? [...new Set(readFileSync(LIST, "utf8").split("\n").map((l) => l.trim()).filter((l) => /^https:\/\//.test(l)))].slice(0, 2000) : [];
const run = (u) => new Promise((res) => execFile("sh", ["-c", `${SAKTUM} check --agent-card "$U" --json`], { env: { ...process.env, U: u }, timeout: 60_000, maxBuffer: 2_000_000 },
  (err, stdout) => { try { res(JSON.parse(stdout)); } catch { res(undefined); } }));
const results = []; let i = 0;
await Promise.all(Array.from({ length: 4 }, async () => { while (i < urls.length) { const u = urls[i++]; results.push(await run(u)); } }));
const ok = results.filter((r) => r && r.saktumAgentCardCheck === "0.1");
const has = (r, id) => r.findings.some((f) => f.id === id);
const n = (f) => ok.filter(f).length;
const s = { updated: new Date().toISOString().slice(0, 10), listed: urls.length, readable: ok.length,
  signed: n((r) => r.signatures.count > 0), signatureVerified: n((r) => r.signatures.verified > 0),
  keyOnOwnDomain: n((r) => r.signatures.verified > 0 && !has(r, "CARD-KEY-IN-CARD") && !has(r, "CARD-KEY-OTHER-DOMAIN")),
  claimBrand: n((r) => Boolean(r.brand)), claimBrandWithoutProof: n((r) => has(r, "CARD-BRAND-CLAIM")), lookalikeName: n((r) => has(r, "CARD-BRAND-LOOKALIKE")),
  signatureInvalid: n((r) => has(r, "CARD-SIGNATURE-INVALID")), noTls: n((r) => has(r, "CARD-HTTP")),
  grades: Object.fromEntries(["A", "B", "C", "D", "F"].map((g) => [g, n((r) => r.grade === g)])) };
mkdirSync(OUT, { recursive: true }); writeFileSync(`${OUT}/summary.json`, JSON.stringify(s, null, 2) + "\n");
const pct = (k) => (s.readable ? `${Math.round((s[k] / s.readable) * 100)}%` : "-");
const row = (label, k, note = "") => `<tr><td>${label}${note ? `<br><small>${note}</small>` : ""}</td><td class="n">${s[k]}</td><td class="n">${pct(k)}</td></tr>`;
writeFileSync(`${OUT}/index.html`, `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Agent identity in public registries · Saktum</title>
<meta name="description" content="How many public agent cards are signed, and how many claim a well-known brand without proof. Totals only.">
<style>:root{--ink:#16151d;--ink2:#55536a;--line:#e3e1ec;--bg:#fbfaff;--acc:#5b3fd1}@media (prefers-color-scheme:dark){:root{--ink:#eeedf5;--ink2:#a9a6bf;--line:#2c2a3a;--bg:#121119;--acc:#a593ff}}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 Inter,system-ui,-apple-system,Segoe UI,sans-serif}main{max-width:860px;margin:0 auto;padding:32px 16px 64px}h1{font-size:32px;margin:6px 0 10px}
.k{color:var(--acc);font-weight:700;font-size:12px;letter-spacing:.08em;text-transform:uppercase}.lede{font-size:18px;color:var(--ink2)}table{width:100%;border-collapse:collapse;margin:16px 0}td,th{padding:8px 6px;border-bottom:1px solid var(--line);text-align:left}
.n{text-align:right;font-variant-numeric:tabular-nums;width:90px}small{color:var(--ink2)}a{color:var(--acc)}</style></head><body><main>
<div class="k">Open data · updated ${s.updated}</div><h1>Agent identity in public registries</h1>
<p class="lede">An agent card is an agent's own description of itself. This counts how many public cards can prove who published them, and how many use a well-known brand's name from a domain that is not that brand's.</p>
${s.readable ? `<table><tr><th>Of ${s.readable} agent cards read</th><th class="n">Count</th><th class="n">Share</th></tr>
${row("Signed", "signed")}${row("Signature verifies", "signatureVerified")}${row("Signed with a key on the publisher's own domain", "keyOnOwnDomain", "the only kind of signature that shows who published the card")}
${row("Use a well-known brand's name", "claimBrand")}${row("... from a domain that is not that brand's", "claimBrandWithoutProof", "for example a bank's name on an unrelated domain")}
${row("Name one typo from a brand", "lookalikeName")}${row("Signature does not verify", "signatureInvalid")}${row("Served without TLS", "noTls")}</table>` : `<p>No cards checked yet.</p>`}
<h2>Method</h2><p class="muted">Each address in the list (collected from public agent registries) is read once with <code>npx saktum check --agent-card &lt;address&gt; --json</code>: the card and any signing key it names are fetched; the agents are never called. A brand claim is a payment, banking or platform brand in the card's name or provider; "without proof" means the card is not served from one of that brand's domains. ${s.listed - s.readable} of ${s.listed} addresses could not be read. Totals only: no agent, card or address is named, here or in <a href="summary.json">summary.json</a>.</p>
<p><a href="../">Census</a> · <a href="../adoption/">Open numbers</a></p></main></body></html>\n`);
console.log(`Checked ${s.readable} of ${s.listed}: ${s.signed} signed, ${s.claimBrandWithoutProof} claim a brand without proof.`);
