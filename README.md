# ShipGuard Sentinel
### Evidence-first release-readiness checks for Atlassian Forge

**Codegeist 2026 project · live-verified; production deployed (Forge production v2.2.0, development v5.1.0)**

Live evidence (2026-12-18, dev-notex.atlassian.net): dashboard and KAN-1 issue panel return the same live Teamwork Graph result — release v2.4.0, 1 issue assessed (KAN-1), risk 55/100, CAUTION_REQUIRED, 0 blocked, receipts REC-DOC-MISSING-KAN-1 (+25) and REC-LIVE-COVERAGE-KAN-1 (+15). In-app MCP JSON-RPC dispatch of `calculate_blast_radius` returns the same live result. Production environment is deployed (v2.2.0) with Teamwork Graph query keys configured, sharing is enabled, and the judge installation link (available in the Devpost submission) was created and verified. Demo video is public: https://youtu.be/1GGR0au9Joc (3:04). Devpost submission is submitted. Not yet proven: Rovo agent live invocation (Rovo is not enabled on the test site; module and actions are configured only) and external MCP-client compatibility.

[![Tests](https://img.shields.io/badge/tests-local%20suite%20passing-brightgreen.svg)](tests/)
[![Forge](https://img.shields.io/badge/Atlassian-Forge%20Custom%20UI-blue.svg)](https://developer.atlassian.com/platform/forge/)
[![Rovo](https://img.shields.io/badge/Rovo-agent%20and%20actions-purple.svg)](manifest.yml)
[![MCP](https://img.shields.io/badge/MCP-JSON--RPC%202.0-0052CC.svg)](src/mcp_server.js)
[![License](https://img.shields.io/badge/license-Apache--2.0-success.svg)](LICENSE)

## What ShipGuard does

ShipGuard gives a release reviewer a deterministic risk score and a traceable evidence trail. It has two intentionally distinct modes:

1. **Standalone demo mode** uses a finite set of clearly labelled local fixtures. It exists for reproducible tests and a safe UI preview; it never claims to be customer, Jira, or Teamwork Graph data.
2. **Forge live mode** calls registered Teamwork Graph persisted queries as the current user. If a query key, permission, or result is unavailable, it fails visibly rather than silently replacing live evidence with a simulation.

The scoring engine emits receipts for data it actually receives and flags missing evidence. It does not infer a CI result, service tier, schema state, or on-call status that a configured graph query did not return.

## Live evidence workflow

A live release assessment uses **two separately registered persisted queries**:

```text
JiraVersion → JiraWorkItem membership query
        │
        └── for every returned key: issue-context query → deterministic assessment
```

- `SHIPGUARD_TWG_RELEASE_QUERY_KEY` selects only `JiraWorkItem` records linked to the requested `JiraVersion`.
- `SHIPGUARD_TWG_ISSUE_QUERY_KEY` retrieves evidence for each returned issue key.
- Both persisted-query connections follow `pageInfo.hasNextPage` and `endCursor` (`first: 25`, `after`) with a 100-page safety bound. The release Cypher returns one issue per row so cursor pagination covers the full membership set.
- A zero-row live release result is **`EVIDENCE_UNAVAILABLE`**, not `READY`, because Teamwork Graph can return successful empty results when data is absent, scopes are withheld, or the current user cannot see the data.
- The current live issue query does not verify documentation freshness, downstream-service inventory, or PR/CI state. These gaps are scored as unknown evidence and force `CAUTION_REQUIRED` (or `BLOCKED` if other risk thresholds apply); they are never interpreted as clean checks.
- Release aggregation is conservative: any blocked issue blocks the release; any caution/incomplete issue requires review; only fully covered assessments can become `READY`.
- Live mode never inserts a demo release list or demo issue result.

The exact contracts, six granular graph scopes, query files, and owner setup are in [`docs/teamwork-graph/README.md`](docs/teamwork-graph/README.md).

## Verified capabilities (local tests + live test org)

| Capability | Evidence |
| --- | --- |
| Deterministic scoring and receipts | Native Node test suite |
| Demo fixture isolation | Unknown demo issues and releases return errors/empty evidence instead of substitute data |
| Live issue-query safety | Missing configuration, malformed keys, HTTP/GraphQL failures, response-shape errors, and key mismatch fail closed |
| Live release-query safety | Missing release query key, invalid version, required-column failure, empty evidence, and returned-membership mapping are tested without fixture fallback |
| Release verdict safety | Empty membership maps to `EVIDENCE_UNAVAILABLE`; caution/incomplete issue evidence cannot aggregate to `READY` |
| Teamwork Graph pagination | Cursor pages are followed, missing pagination metadata and repeated/missing cursors fail closed, and release membership is returned one issue per row |
| Evidence coverage | Missing live documentation freshness, downstream inventory, and PR/CI evidence are explicit gaps, not passing checks |
| Bounded release assessment | At most four issue assessments execute concurrently; a failed issue prevents a partial release verdict |
| MCP JSON-RPC protocol handling | Tests for initialization, tools, batches, and errors |
| Local interactive preview | `npm start` serves the fixture-labelled dashboard and local MCP endpoint |
| Forge bridge build | `npm run build:frontend` bundles `@forge/bridge` for Custom UI |

For the complete local verification and residual-risk record, see [`FINALIZATION_REPORT.md`](FINALIZATION_REPORT.md).

## Quick start: local demo

Use Node.js **22.23.4+** or **24.22.1+** (the same supported runtime family used by the Forge manifest), then run:

```bash
npm ci
npm run check
npm start
```

Open `http://localhost:3000`. The server binds to `127.0.0.1` only, and the header identifies this as **DEMO FIXTURE — NOT LIVE TENANT DATA**. Use only the listed sample issue keys; arbitrary input is rejected rather than fabricated.

## Forge development/test-environment setup

> Teamwork Graph is a Forge Preview capability. Validate the workflow first in an approved organization with non-sensitive Jira test data. Do not claim a shareable judge installation until the owner has deployed, installed, and tested the app from a clean Jira test environment with an administrator granting the requested graph scopes.

1. Use Node.js 22.23.4+ or 24.22.1+ and authenticate as the app owner with the current Forge CLI.
2. Build the Custom UI and register the real Forge app identity:

   ```bash
   npm run build:frontend
   forge register
   forge lint
   forge deploy -e development
   ```

   `forge register` writes the real app identity into `manifest.yml`. Do not invent an app ID.

3. Follow [`docs/teamwork-graph/README.md`](docs/teamwork-graph/README.md) to validate and register both persisted Cypher files:

   - `shipguard-issue-context.cypher`
   - `shipguard-release-issues.cypher`

4. Set the returned query keys outside source control:

   ```bash
   forge variables set SHIPGUARD_TWG_ISSUE_QUERY_KEY
   forge variables set SHIPGUARD_TWG_RELEASE_QUERY_KEY
   ```

5. Redeploy and install only in the approved test Jira site. An organization administrator may be required for graph scopes.
6. Capture a real issue response and a real release response before claiming live Teamwork Graph functionality in a demo, Devpost update, or bonus-track field.

## Architecture

```text
Forge Custom UI ── @forge/bridge invoke ── Forge resolver
                                              │
                             ┌────────────────┴─────────────────┐
                             │                                  │
                    issue audit                       release assessment
                             │                                  │
          persisted issue-context query      persisted JiraVersion membership query
                             │                                  │
                    returned evidence             live issue audit per returned key

Standalone server ── explicit local fixtures only (never a Forge fallback)
Rovo agent/actions ── shared release orchestration / deterministic receipts
MCP JSON-RPC server ── local demo endpoint / protocol tests
```

## Teamwork Graph query contract

The live adapter is [`src/live_teamwork_graph.js`](src/live_teamwork_graph.js). The saved-query source and setup guide are in [`docs/teamwork-graph/`](docs/teamwork-graph/).

| Saved query | Required result aliases |
| --- | --- |
| Issue context | `issue`, `blockers`, `linkedWorkItems`, `contextLinks` |
| Release membership | `version`, `issue` |

The current release query touches `JiraVersion` and `JiraWorkItem`; the issue query also reads status, priority, and Jira remote-link context (assignee is not returned by the current query). `manifest.yml` declares the six granular graph scopes required for those object types, plus `read:jira-work` and `write:jira-work`. Future query versions must add scopes and tests before using new evidence types.

## MCP local configuration

The repository includes a local line-delimited JSON-RPC MCP stdio runner (`npm run mcp:stdio`). It is not a hosted public endpoint. For local development:

```json
{
  "mcpServers": {
    "shipguard": {
      "command": "node",
      "args": ["/absolute/path/to/shipguard-sentinel/src/mcp_stdio.js"]
    }
  }
}
```

Run `npm test` before using this local integration. The local MCP endpoint uses explicit demo fixtures. Inside the Forge app, MCP JSON-RPC dispatch of `calculate_blast_radius` uses the live-mode graph path (live-verified); the Rovo actions share the same handler but have not been live-tested because Rovo is not enabled on the test site.

## Codegeist evidence status

| Track / technology | Source state | Claim threshold |
| --- | --- | --- |
| Forge | Development v5.1.0 and production v2.2.0 deployed; project page and issue panel live-verified; sharing enabled, judge installation link created and verified (in Devpost submission) | judges install via the Devpost link; no configuration needed |
| Rovo | `rovo:agent` and action modules configured | NOT live-tested — Rovo is not enabled on the test site; requires a Rovo-enabled site |
| MCP | In-app JSON-RPC dispatch of `calculate_blast_radius` live-verified; other tools local stdio/demo | external IDE/client compatibility not yet proven |
| Teamwork Graph | Both persisted queries live-verified (v2.4.0, KAN-1, 55/100); query keys configured in production environment | judge-site data depends on their release versions |
| Marketplace publication | not published | do **not** select a Marketplace-published-app category |

## Security

Least-privilege scopes (eight, read-only except receipt posting), fail-closed evidence handling, strict input validation, escaped rendering, and no tenant payload logging. Full statement: [`SECURITY.md`](SECURITY.md). Privacy and terms: [`PRIVACY.md`](PRIVACY.md), [`TERMS.md`](TERMS.md).

## Security and dependency note

The dependency lockfile has known upstream advisories. Do not use a forced package downgrade as a substitute for Forge runtime testing. See [`docs/SHIPGUARD_AUDIT_2026-11-16.md`](docs/SHIPGUARD_AUDIT_2026-11-16.md) for the current independent audit and residual-risk record.

## License

Apache-2.0
