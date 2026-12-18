# ShipGuard Sentinel — independent audit and remediation record (2026-11-16)

> **Current-state note (2026-12-18):** This audit is a historical record. Its pre-deployment statements are superseded: the app is now deployed (development v5.1.0, production v2.2.0), live Teamwork Graph is verified (v2.4.0, KAN-1, 55/100, CAUTION_REQUIRED), receipt posting and in-app MCP dispatch are live-verified, 42/42 tests pass in CI (GitHub Actions run #1 SUCCESS), the demo video is public (3:04, https://youtu.be/1GGR0au9Joc), Devpost is submitted 5/5 with a verified judge installation link, and Rovo remains configured but not live-tested (not enabled on the test site). Exposed-token rotation is pending with the owner. History below is preserved unchanged.


## Scope and evidence boundary

The initial source audit examined the public repository at `https://github.com/Devv66/shipguard-sentinel`, commit `b168d9d5fc8d22052c462cb07509fe1900b4f20e`, using Node.js `20.20.2`. It found fixture-only release behavior, an incomplete live Teamwork Graph path, and Custom UI fallback problems.

This document records the subsequent **local source remediation**. It does not claim an authenticated Forge registration, deployment, installation, Teamwork Graph response, Rovo invocation, MCP client session, judge installation link, Marketplace listing, or Devpost update.

## Original audit findings and source remediation

| Initial finding | Local remediation status |
| --- | --- |
| Live query path used undocumented/raw behavior rather than `api.asUser().requestTeamworkGraph()` | Replaced with persisted-query adapters using `api.asUser().requestTeamworkGraph()`; query keys are external Forge variables. |
| Forge Custom UI did not bundle `@forge/bridge` and could show synthetic output on failure | Custom UI now bundles `@forge/bridge`; deployed Forge uses `invoke()` only, while `server.js` alone injects the labelled standalone-fixture marker. |
| Live mode could silently substitute a default/demo issue target | Live issue/release validators reject malformed input; no live graph call uses demo fallback. |
| Release assessment had only local fixture membership and live mode threw | Live release membership now uses a separately registered persisted `JiraVersion → JiraWorkItem` query, then runs the live issue-context query for returned keys. |
| Empty release data could imply an optimistic verdict | Empty live release evidence maps to `EVIDENCE_UNAVAILABLE`, never `READY`. |
| Granular Teamwork Graph scope documentation covered only the issue query | Manifest and setup docs now declare/document the six scopes needed for issue and release traversal, including `read:graph:version:jira`. |
| Receipt was described as cryptographic / could overstate Jira write success | Receipt IDs are described as unique IDs; success is returned only after Jira confirms an HTTP-successful comment write. |

## Historical local verification record (2026-11-16)

The original verification below was recorded with Node.js **22.23.4** at that time. It is historical evidence and was not re-run as part of the 2026-12-09 source correction.

| Check | Result |
| --- | --- |
| `npm ci` | Completed |
| `npm run check` | Builds Custom UI and runs the native Node test suite successfully |
| Persisted release adapter tests | Missing key, invalid version, live membership mapping/deduplication, empty evidence, and issue-audit chaining covered |
| Live issue adapter tests | Missing key, malformed key, HTTP failure, result mapping, and no-fixture fallback covered |
| Manifest check | YAML parse and six required granular Teamwork Graph scopes verified locally |
| Local server | Dashboard served with HTTP 200 |
| Local MCP `tools/list` | Returned four tools |
| Unknown demo fixture | Returned an error stating it will not fabricate release evidence |
| Source secret-pattern scan | No common credential-pattern values detected; release archive excludes `.env`, tooling, dependencies, and Git metadata |
| `git diff --check` | Passed |

## 2026-12-09 follow-up corrections

The later local release pass added cursor pagination for both persisted-query connections, changed release Cypher to return one Jira work item per row, made unknown documentation freshness and missing live evidence dimensions explicit gaps, made release aggregation conservative, bounded issue assessments to four concurrent requests, and bound the standalone preview to loopback without wildcard CORS. The exact test/install limitations for this follow-up are recorded in `../FINALIZATION_REPORT.md`.

## Teamwork Graph release contract

The local implementation intentionally splits query responsibilities:

1. `SHIPGUARD_TWG_RELEASE_QUERY_KEY` must identify a registered query based on [`shipguard-release-issues.cypher`](teamwork-graph/shipguard-release-issues.cypher). It traverses `JiraVersion` to `JiraWorkItem` and returns an `issues` list.
2. `SHIPGUARD_TWG_ISSUE_QUERY_KEY` must identify the registered [`shipguard-issue-context.cypher`](teamwork-graph/shipguard-issue-context.cypher).
3. ShipGuard calculates release-level output only from issue keys returned by step 1 and evidence returned by step 2.

A successful but empty graph response is ambiguous: it can mean no matching release, a withheld scope, or end-user permission filtering. ShipGuard exposes that ambiguity and requires review rather than declaring a ready release.

## Remaining owner-authenticated requirements

1. Run `forge login`, `forge register`, and `forge lint` as the app owner using secure local authentication.
2. Deploy to a non-sensitive Jira test organization and obtain organization-admin consent for the six graph scopes.
3. Register both persisted Cypher queries, configure both Forge variable values outside Git, and retain redacted successful query evidence.
4. Validate the project-page/issue-panel UI, release resolver, Rovo actions, MCP integration, and Jira receipt write against test data.
5. Create and independently test the judge-facing Forge installation/distribution path from a clean Jira test environment before adding a link to Devpost.

Until those steps occur, describe the integration as **implemented and locally verified**, not **deployed**, **live-verified**, **judge-installable**, or **Marketplace-published**.

## Dependency residual risk

The production-only audit (`npm audit --omit=dev --audit-level=high`) reports two moderate transitive advisories (`glob` / `minimatch`) and no high production advisory. The full development audit includes five high findings through the Forge Bridge/Atlaskit dependency graph. npm's proposed forced resolution crosses a breaking `@forge/bridge` version boundary, so it was deliberately not applied. Re-evaluate current Forge release notes and re-test in Forge before any override.

## Official references

- Teamwork Graph API / persisted queries: https://developer.atlassian.com/platform/teamwork-graph/call-the-teamwork-graph-api/
- Teamwork Graph scopes: https://developer.atlassian.com/platform/teamwork-graph/scopes/
- JiraVersion-to-JiraWorkItem: https://developer.atlassian.com/platform/teamwork-graph/api-reference/relationship-types/jira-version-links-jira-work-item/
- Teamwork Graph limitations: https://developer.atlassian.com/platform/teamwork-graph/limitations-and-considerations/
- Forge distribution: https://developer.atlassian.com/platform/forge/distribute-your-apps/
