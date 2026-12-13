# Saktum MCP Trust Census

**Passports:** [MCP Server Passports](https://soodhere.github.io/saktum-index/passports/), a visual page for every server whose publisher recorded an attestation.

**The trust ledger:** [docs/ledger](docs/ledger/README.md), a public, append-only log of signed attestations for MCP servers (open an issue titled `Attest: …`, or run `saktum attest --publish`).

**State of agent exposure:** [docs/exposure](https://soodhere.github.io/saktum-index/exposure/), anonymous totals (counts only) from people who ran `npx saktum exposure --contribute` and chose to submit the pre-filled issue. Checked against a strict allowlist by `scripts/exposure.mjs`; the issue body is never executed.

**Verified agent calls (the north star):** [docs/calls](https://soodhere.github.io/saktum-index/calls/), anonymous totals from `npx saktum receipts contribute <logs>`: counts of agent actions recorded in receipts that verified on the contributor's machine. Self-reported (the page says so); checked against a strict allowlist by `scripts/calls.mjs`, never executed. Workflow: `.github/workflows/calls.yml`. The open numbers page groups every signal by loop of the flywheel.

**Open numbers:** [docs/adoption](https://soodhere.github.io/saktum-index/adoption/), public signals of Saktum's use (npm downloads, public rules files, opt-in topic, contributions, ledger), collected weekly by `scripts/adoption.mjs` from public sources, with history.

**The maturity model:** [Saktum MCP Maturity Model 1.0](docs/maturity-model.md), an open specification (CC BY 4.0).

**Read the report:** [State of MCP Trust, December 2026](https://soodhere.github.io/saktum-index/) ([November](https://soodhere.github.io/saktum-index/2026-11.html)) (aggregates only; no server is named).

A monthly census of the public MCP server ecosystem with [Saktum Check](https://github.com/soodhere/saktum-check),
producing the **State of MCP Trust** report: the Saktum MCP Maturity Model, the trust quadrant, ecosystem statistics and
fixes for maintainers.

## Get your server's report
Open an issue titled **`Scan: your-package-name`** (or `Scan: https://your-server/mcp`). A bot replies with a Saktum Check
report in a few minutes. Or run it yourself: `npx saktum check -- npx -y your-package-name`.

## How the census works
1. **Discovery** (`scripts/discover.mjs`): npm packages tagged `mcp-server`, ranked by weekly downloads.
2. **Broad census** (`scripts/static.mjs`): supply-chain signals from public registry metadata only: provenance, install
   scripts, deprecation, licence, source repository, dependencies, MCP SDK use. No code is executed.
3. **Deep census** (`scripts/deep.mjs`): the most-used runnable servers are installed **with install scripts disabled** and
   checked with Saktum Check in **passive mode** (no tool is called, no credentials supplied), on disposable machines.
4. **Aggregate and render** (`scripts/aggregate.mjs`, `scripts/render.mjs`): maturity levels, quadrant, statistics, and
   the report page. Public output contains aggregates only.

At scale, `.github/workflows/census.yml` runs steps 1 to 4 across up to 20 parallel GitHub Actions runners.

## Saktum MCP Maturity Model
| Level | Name | Evidence |
| --- | --- | --- |
| L1 | Responds | Starts, completes the MCP handshake, lists tools |
| L2 | Conformant | No failed conformance checks |
| L3 | Safe by default | No failed security checks |
| L4 | Agent-ready | Agent readiness A (annotations, descriptions, context cost) |
| L5 | Assured | npm provenance and no install scripts |

## State of agent files (v0.25)

`scripts/agentfiles.mjs` samples public CLAUDE.md, AGENTS.md, Cursor rules, Copilot instructions and agent settings
through GitHub code search (read-only) and checks them with `saktum check --agent-files`. Published totals only: no
repository is named and no file content is kept. Run by hand: Actions, agent-files, Run workflow. Output:
docs/agent-files/.

## Agent identity census (v0.24)

Monthly (and on demand), `scripts/agentcards.mjs` reads the public A2A agent cards listed in `data/agent-cards.txt`
(one https address per line) with `saktum check --agent-card` and publishes **totals only** to `docs/agent-identity/`:
how many cards were reachable, signed, served over TLS, claimed a well-known brand from another domain, or looked like
one. No card, company or address is named on the page. Add addresses of cards that are already public; the check only
fetches the card (and a key set it names), never calls the agent.

## Ethics and safety
- **Passive only:** the census never calls a server's tools and never supplies credentials. Remote servers are never probed
  beyond what an MCP client does when connecting.
- **No naming in public:** published reports contain aggregates only. Individual results are shared only with the
  maintainer, on request. Maintainers can ask for their package to be excluded.
- **Isolation:** packages are installed with install scripts disabled and run on disposable machines with no secrets.
  The scan bot runs untrusted code only in a job with a read-only token; the job that comments never runs untrusted code.
- **Point in time:** results describe each package version at the time of the census and are not a guarantee of security.

## Running the census (v2)

One-time set-up (keeps individual results private even though workflow artifacts on a public repository are downloadable):
1. `node scripts/sealing.mjs keys` creates `census-public.pem` (commit it) and `census-private.pem`.
2. `gh secret set CENSUS_PRIVATE_KEY < census-private.pem`, then move `census-private.pem` somewhere safe outside the repository.

Run: Actions, **census**, Run workflow (dry run first: deep_count 50, shards 2, remote_count 50). The `census-report`
artifact holds the public aggregate report; `census-private-sealed` holds per-server results, which only you can open:
`node scripts/sealing.mjs unseal private.sealed` (with `census-private.pem` in the folder).
