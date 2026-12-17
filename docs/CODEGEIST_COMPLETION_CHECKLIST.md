# ShipGuard Sentinel — Codegeist completion checklist

**Status date:** 2026-12-09

This checklist separates locally verified source behavior from the owner-authenticated Forge steps required for a judge-installable Codegeist entry. It contains no credentials, real app ID, persisted-query key, tenant data, deployment record, or distribution link.

## Completed locally

- [x] Custom UI is bundled with `@forge/bridge`.
- [x] Local fixture preview is visibly labelled as demo-only.
- [x] Forge live issue mode calls `api.asUser().requestTeamworkGraph()` with a persisted-query contract.
- [x] Forge live release mode calls a **separate** persisted JiraVersion-to-JiraWorkItem membership query, then assesses only the returned issue keys with the live issue query.
- [x] Missing issue/release query key, malformed live issue key/release version, failed graph response, missing required result column, unexpected result shape, and mismatched issue result fail closed; no fixture fallback is used in Forge live mode.
- [x] An empty live release response becomes `EVIDENCE_UNAVAILABLE`, never `READY`.
- [x] Both persisted-query connections follow `pageInfo.hasNextPage` and `endCursor`, with required pagination metadata, a 100-page cap, and repeated/missing cursor rejection.
- [x] Release membership Cypher returns one Jira work item per row so connection pagination covers the full release.
- [x] Live evidence gaps for documentation freshness, downstream services, and PR/CI are treated as unknown and force review rather than a green result.
- [x] Release issue assessments use a bounded four-worker pool; any failed issue prevents a partial release verdict.
- [x] Release aggregation preserves `BLOCKED` and `CAUTION_REQUIRED` instead of converting non-green issue results into `READY`.
- [x] Live-query manifest scopes cover all selected/traversed types: Jira project, Jira version, Jira work item, status, priority, assignee user, and Jira remote link.
- [x] Jira receipt posting reports success only after Jira returns a successful response.
- [x] Automated tests cover fixture isolation, live adapters, scoring, MCP, Rovo action dispatch, cursor pagination, conservative release aggregation, and bounded request concurrency.
- [x] Standalone preview binds to loopback only and does not enable wildcard CORS.
- [ ] Rebuild the Custom UI with the complete dependency install under Node.js 22.23.4+ or 24.22.1+; this was not completed in the 2026-12-09 environment.
- [x] Local smoke checks: dashboard HTTP 200, valid demo resolver response, unknown-fixture rejection, MCP `tools/list` response.

## Remaining owner-authenticated completion path

> Do these commands only after the app owner completes Atlassian authentication locally. Never place an API token, Forge variable value, query key, organization data, or real app ID in Git or chat.

### 1. Authenticate and register a real Forge app

1. Use Node.js **22.23.4+** or **24.22.1+**, as required by `package.json`.
2. In the project directory, run `forge login` and complete the Forge CLI's secure owner authentication flow using a scoped API token. Do not put that token in a shell history, Git, or chat.
3. Run `forge register`. Let Forge write the real app ID to `manifest.yml`; do not invent or hand-edit it.
4. Run `forge lint` and resolve every manifest/runtime validation finding before deployment.

**Evidence to retain:** successful `forge lint` output and the real generated app ID only in the owner console/local manifest.

### 2. Deploy and test the baseline Jira experience

1. Deploy to a development environment: `forge deploy -e development`.
2. Install it on a Jira Cloud **test** site with non-sensitive test issues and versions.
3. Open both the project page and issue panel; verify Custom UI resolver invocation.
4. Test a failed live configuration first. It must display **NO VERIFIED GRAPH RESULT**, never demo fixture data.

**Evidence to retain:** deployment output, test-site install record, and a screenshot/video showing the UI provenance label.

### 3. Register both Teamwork Graph persisted queries

1. As an organization/site administrator, grant the six Teamwork Graph scopes in `manifest.yml`:

   ```text
   read:graph:issue:jira
   read:graph:version:jira
   read:graph:issue-status:jira
   read:graph:priority:jira
   read:graph:user:atlassian
   read:graph:issue-remote-link:jira
   ```

2. In Teamwork Graph Query Builder, validate the built-in `echo` query, then validate both files against non-sensitive test data:

   - `docs/teamwork-graph/shipguard-issue-context.cypher`
   - `docs/teamwork-graph/shipguard-release-issues.cypher`

3. Save/register each query against the registered Forge app and wait for propagation.
4. Store the two returned keys outside source control:

   ```bash
   forge variables set SHIPGUARD_TWG_ISSUE_QUERY_KEY
   forge variables set SHIPGUARD_TWG_RELEASE_QUERY_KEY
   ```

5. Redeploy and re-test the issue panel and project page.

**Required checks:**

- The issue result key equals the requested key and the source label reads **LIVE TEST-ORG GRAPH DATA**.
- The release result contains only issue keys linked to the selected Jira version.
- An intentionally unmatched/empty version becomes **`EVIDENCE_UNAVAILABLE`**, never `READY`.
- A successful-but-empty response is investigated for withheld scope, user permission, or absent data before any release conclusion is made.

**Evidence to retain:** redacted Query Builder captures, live UI captures, function logs, and source labels. Do not reveal query keys.

### 4. Validate Rovo, MCP, and the write action honestly

1. Invoke the Rovo agent/action with a test **issue** and a test **release version**; capture the returned source-labelled receipts.
2. Use the `rovo:mcp` integration in the intended Atlassian context and capture a real tools/action invocation.
3. Trigger **Post Verification Receipt** on a disposable test Jira issue. Confirm exactly one Jira comment exists before describing the action as working.

If any of these are not successfully run, retain the wording **implemented/configured**, not **live-verified**.

### 5. Create the judge installation path

In the Forge developer console, configure the allowed distribution/sharing flow for the registered app, then:

1. Use a separate clean Jira test environment (or independent test account) to follow the link.
2. Have an organization administrator grant the required Teamwork Graph scopes.
3. Complete the same issue audit and release assessment used in the video.
4. Record exact judge setup steps, including required organization-admin approval and how to create harmless test data.

**Only after this succeeds:** add the installation link and judge instructions to the Devpost submission.

### 6. Final video and submission material

1. Replace fixture-only portions of the demo with captured test-org functionality where available.
2. Keep the public video under the contest's stated duration and ensure the app functions as depicted.
3. Use `SUBMISSION_DEVPOST.md` as the starting point, updating it only with authenticated, proven deployment/install/link evidence.
4. Select only bonus tracks with corresponding real proof capture. Do not claim Marketplace publication without a listing or review ticket.

## Dependency residual-risk note

`npm audit --omit=dev --audit-level=high` currently reports two moderate transitive advisories (`glob` / `minimatch`) and no high production advisories. The full development audit includes five high transitive findings via Forge Bridge UI dependencies. npm's forced remediation proposes a breaking Forge Bridge downgrade; do not apply it merely to suppress an audit report. Re-test `npm run check`, `forge lint`, and a Forge deployment after any lockfile change.

## Official references

- Teamwork Graph API: https://developer.atlassian.com/platform/teamwork-graph/call-the-teamwork-graph-api/
- Teamwork Graph scopes: https://developer.atlassian.com/platform/teamwork-graph/scopes/
- JiraVersion-to-JiraWorkItem relationship: https://developer.atlassian.com/platform/teamwork-graph/api-reference/relationship-types/jira-version-links-jira-work-item/
- Forge app distribution: https://developer.atlassian.com/platform/forge/distribute-your-apps/
