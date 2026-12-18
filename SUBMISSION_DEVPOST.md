# Devpost Submission Copy — ShipGuard Sentinel

**Codegeist 2026: Build with context. Ship with confidence.**

## Tagline
Evidence-first release-readiness checks for Atlassian Forge, with deterministic risk receipts instead of unsupported AI assurances.

## Inspiration

A deployment can look safe in isolation: a Jira item is marked Done, a pull request is merged, and CI is green. The real risk is often hidden in connected context — unresolved dependent work, missing architecture records, or a release decision made without a visible evidence trail.

ShipGuard Sentinel explores a simple principle: **receipts over hallucinations**. Instead of presenting a model-generated “safe to ship” statement as fact, the app computes a deterministic score from the evidence available to it and explains every penalty or credit.

## What it does

ShipGuard Sentinel has a deterministic blast-radius engine that produces:

- a bounded 5–100 risk score,
- an explicit release status,
- receipt records explaining the calculation,
- unresolved-blocker handling that does not penalize already resolved dependencies, and
- an actionable remediation checklist.

The project has two deliberately separate execution modes:

1. **Standalone demo mode** — a local preview uses four clearly labelled fixture scenarios. They are reproducible examples for tests and UI review, not live Jira or customer data.
2. **Forge live mode** — two persisted Teamwork Graph queries are invoked as the current user: a JiraVersion-to-JiraWorkItem release-membership query and an issue-context query for each returned key. If configuration, permission, or real graph evidence is missing, ShipGuard fails visibly; it does not substitute fixture data.

An empty live release result is explicitly `EVIDENCE_UNAVAILABLE`, not `READY`, because a successful empty Teamwork Graph response can mean an unmatched version, withheld graph scope, or user-permission filtering.

The Forge manifest includes a Jira project page, Jira issue panel, Rovo agent/actions, and MCP module declarations. Inside the app, MCP JSON-RPC dispatch of `calculate_blast_radius` returns the live result; the repository also includes a JSON-RPC 2.0 MCP stdio implementation for local-development use (demo fixtures). The Rovo agent module is configured but has not been live-tested, because Rovo is not enabled on our test site.

## How we built it

- **Atlassian Forge:** Custom UI resources, resolvers, action modules, Jira project/issue surfaces, and a development-environment setup path.
- **Teamwork Graph:** Persisted-query adapters using Forge `api.asUser().requestTeamworkGraph()`. The release adapter traverses the documented `JiraVersion → JiraWorkItem` relationship; the issue adapter retrieves returned context.
- **Deterministic scoring:** A Node.js rule engine that clamps scores to 5–100 and produces receipt IDs plus explicit remediation guidance.
- **Rovo:** A `rovo:agent` declaration and reusable actions for issue assessment, release assessment, context-gap scanning, and receipt posting. Configured, not live-tested (Rovo not enabled on the test site).
- **MCP:** JSON-RPC 2.0 handling for `initialize`, `ping`, `tools/list`, and `tools/call`. In-app live dispatch is verified for `calculate_blast_radius`; other tools run in the local stdio/demo implementation.
- **Custom UI:** A bundled Forge bridge client. The standalone preview visibly labels fixture data; a Forge iframe uses resolver invocation.

## Challenges we ran into

The difficult part was separating a compelling demo from a trustworthy integration:

1. **No silent simulation in live mode.** A familiar demo key or version must never become a fabricated live result. Missing live configuration is an explicit error, unknown local demo issue keys are rejected, and unmatched releases do not borrow fixture issues from a different version.
2. **Release membership is evidence, too.** A release-wide score cannot be trustworthy until the membership list is sourced. The implementation uses a dedicated persisted query for the selected Jira version, then audits exactly the returned work items.
3. **Successful-empty is not safe-to-ship.** Teamwork Graph can return an empty result if an administrator withholds a scope or a user lacks access. The release path treats that state as `EVIDENCE_UNAVAILABLE`, not a green verdict.
4. **Evidence boundaries.** The score only treats returned fields as evidence. It does not claim CI, schema, service-tier, or on-call facts unless a configured query actually returns them. The current live query omits verified documentation freshness, downstream-service inventory, and PR/CI evidence; these gaps force review rather than a green verdict.
5. **Pagination and bounded work.** Persisted-query cursors are followed until completion (with a hard page limit), while issue assessments run through a bounded worker pool to avoid request bursts.

## Accomplishments that we're proud of

- Local native-Node test coverage for fixture isolation, live issue/release query mapping, empty-evidence handling, deterministic scoring, MCP protocol behavior, and Rovo action dispatch.
- Live-verified in the development test org (Forge v4.7.0, 2026-12-18): dashboard and KAN-1 issue panel show the same live Teamwork Graph result (release v2.4.0, KAN-1, 55/100, CAUTION_REQUIRED), and in-app MCP dispatch returns the same score.
- Live-mode tests prove missing Teamwork Graph configuration fails closed rather than falling back to demo fixtures.
- Public source includes an Apache-2.0 license, persisted-query source files, six granular Teamwork Graph scopes (plus Jira read/write), and a documented development/test-org setup path.

## What we learned

Connected context is useful only when its provenance is clear. A flashy dashboard is not enough for release safety: reviewers need to know whether a result is local demo data, a test-org graph response, or an actual production decision. ShipGuard makes that distinction visible.

## What's next

- Production-environment deployment and a judge installation link (both pending; currently development test org only).
- Live-test the Rovo agent on a Rovo-enabled site, and external MCP-client compatibility.
- Extend the evidence contract with verified pull-request, build, and documentation fields.
- Add deployment-gate integrations only after those evidence sources are tested.

## Links

- **Source:** https://github.com/Devv66/shipguard-sentinel
- **Demo video:** Recorded from the live test-org app (4:25, English voiceover); public YouTube upload pending.
- **Live Teamwork Graph setup guide:** `docs/teamwork-graph/README.md` in the public repository

## Do not claim until independently proven

- a judge-installable Forge distribution link until it has been created and tested in a clean Jira test environment,
- a production Forge deployment until it has been successfully deployed and installed,
- a Marketplace publication,
- external MCP-client compatibility,
- specific performance timing, or
- a live Rovo invocation (module configured; Rovo not enabled on the test site).
