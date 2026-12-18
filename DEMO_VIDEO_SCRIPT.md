# 🎬 ShipGuard Sentinel — OBSOLETE fixture-era demo script (superseded by live 4:25 video, 2026-12-18)

> Do not use: this script predates live Teamwork Graph verification, references 26 tests (now 42), and shows demo fixtures. The current demo video is recorded from the live test-org app.

**Target:** public YouTube, English narration or English subtitles, under 3 minutes.

**Rule:** Never present the local `PROJ-*` fixtures as real customer, Jira, Confluence, Bitbucket, Opsgenie, Rovo, or Teamwork Graph data. On-screen labels must say **DEMO FIXTURE — NOT LIVE TENANT DATA** until an actual Forge development/test-org query is captured.

## 0:00–0:20 — problem and principle

**Visual:** ShipGuard title, then the dashboard header showing the fixture label.

**Narration:**

> Release decisions fail when context is missing. ShipGuard Sentinel is an evidence-first release-readiness prototype for Atlassian Forge. Its principle is simple: receipts over hallucinations.

## 0:20–1:05 — deterministic fixture demo

**Visual:** Run `npm run check`; show 26 passing tests. Open local preview. Select `PROJ-1042`, then `PROJ-1088`.

**Narration:**

> This standalone preview uses labelled demo fixtures so the deterministic scoring engine can be tested safely and reproducibly. For each scenario, ShipGuard calculates a bounded risk score, emits receipts, identifies unresolved blockers, and provides a remediation checklist. Here, the red scenario is blocked; the green scenario has no unresolved fixture blockers.

**Required on-screen caption:**

> DEMO FIXTURES ONLY — NOT LIVE TENANT DATA

## 1:05–1:35 — no fabricated live fallback

**Visual:** Enter an unknown key and show the visible “No verified result” error. Show the Teamwork Graph tab and the persisted query source.

**Narration:**

> The important safety behavior is what ShipGuard refuses to do. An unknown local key is rejected instead of producing fabricated release evidence. In Forge live mode, ShipGuard uses a registered Teamwork Graph persisted query. If its query key, permission, or response is missing, the app fails visibly instead of falling back to demo data.

## 1:35–2:00 — Forge, Rovo, and MCP implementation

**Visual:** Show `manifest.yml` modules for the Jira surface, Rovo agent/actions, and MCP module. Show MCP tab, then local JSON-RPC response.

**Narration:**

> The Forge manifest defines Jira UI surfaces, a Rovo agent with actions, and an MCP module. The repository includes a JSON-RPC 2.0 MCP implementation. This local response demonstrates the protocol implementation; external IDE or Rovo compatibility is claimed only after a real test-org run.

## 2:00–2:25 — live-validation path

**Visual:** Show `docs/teamwork-graph/README.md` and `shipguard-issue-context.cypher`.

**Narration:**

> The remaining integration path is explicit: register the Forge app, validate and save the persisted query in Teamwork Graph Query Builder, configure the returned query key in a test organization, and capture a real response. The source documents each of those steps and keeps the query key out of Git.

## 2:25–2:35 — close

**Visual:** README summary and public repository link.

**Narration:**

> ShipGuard Sentinel turns release-readiness decisions into inspectable evidence. Build with context. Ship with confidence.

## Replace this demo only after real live proof exists

After an authenticated test-org run, replace the fixture section with a short recording that visibly shows:

1. the test Jira site and installed development app,
2. a real non-sensitive issue key,
3. the returned Teamwork Graph result and its source label,
4. the persisted-query configuration without exposing its key, and
5. a real Rovo action or Forge resolver response.

Keep the final video under 3 minutes and retain English subtitles.
