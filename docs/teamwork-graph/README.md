# ShipGuard live Teamwork Graph setup

This directory defines the **real-integration contract** for ShipGuard. It is deliberately separate from local fixture data so a Forge deployment never presents a simulated release assessment as a live Teamwork Graph result.

## Supported source paths

| Path | Source | Result boundary |
| --- | --- | --- |
| Standalone preview | Four named local fixtures (`PROJ-1042`, `PROJ-1088`, `PROJ-2001`, `PROJ-3050`) | Visibly labelled **DEMO FIXTURE**; no tenant data is claimed. |
| Forge live issue audit | `SHIPGUARD_TWG_ISSUE_QUERY_KEY` persisted query | Returns only the requested `JiraWorkItem` and returned context columns. |
| Forge live release assessment | `SHIPGUARD_TWG_RELEASE_QUERY_KEY` persisted query, then the issue query once per returned key | Traverses `JiraVersion → JiraWorkItem`; no fixture release list is used. |

There is **no implicit fallback**. A missing query key, invalid input, API failure, GraphQL error, missing required column, or unexpected issue key produces an error. It does not turn into demo data.

## Required Teamwork Graph scopes

The issue-context query reads `JiraWorkItem`, `JiraWorkItemStatus`, `JiraWorkItemPriority`, `AtlassianUser`, and `JiraWorkItemRemoteLink`. The project-scoped release query also traverses `JiraSpace` → `JiraVersion` → `JiraWorkItem`. The manifest therefore requests these seven granular scopes:

```text
read:graph:issue:jira
read:graph:project:jira
read:graph:version:jira
read:graph:issue-status:jira
read:graph:priority:jira
read:graph:user:atlassian
read:graph:issue-remote-link:jira
```

A site/organization administrator must grant every requested graph scope during installation or configuration. Teamwork Graph can return a successful empty result when a required scope is withheld, when the current user lacks access, or when no data matches. ShipGuard therefore maps an empty live release response to **`EVIDENCE_UNAVAILABLE`**, never `READY`.

## Persisted query contracts

### 1. Issue context

Register [`shipguard-issue-context.cypher`](shipguard-issue-context.cypher) with parameter `issueKey`.

| Alias | Required type | Use |
| --- | --- | --- |
| `issue` | `JiraWorkItem` | audited work item; must match the requested key |
| `blockers` | list of `JiraWorkItem` | dependency receipts |
| `linkedWorkItems` | list of `JiraWorkItem` | returned work-item context |
| `contextLinks` | list of `JiraWorkItemRemoteLink` | returned linked-context evidence |

### 2. Release membership

Register [`shipguard-release-issues.cypher`](shipguard-release-issues.cypher) separately with parameter `projectAri` (the JiraSpace ARI). The query returns version/issue rows for that project; ShipGuard matches the exact requested version name against the returned JiraVersion object.

| Alias | Required type | Use |
| --- | --- | --- |
| `version` | `JiraVersion` | release version metadata; ShipGuard matches its exact `name` |
| `issue` | `JiraWorkItem` | one work item linked to that version; one row per membership |

The release query traverses the documented `JiraSpace` → `JiraVersion` → `JiraWorkItem` relationships. It filters the starting project by the supported `ari` property, then ShipGuard compares the returned version object's `name` in application code. The query returns one version/issue row at a time so cursor pagination covers release membership.

The current scoring engine is intentionally conservative: it does not infer CI outcomes, API schema status, service tier, or on-call availability unless a registered query returns explicit evidence for those fields. A remote link is context evidence, not automatically a Confluence document.

## One-time owner setup — test organization only

Do this only after the app owner authenticates locally. Keep API tokens, real app identity, both query keys, and tenant data out of Git and chat.

1. Use a current supported Node version, authenticate to Forge, register the app, and deploy development:

   ```bash
   forge register
   forge deploy -e development
   ```

   `forge register` writes the real app ID to `manifest.yml`. Do not invent or hand-edit it.

2. In the Teamwork Graph Query Builder, select the approved Jira **test** site. First validate the built-in `echo` query.

3. Validate and save/register both files against the registered app:

   - `shipguard-issue-context.cypher`
   - `shipguard-release-issues.cypher`

   Save the returned query keys securely. Wait for query propagation before running the app.

4. Set both keys as Forge variables, never in source control:

   ```bash
   forge variables set SHIPGUARD_TWG_ISSUE_QUERY_KEY
   forge variables set SHIPGUARD_TWG_RELEASE_QUERY_KEY
   ```

5. Redeploy and install the development app on the approved Jira test site. An organization administrator must grant the six listed scopes.

6. Validate in this order:

   1. a known non-sensitive issue through the issue-context query;
   2. a known non-sensitive Jira version through the release-membership query;
   3. the project-page release resolver / Rovo action, which should return only issue keys from that release;
   4. a deliberately unmatched version, which should show `EVIDENCE_UNAVAILABLE`, **not** `READY`.

## Evidence required before public claims

Before describing ShipGuard as a live Teamwork Graph integration, retain:

- the successful development-environment deployment and install record,
- a redacted Query Builder/Forge log capture for each persisted query,
- the returned issue key(s), release version, and on-screen source label,
- proof that an empty/unmatched release is not treated as ready,
- a short capture distinguishing fixture output from the live test-org response.

A judge-facing install/distribution link is a separate owner-authenticated gate. Validate that path from a clean Jira test environment before adding any real link to Devpost.

## Official references

- https://developer.atlassian.com/platform/teamwork-graph/call-the-teamwork-graph-api/
- https://developer.atlassian.com/platform/teamwork-graph/scopes/
- https://developer.atlassian.com/platform/teamwork-graph/api-reference/object-types/JiraVersion/
- https://developer.atlassian.com/platform/teamwork-graph/api-reference/relationship-types/jira-version-links-jira-work-item/
- https://developer.atlassian.com/platform/teamwork-graph/limitations-and-considerations/


## Pagination and evidence completeness

Persisted `customQuery` connections are fetched with cursor pagination (`first: 25`, `after`, and `pageInfo.hasNextPage/endCursor`). Release membership Cypher returns one `JiraWorkItem` row per result (`RETURN DISTINCT issue AS issues`) rather than collecting the entire release into one nested list; this allows the connection cursor to cover every matching issue. The adapter fails closed if a cursor is missing/repeated or the 100-page safety limit is exceeded.

The current issue-context query does not return downstream-service inventory, pull-request/CI state, or verified documentation freshness. Live results therefore cannot produce `SAFE_TO_SHIP` solely from absent graph columns. Those dimensions remain explicit evidence gaps and require review until the persisted query is extended and those facts are actually available.
