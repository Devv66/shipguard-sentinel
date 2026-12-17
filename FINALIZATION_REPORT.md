# ShipGuard Sentinel — local finalization report

**Prepared:** 2026-12-09  
**Input archive:** `ShipGuard_Sentinel_Codegeist_ReleaseCandidate_2026-11-16.zip`  
**Input SHA-256:** `dcee59238efaa4bd528a4f4109881e8befda2d214e5679781cd4d422f9bdf136`

## Release status

This is a corrected local source release candidate. It is not an authenticated Forge deployment, an installed Atlassian app, a verified Rovo invocation, a live external MCP-client session, or a Marketplace publication. No Forge credentials, app ID, Teamwork Graph query keys, tenant data, deployment records, or judge installation links were fabricated.

## Corrections made in this pass

1. **Teamwork Graph pagination:** both persisted-query GraphQL connections request `pageInfo { hasNextPage endCursor }`, follow `after` cursors, reject missing pagination metadata and missing/repeated cursors, and stop after 100 pages rather than returning partial evidence.
2. **Release membership pagination:** `shipguard-release-issues.cypher` now returns `DISTINCT issue AS issues` as one row per Jira work item. The prior `collect(DISTINCT issue)` shape placed the entire release inside one nested list and did not let the outer connection cursor paginate membership rows.
3. **Unknown documentation freshness:** linked context records with `UNKNOWN` freshness are no longer treated as verified-fresh documentation or given a negative risk adjustment.
4. **Live evidence coverage:** the current issue-context query does not prove documentation freshness, downstream-service inventory, or pull-request/CI status. These omissions are represented as explicit evidence gaps and add a review penalty; they cannot yield `SAFE_TO_SHIP`.
5. **Release aggregation:** blocked issues keep the release `BLOCKED`; any caution/incomplete issue keeps the release `CAUTION_REQUIRED` and `requiresReview: true`. Only assessments with no blocking, caution, or incomplete states can aggregate to `READY`.
6. **Local preview network boundary:** the standalone fixture/MCP server now binds only to `127.0.0.1` and no longer emits wildcard CORS headers.
7. **Bounded orchestration:** issue assessments run with a maximum concurrency of four. If any issue assessment fails, the release assessment fails as a whole instead of presenting a partial summary.

## Test and build evidence

| Check | Result |
| --- | --- |
| JavaScript syntax checks for changed modules and tests | Passed |
| Node test suite | **38 passed, 0 failed** |
| Added pagination tests | Passed: multiple cursor pages, issue-context aggregation, missing-pagination-metadata and repeated-cursor rejection |
| Live release safety test | Passed: incomplete live coverage aggregates to `CAUTION_REQUIRED`, not `READY` |
| Full `npm ci` | **Not completed**; install attempt timed out after 120 seconds |
| Runtime version | Environment provided Node `v22.16.0`, below the package requirement `22.23.4+` or `24.22.1+` |
| Frontend production bundle | Not re-built in this environment; dependency installation did not complete |
| `forge lint`, Forge deploy/install, live Teamwork Graph, Rovo, MCP external client | Not run; owner authentication and test tenant are not available here |
| Dependency audit | Not re-run in this environment; the prior lockfile audit recorded two moderate production transitive advisories and five high development-tree advisories through Forge Bridge/Atlaskit. No forced downgrade was applied |

**Test harness qualification:** the 36-test run used temporary local shims for the two Forge modules (`@forge/api` and `@forge/resolver`) because the dependency install timed out and left those package directories incomplete. The shims were used only to allow the local unit suite to import Forge entry modules; they are not part of the release archive. The run validates the application logic and mocked API behavior, not the actual Forge SDK runtime. Re-run `npm ci` and `npm run check` under the package's declared Node version before deployment.

## Remaining owner-authenticated gates

1. Use Node.js 22.23.4+ or 24.22.1+ and complete `npm ci`.
2. Run `npm run check` and `forge lint` with the actual installed Forge packages.
3. Authenticate the app owner, register the real Forge app identity, configure the two persisted-query keys, and validate both queries in Teamwork Graph Query Builder.
4. Deploy to a development environment and install on a non-sensitive Jira test site.
5. Verify actual issue and release responses, scope/permission behavior, Rovo invocation, MCP client connection, and Jira receipt posting.
6. Only after successful test-org verification, update Devpost and record a new truthful demo. Do not claim Forge deployment, Atlassian installation, live Rovo, or Marketplace publication before proof exists.

Detailed steps remain in [`docs/CODEGEIST_COMPLETION_CHECKLIST.md`](docs/CODEGEIST_COMPLETION_CHECKLIST.md) and [`docs/teamwork-graph/README.md`](docs/teamwork-graph/README.md).

## Integrity and provenance

The input ZIP was hashed before extraction. This corrected archive is built from the extracted source plus the documented changes above. It does not contain the original Git metadata, and no original commit history has been reconstructed or fabricated. The final archive SHA-256 is provided separately with the release artifact.
