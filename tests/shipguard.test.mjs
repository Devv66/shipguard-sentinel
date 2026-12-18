/**
 * ShipGuard test suite.
 * Covers Teamwork Graph adapters, release assessment, deterministic scoring,
 * MCP JSON-RPC handling, and Rovo action dispatch.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';

import { calculateBlastRadius } from '../src/blast_radius.js';
import { queryTeamworkGraph, queryReleaseGraph, normalizeIssueKey } from '../src/twg_graph.js';
import { assessReleaseReadiness } from '../src/release_assessment.js';
import { handleMcpRequest, MCP_TOOLS } from '../src/mcp_server.js';
import { actionHandler, buildReceiptId } from '../src/index.js';
import { buildJiraProjectAri, resolveJiraProjectAri } from '../src/live_teamwork_graph.js';
const TEST_CLOUD_ID = '1db57c20-c0e7-49b3-a90f-9f561f262470';
const TEST_PROJECT_ARI = `ari:cloud:jira:${TEST_CLOUD_ID}:project/10001`;
function liveReleaseRow(versionName, issue) {
  return { node: { columns: [
    { key: 'version', value: { __typename: 'CypherQueryResultNode', data: {
      __typename: 'JiraVersion', id: 'version-10000', name: versionName, versionId: '10000'
    } } },
    { key: 'issue', value: { __typename: 'CypherQueryResultNode', data: issue } }
  ] } };
}

// ============================================================================
// 1. INPUT SANITIZATION & TWG GRAPH TRAVERSAL TESTS
// ============================================================================

test('TWG: Jira project ARI is built from validated site and project identifiers', () => {
  assert.equal(
    buildJiraProjectAri('10001', TEST_CLOUD_ID),
    TEST_PROJECT_ARI
  );
  assert.throws(() => buildJiraProjectAri('KAN', TEST_CLOUD_ID), /numeric Jira project ID/);
  assert.throws(() => buildJiraProjectAri('10001', 'invalid-cloud-id'), /valid Forge Jira cloudId/);
});

test('TWG: Rovo release project lookup confirms the requested Jira project key', async () => {
  const apiClient = {
    asUser() {
      return {
        async requestJira(path) {
          assert.equal(path.value_, '/rest/api/3/project/KAN');
          return { ok: true, status: 200, async json() { return { id: '10001', key: 'KAN' }; } };
        }
      };
    }
  };
  assert.equal(
    await resolveJiraProjectAri('kan', { apiClient, cloudId: TEST_CLOUD_ID }),
    TEST_PROJECT_ARI
  );
  await assert.rejects(
    resolveJiraProjectAri('KAN', {
      apiClient: { asUser: () => ({ requestJira: async () => ({ ok: true, json: async () => ({ id: '10001', key: 'OTHER' }) }) }) },
      cloudId: TEST_CLOUD_ID
    }),
    /did not confirm project key/
  );
});
test('Forge manifest: requests every granular Teamwork Graph scope used by the live query', async () => {
  const manifest = await readFile(new URL('../manifest.yml', import.meta.url), 'utf8');
  for (const scope of [
    'read:graph:issue:jira',
    'read:graph:project:jira',
    'read:graph:version:jira',
    'read:graph:issue-status:jira',
    'read:graph:priority:jira',
    'read:graph:issue-remote-link:jira'
  ]) {
    assert.match(manifest, new RegExp(`^\\s*-\\s+${scope}$`, 'm'));
  }
});

test('TWG: normalizeIssueKey handles valid, lowercase, and invalid inputs gracefully', () => {
  assert.equal(normalizeIssueKey('PROJ-1042'), 'PROJ-1042');
  assert.equal(normalizeIssueKey('proj-1042'), 'PROJ-1042');
  assert.equal(normalizeIssueKey('  proj-1088  '), 'PROJ-1088');
  assert.equal(normalizeIssueKey(null), 'PROJ-1042');
  assert.equal(normalizeIssueKey(undefined), 'PROJ-1042');
  assert.equal(normalizeIssueKey('invalid-key-format'), 'PROJ-1042');
});

test('TWG: queryTeamworkGraph retrieves comprehensive multi-hop node for PROJ-1042', async () => {
  const data = await queryTeamworkGraph('PROJ-1042');
  
  assert.equal(data.issue.key, 'PROJ-1042');
  assert.equal(data.issue.fixVersion, 'v2.4.0');
  assert.ok(data.documentation.length > 0, 'Must have linked ADR documentation');
  assert.equal(data.documentation[0].freshnessStatus, 'FRESH');
  assert.ok(data.downstreamServices.length >= 2, 'Must identify multiple downstream services');
  assert.ok(data.downstreamServices.some(s => s.service === 'checkout-api' && s.tier === 'Tier-1 Critical'));
  assert.ok(data.downstreamServices.some(s => s.onCallStatus === 'OUT_OF_OFFICE'));
  assert.ok(data.pullRequests.length > 0, 'Must contain linked PR');
  assert.equal(data.pullRequests[0].databaseMigrations, true);
  assert.ok(data.blockers.length > 0, 'Must contain blocker FIN-319');
});

test('TWG: demo mode refuses unknown keys instead of fabricating release evidence', async () => {
  await assert.rejects(
    queryTeamworkGraph('CUSTOM-7777'),
    /No demo fixture exists for CUSTOM-7777/
  );
});

test('TWG: live mode fails closed when its persisted query key is absent', async () => {
  await assert.rejects(
    queryTeamworkGraph('PROJ-1042', { mode: 'live', queryKey: '' }),
    { name: 'LiveGraphConfigurationError' }
  );
});

test('TWG: live mode rejects malformed issue keys instead of substituting a fixture key', async () => {
  await assert.rejects(
    queryTeamworkGraph('not-an-issue-key', { mode: 'live', queryKey: 'registered-query-key' }),
    /Invalid Jira issue key/
  );
});

test('Blast Radius: live mode rejects malformed issue keys before graph execution', async () => {
  await assert.rejects(
    calculateBlastRadius('not-an-issue-key', { mode: 'live', queryKey: 'registered-query-key' }),
    /Invalid Jira issue key/
  );
});

test('TWG: live mode surfaces a failed Teamwork Graph HTTP response', async () => {
  const apiClient = {
asUser() {
      return {
        async requestJira(path) {
          assert.equal(path.value_, '/rest/api/3/issue/LIVE-403?fields=id');
          return { ok:true,status:200,async json(){return {id:'10013'};} };
        },
        async requestTeamworkGraph() {
          return {
            ok: false,
            status: 403,
            async json() {
              return { errors: [{ message: 'missing graph scope' }] };
            }
          };
        }
      };
    }
  };

  await assert.rejects(
    queryTeamworkGraph('LIVE-403', { mode: 'live', apiClient, cloudId: '1db57c20-c0e7-49b3-a90f-9f561f262470', queryKey: 'registered-query-key' }),
    /HTTP 403: missing graph scope/
  );
});

test('TWG: live mode maps a persisted-query response without demo fallback', async () => {
  const apiClient = {
asUser() {
      return {
        async requestJira(path) {
          assert.equal(path.value_, '/rest/api/3/issue/LIVE-7?fields=id');
          return { ok:true,status:200,async json(){return {id:'10007'};} };
        },
        async requestTeamworkGraph(query, variables) {
          assert.ok(query.includes('customQuery'));
          assert.equal(variables.queryKey, 'registered-query-key');
          assert.deepEqual(variables.queryParams, { issueKey: 'LIVE-7', issueAri: 'ari:cloud:jira:1db57c20-c0e7-49b3-a90f-9f561f262470:issue/10007' });
          return {
            async json() {
              return {
                data: {
                  customQuery: {
                    edges: [{
                      node: {
                        columns: [
                          {
                            key: 'issue',
                            value: {
                              __typename: 'CypherQueryResultNode',
                              id: 'node-1',
                              data: {
                                __typename: 'JiraWorkItem',
                                id: 'issue-7', key: 'LIVE-7', summary: 'Live graph evidence',
                                status: { name: 'In Progress' }, priority: { name: 'High' },
                                assignee: { displayName: 'Test Owner' }
                              }
                            }
                          },
                          {
                            key: 'blockers',
                            value: {
                              __typename: 'CypherQueryResultListNode',
                              nodes: [{
                                id: 'blocker-node',
                                data: {
                                  __typename: 'JiraWorkItem',
                                  id: 'blocker-1', key: 'LIVE-8', summary: 'Live dependency',
                                  status: { name: 'Open' }, priority: { name: 'Medium' },
                                  assignee: { displayName: 'Dependency Owner' }
                                }
                              }]
                            }
                          }
                        ]
                      }
                    }]
                  ,
                    pageInfo: { hasNextPage: false, endCursor: null }
                  }
                }
              };
            }
          };
        }
      };
    }
  };

  const data = await queryTeamworkGraph('LIVE-7', {
    mode: 'live', apiClient, cloudId: '1db57c20-c0e7-49b3-a90f-9f561f262470', queryKey: 'registered-query-key'
  });
  assert.equal(data.dataSource, 'teamwork-graph-live');
  assert.equal(data.issue.key, 'LIVE-7');
  assert.equal(data.blockers[0].key, 'LIVE-8');
  assert.deepEqual(data.documentation, []);
});

test('TWG: queryReleaseGraph aggregates explicitly matched demo-version issues', async () => {
  const release = await queryReleaseGraph('v2.4.0');

  assert.equal(release.releaseVersion, 'v2.4.0');
  assert.ok(release.totalIssues >= 2, 'Should aggregate multiple tracked issues');
  assert.ok(release.issues.some(i => i.key === 'PROJ-1042'));
  assert.ok(release.issues.some(i => i.key === 'PROJ-1088'));
  assert.ok(release.timestamp);
  assert.equal(release.dataSource, 'demo-fixture');
});

test('TWG: unknown demo release does not substitute unrelated fixture issues', async () => {
  const release = await queryReleaseGraph('not-a-demo-release');
  assert.equal(release.totalIssues, 0);
  assert.equal(release.evidence.resultState, 'empty-result');
  assert.match(release.evidence.notice, /did not substitute another fixture release/);
});

test('TWG: live release mode fails closed when its persisted query key is absent', async () => {
  await assert.rejects(
    queryReleaseGraph('Release 2026.4', { mode: 'live', releaseQueryKey: '' }),
    { name: 'LiveGraphConfigurationError' }
  );
});

test('TWG: live release mode rejects an invalid blank version without a fixture fallback', async () => {
  await assert.rejects(
    queryReleaseGraph('  ', { mode: 'live', releaseQueryKey: 'release-query-key' }),
    /Invalid Jira release version/
  );
});

test('TWG: live release mode maps project-scoped JiraVersion membership without demo fallback', async () => {
  const apiClient = {
    asUser() {
      return {
        async requestTeamworkGraph(query, variables) {
          assert.ok(query.includes('shipguard_releaseIssues'));
          assert.equal(variables.queryKey, 'release-query-key');
          assert.deepEqual(variables.queryParams, { projectAri: TEST_PROJECT_ARI });
          const item = (key, summary) => ({
            __typename: 'JiraWorkItem', id: key, key, summary,
            status: { name: 'In Progress' }, priority: { name: 'High' }
          });
          return { async json() { return { data: { customQuery: {
            edges: [
              liveReleaseRow('Release 2026.4', item('REL-1', 'First live release item')),
              liveReleaseRow('Release 2026.4', item('REL-1', 'Duplicate release row')),
              liveReleaseRow('Other version', item('REL-OTHER', 'Different release'))
            ],
            pageInfo: { hasNextPage: false, endCursor: null }
          } } }; } };
        }
      };
    }
  };
  const release = await queryReleaseGraph('Release 2026.4', {
    mode: 'live', apiClient, releaseQueryKey: 'release-query-key', projectAri: TEST_PROJECT_ARI
  });
  assert.equal(release.dataSource, 'teamwork-graph-live');
  assert.equal(release.totalIssues, 1, 'duplicate Jira work items must be deduplicated');
  assert.deepEqual(release.issues.map((issue) => issue.key), ['REL-1']);
  assert.equal(release.evidence.matchingVersionRows, 2);
  assert.equal(release.evidence.resultState, 'evidence-returned');
});

test('TWG: live release membership follows every cursor page and preserves all issue rows', async () => {
  const calls = [];
  const item = (key) => ({
    __typename: 'JiraWorkItem', id: `id-${key}`, key, summary: `Summary ${key}`,
    status: { name: 'To Do' }, priority: { name: 'Medium' }
  });
  const apiClient = {
    asUser() {
      return {
        async requestTeamworkGraph(query, variables) {
          calls.push({ query, variables });
          const page = variables.after ? 2 : 1;
          return { async json() { return { data: { customQuery: {
            edges: [liveReleaseRow('Release 2026.4', item(page === 1 ? 'REL-1' : 'REL-26'))],
            pageInfo: page === 1
              ? { hasNextPage: true, endCursor: 'cursor-page-2' }
              : { hasNextPage: false, endCursor: 'cursor-page-2' }
          } } }; } };
        }
      };
    }
  };
  const release = await queryReleaseGraph('Release 2026.4', {
    mode: 'live', apiClient, releaseQueryKey: 'release-query-key', projectAri: TEST_PROJECT_ARI
  });
  assert.equal(calls.length, 2);
  assert.equal(calls[0].variables.after, undefined);
  assert.equal(calls[1].variables.after, 'cursor-page-2');
  assert.deepEqual(release.issues.map((issue) => issue.key), ['REL-1', 'REL-26']);
});

test('Release assessment: empty evidence is not reported as READY', async () => {
  const apiClient = {
    asUser() {
      return {
        async requestTeamworkGraph() {
          return { async json() { return { data: { customQuery: {
            edges: [],
            pageInfo: { hasNextPage: false, endCursor: null }
          } } }; } };
        }
      };
    }
  };
  const release = await assessReleaseReadiness('Release with no visible issues', {
    mode: 'live', apiClient, releaseQueryKey: 'release-query-key', projectAri: TEST_PROJECT_ARI
  });
  assert.equal(release.status, 'EVIDENCE_UNAVAILABLE');
  assert.equal(release.requiresReview, true);
  assert.equal(release.assessments.length, 0);
  assert.equal(release.avgScore, null);
});

test('Release assessment: live release membership drives live issue audits', async () => {
  const releaseItem = {
    __typename: 'JiraWorkItem', id: 'rel-1', key: 'REL-1', summary: 'Live release item',
    status: { name: 'In Progress' }, priority: { name: 'High' }
  };
  const apiClient = {
    asUser() {
      return {
        async requestJira(path) {
          assert.equal(path.value_, '/rest/api/3/issue/REL-1?fields=id');
          return { ok: true, status: 200, async json() { return { id: '20001' }; } };
        },
        async requestTeamworkGraph(query, variables) {
          if (variables.queryKey === 'release-query-key') {
            assert.ok(query.includes('shipguard_releaseIssues'));
            assert.deepEqual(variables.queryParams, { projectAri: TEST_PROJECT_ARI });
            return { async json() { return { data: { customQuery: {
              edges: [liveReleaseRow('Release 2026.4', releaseItem)],
              pageInfo: { hasNextPage: false, endCursor: null }
            } } }; } };
          }
          assert.equal(variables.queryKey, 'issue-query-key');
          assert.ok(query.includes('shipguard_issueContext'));
          assert.equal(variables.queryParams.issueKey, 'REL-1'); assert.match(variables.queryParams.issueAri, /^ari:cloud:jira:[0-9a-f-]{36}:issue\/20001$/);
          return { async json() { return { data: { customQuery: {
            edges: [{ node: { columns: [{
              key: 'issue', value: { __typename: 'CypherQueryResultNode', data: releaseItem }
            }] } }],
            pageInfo: { hasNextPage: false, endCursor: null }
          } } }; } };
        }
      };
    }
  };
  const release = await assessReleaseReadiness('Release 2026.4', {
    mode: 'live', apiClient, cloudId: TEST_CLOUD_ID, projectAri: TEST_PROJECT_ARI,
    releaseQueryKey: 'release-query-key', issueQueryKey: 'issue-query-key'
  });
  assert.equal(release.dataSource, 'teamwork-graph-live');
  assert.equal(release.totalTracked, 1);
  assert.equal(release.assessments[0].dataSource, 'teamwork-graph-live');
  assert.equal(release.status, 'CAUTION_REQUIRED', 'uncovered live evidence must never aggregate to READY');
  assert.equal(release.requiresReview, true);
  assert.equal(release.cautionCount, 1);
});

test('Release assessment: issue graph requests are concurrency-bounded to four', async () => {
  let activeIssueCalls = 0;
  let maxActiveIssueCalls = 0;
  const releaseIssues = Array.from({ length: 9 }, (_, index) => ({
    __typename: 'JiraWorkItem', id: `release-${index}`, key: `REL-${index + 1}`,
    summary: `Release issue ${index + 1}`, status: { name: 'To Do' },
    priority: { name: 'Medium' }, assignee: { displayName: 'Owner' }
  }));
  const apiClient = {
    asUser() {
      return {
        async requestJira(path) {
          assert.ok(path.value_.startsWith('/rest/api/3/issue/REL-') && path.value_.endsWith('?fields=id'));
          const issueKey = path.value_.split('/').pop().split('?')[0];
          return { ok: true, status: 200, async json() { return { id: String(20000 + Number(issueKey.slice(4))) }; } };
        },
        async requestTeamworkGraph(query, variables) {
          if (variables.queryKey === 'release-query-key') {
            return { async json() { return { data: { customQuery: {
              edges: releaseIssues.map((issue) => liveReleaseRow('Release 2026.4', issue)),
              pageInfo: { hasNextPage: false, endCursor: null }
            } } }; } };
          }
          activeIssueCalls += 1;
          maxActiveIssueCalls = Math.max(maxActiveIssueCalls, activeIssueCalls);
          await new Promise((resolve) => setTimeout(resolve, 8));
          activeIssueCalls -= 1;
          const issue = releaseIssues.find((item) => item.key === variables.queryParams.issueKey);
          return { async json() { return { data: { customQuery: {
            edges: [{ node: { columns: [
              { key: 'issue', value: { __typename: 'CypherQueryResultNode', data: issue } },
              { key: 'blockers', value: { __typename: 'CypherQueryResultListNode', nodes: [] } }
            ] } }],
            pageInfo: { hasNextPage: false, endCursor: null }
          } } }; } };
        }
      };
    }
  };
  const release = await assessReleaseReadiness('Release 2026.4', {
    mode: 'live', apiClient, cloudId: TEST_CLOUD_ID, projectAri: TEST_PROJECT_ARI,
    releaseQueryKey: 'release-query-key', issueQueryKey: 'issue-query-key'
  });
  assert.equal(release.totalTracked, 9);
  assert.ok(maxActiveIssueCalls <= 4, `expected at most 4 concurrent calls, observed ${maxActiveIssueCalls}`);
  assert.equal(release.status, 'CAUTION_REQUIRED');
});

test('TWG: live query rejects a response without pagination metadata', async () => {
  const apiClient = {
asUser() {
      return {
        async requestJira(path) {
    assert.equal(path.value_, '/rest/api/3/serverInfo');
    return {
      ok: true,
      status: 200,
      async json() { return { baseUrl: 'https://example.atlassian.net' }; }
    };
  },
        async requestTeamworkGraph() {
          return { async json() { return { data: { customQuery: { edges: [] } } }; } };
        }
      };
    }
  };
  await assert.rejects(
    queryReleaseGraph('Release 2026.4', { mode: 'live', apiClient, releaseQueryKey: 'release-query-key', projectAri: TEST_PROJECT_ARI }),
    /missing pagination metadata/
  );
});

test('TWG: live issue context paginates and rejects repeated cursors', async () => {
  const calls = [];
  const issueData = (key) => ({
    __typename: 'JiraWorkItem', id: `id-${key}`, key, summary: key,
    status: { name: 'In Progress' }, priority: { name: 'High' }, assignee: { displayName: 'Owner' }
  });
  const apiClient = {
asUser() {
      return {
        async requestJira(path) {
          assert.equal(path.value_, '/rest/api/3/issue/LIVE-7?fields=id');
          return { ok:true,status:200,async json(){return {id:'10007'};} };
        },
        async requestTeamworkGraph(query, variables) {
          calls.push(variables.after);
          const secondPage = Boolean(variables.after);
          return {
            async json() {
              return {
                data: {
                  customQuery: {
                    edges: [{ node: { columns: [
                      { key: 'issue', value: { __typename: 'CypherQueryResultNode', data: issueData('LIVE-7') } },
                      { key: 'blockers', value: { __typename: 'CypherQueryResultListNode', nodes: secondPage ? [{ data: issueData('LIVE-8') }] : [] } }
                    ] } }],
                    pageInfo: secondPage
                      ? { hasNextPage: false, endCursor: 'cursor-2' }
                      : { hasNextPage: true, endCursor: 'cursor-2' }
                  }
                }
              };
            }
          };
        }
      };
    }
  };

  const context = await queryTeamworkGraph('LIVE-7', {
    mode: 'live', apiClient, cloudId: '1db57c20-c0e7-49b3-a90f-9f561f262470', queryKey: 'issue-query-key'
  });
  assert.deepEqual(calls, [undefined, 'cursor-2']);
  assert.equal(context.issue.key, 'LIVE-7');
  assert.equal(context.blockers[0].key, 'LIVE-8');
  assert.equal(context.coverage.downstreamServices, false);

  const loopingClient = {
asUser() {
      return {
        async requestJira(path) {
          assert.equal(path.value_, '/rest/api/3/issue/LIVE-7?fields=id');
          return {ok:true,status:200,async json(){return {id:'10007'};}};
        },
        async requestTeamworkGraph() {
          return {
            async json() {
              return { data: { customQuery: { edges: [], pageInfo: { hasNextPage: true, endCursor: 'same-cursor' } } } };
            }
          };
        }
      };
    }
  };
  await assert.rejects(
    queryTeamworkGraph('LIVE-7', { mode: 'live', apiClient: loopingClient, cloudId: '1db57c20-c0e7-49b3-a90f-9f561f262470', queryKey: 'issue-query-key' }),
    /repeated cursor/
  );
});

// ============================================================================
// 2. DETERMINISTIC BLAST-RADIUS ENGINE TESTS
// ============================================================================

test('Blast Radius: Correctly flags high-risk blockers for PROJ-1042', async () => {
  const result = await calculateBlastRadius('PROJ-1042');

  assert.equal(result.issueKey, 'PROJ-1042');
  assert.ok(result.score >= 65, `Expected score >= 65 for blocked release, got ${result.score}`);
  assert.equal(result.status, 'RELEASE_BLOCKED');
  assert.equal(result.badgeColor, '#FF5630');
  assert.equal(result.blastRadiusCategory, 'High Blast Radius (>65%)');

  // Verify Receipts
  assert.ok(result.receipts.length >= 5, 'Should generate comprehensive receipts');
  const freshDoc = result.receipts.find(r => r.category === 'Documentation');
  assert.ok(freshDoc, 'Must include ADR receipt');
  assert.equal(freshDoc.type, 'VERIFIED_OK');

  const schemaGap = result.receipts.find(r => r.category === 'API Contract');
  assert.ok(schemaGap, 'Must detect missing schema for checkout-api');
  assert.equal(schemaGap.type, 'GAP_CRITICAL');

  const oooRisk = result.receipts.find(r => r.category === 'On-Call Operations');
  assert.ok(oooRisk, 'Must detect out-of-office downstream owner');

  const migrationRisk = result.receipts.find(r => r.category === 'Database Migration');
  assert.ok(migrationRisk, 'Must detect DDL database migration');

  // Verify Blockers and Do-Next
  assert.ok(result.blockers.length >= 2, 'Must contain critical blockers');
  assert.ok(result.doNext.some(d => d.includes('checkout-api')));
  assert.ok(result.doNext.some(d => d.includes('Finance Tech') || d.includes('secondary')));
});

test('Blast Radius: Correctly flags safe low-risk issue PROJ-1088 as SAFE_TO_SHIP', async () => {
  const result = await calculateBlastRadius('PROJ-1088');

  assert.equal(result.issueKey, 'PROJ-1088');
  assert.ok(result.score <= 30, `Expected score <= 30 for safe release, got ${result.score}`);
  assert.equal(result.status, 'SAFE_TO_SHIP');
  assert.equal(result.badgeColor, '#36B37E');
  assert.equal(result.blastRadiusCategory, 'Low Blast Radius (<40%)');
  assert.equal(result.blockers.length, 0, 'Safe issue should have zero unresolved blockers');
  assert.ok(result.doNext.some(d => d.includes('Ready to trigger') || d.includes('All pre-flight')));
});

test('Blast Radius: State-aware blocker triage (Resolved blocker PROJ-1080 does not penalize)', async () => {
  const result = await calculateBlastRadius('PROJ-1088');
  
  // PROJ-1088 has a blocker PROJ-1080 with status 'Done'
  const resolvedReceipt = result.receipts.find(r => r.receiptId === 'REC-BLK-RESOLVED-PROJ-1080');
  assert.ok(resolvedReceipt, 'Must emit VERIFIED_OK receipt for closed blocker PROJ-1080');
  assert.equal(resolvedReceipt.type, 'VERIFIED_OK');
  assert.equal(result.blockers.length, 0, 'Resolved blocker must not be in active blockers array');
});

test('Blast Radius: Handles extreme risk PROJ-2001 (Zero Docs, Broken CI, Blocker)', async () => {
  const result = await calculateBlastRadius('PROJ-2001');

  assert.equal(result.issueKey, 'PROJ-2001');
  assert.ok(result.score >= 80, `Expected severe risk score >= 80, got ${result.score}`);
  assert.equal(result.status, 'RELEASE_BLOCKED');

  // Must identify zero docs gap (+25)
  const docGap = result.receipts.find(r => r.category === 'Documentation' && r.type === 'GAP_CRITICAL');
  assert.ok(docGap, 'Must penalize missing documentation');

  // Must identify failing CI blocker (+30)
  const ciBlocker = result.blockers.find(b => b.severity === 'CI_BLOCKER');
  assert.ok(ciBlocker, 'Must flag failing CI pipeline as blocker');
});

test('Blast Radius: Handles outdated runbook in PROJ-3050 (Freshness penalty)', async () => {
  const result = await calculateBlastRadius('PROJ-3050');

  assert.equal(result.issueKey, 'PROJ-3050');
  const staleDoc = result.receipts.find(r => r.type === 'RISK_DOC');
  assert.ok(staleDoc, 'Must identify stale runbook (>45 days old)');
  assert.ok(result.doNext.some(d => d.includes('re-certify') || d.includes('runbook')));
});

test('Blast Radius: Score boundary invariant (Always strictly between 5 and 100)', async () => {
  const safe = await calculateBlastRadius('PROJ-1088');
  assert.ok(safe.score >= 5 && safe.score <= 100);

  const blocked = await calculateBlastRadius('PROJ-2001');
  assert.ok(blocked.score >= 5 && blocked.score <= 100);
});

// ============================================================================
// 3. MODEL CONTEXT PROTOCOL (MCP) SERVER PROTOCOL TESTS
// ============================================================================

test('MCP: Rejects non-object and invalid jsonrpc version with -32600', async () => {
  const nullRes = await handleMcpRequest(null);
  assert.equal(nullRes.error.code, -32600);

  const badRpcRes = await handleMcpRequest({ jsonrpc: '1.0', method: 'ping' });
  assert.equal(badRpcRes.error.code, -32600);
});

test('MCP: Handles ping and initialize protocol methods', async () => {
  const pingRes = await handleMcpRequest({ jsonrpc: '2.0', id: 'p1', method: 'ping' });
  assert.equal(pingRes.id, 'p1');
  assert.deepEqual(pingRes.result, {});

  const initRes = await handleMcpRequest({ jsonrpc: '2.0', id: 'init-1', method: 'initialize' });
  assert.equal(initRes.id, 'init-1');
  assert.equal(initRes.result.protocolVersion, '2024-11-05');
  assert.equal(initRes.result.serverInfo.name, 'shipguard-mcp-server');
  assert.ok(initRes.result.capabilities.tools);
});

test('MCP: Returns full tools list in tools/list', async () => {
  const listRes = await handleMcpRequest({ jsonrpc: '2.0', id: 'list-1', method: 'tools/list' });
  assert.equal(listRes.id, 'list-1');
  assert.equal(listRes.result.tools.length, MCP_TOOLS.length);

  const names = listRes.result.tools.map(t => t.name);
  assert.ok(names.includes('calculate_blast_radius'));
  assert.ok(names.includes('assess_release_readiness'));
  assert.ok(names.includes('query_teamwork_graph'));
  assert.ok(names.includes('scan_context_gaps'));
});

test('MCP stdio runner: speaks line-delimited JSON-RPC without a network listener', async () => {
  const runner = new URL('../src/mcp_stdio.js', import.meta.url);
  const child = spawn(process.execPath, [fileURLToPath(runner)], {
    stdio: ['pipe', 'pipe', 'pipe']
  });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (chunk) => { stdout += chunk; });
  child.stderr.on('data', (chunk) => { stderr += chunk; });

  child.stdin.end(`${JSON.stringify({ jsonrpc: '2.0', id: 'stdio-list', method: 'tools/list' })}\n`);
  const [exitCode] = await once(child, 'close');

  assert.equal(exitCode, 0, stderr);
  const response = JSON.parse(stdout.trim());
  assert.equal(response.id, 'stdio-list');
  assert.equal(response.result.tools.length, MCP_TOOLS.length);
});

test('MCP: Handles resources/list and prompts/list cleanly', async () => {
  const resList = await handleMcpRequest({ jsonrpc: '2.0', id: 'res-1', method: 'resources/list' });
  assert.equal(resList.id, 'res-1');
  assert.deepEqual(resList.result.resources, []);

  const promptList = await handleMcpRequest({ jsonrpc: '2.0', id: 'pmt-1', method: 'prompts/list' });
  assert.equal(promptList.id, 'pmt-1');
  assert.deepEqual(promptList.result.prompts, []);
});

test('MCP: tools/call calculate_blast_radius returns structured text and JSON data', async () => {
  const callRes = await handleMcpRequest({
    jsonrpc: '2.0',
    id: 'call-1',
    method: 'tools/call',
    params: {
      name: 'calculate_blast_radius',
      arguments: { issueKey: 'PROJ-1042' }
    }
  });

  assert.equal(callRes.id, 'call-1');
  assert.ok(callRes.result.content[0].text.includes('ShipGuard Blast Radius'));
  assert.equal(callRes.result.data.status, 'RELEASE_BLOCKED');
  assert.equal(callRes.result.data.issueKey, 'PROJ-1042');
});

test('MCP: tools/call assess_release_readiness evaluates entire version', async () => {
  const callRes = await handleMcpRequest({
    jsonrpc: '2.0',
    id: 'call-2',
    method: 'tools/call',
    params: {
      name: 'assess_release_readiness',
      arguments: { releaseVersion: 'v2.4.0' }
    }
  });

  assert.equal(callRes.id, 'call-2');
  assert.ok(callRes.result.content[0].text.includes('Release Readiness Assessment'));
  assert.equal(callRes.result.data.releaseVersion, 'v2.4.0');
  assert.ok(callRes.result.data.assessments.length >= 2);
});

test('MCP: tools/call query_teamwork_graph returns raw graph traversal data', async () => {
  const callRes = await handleMcpRequest({
    jsonrpc: '2.0',
    id: 'call-3',
    method: 'tools/call',
    params: {
      name: 'query_teamwork_graph',
      arguments: { issueKey: 'PROJ-1088' }
    }
  });

  assert.equal(callRes.id, 'call-3');
  assert.equal(callRes.result.data.issue.key, 'PROJ-1088');
});

test('MCP: tools/call scan_context_gaps returns filtered gaps and blockers', async () => {
  const callRes = await handleMcpRequest({
    jsonrpc: '2.0',
    id: 'call-4',
    method: 'tools/call',
    params: {
      name: 'scan_context_gaps',
      arguments: { issueKey: 'PROJ-1042' }
    }
  });

  assert.equal(callRes.id, 'call-4');
  assert.ok(callRes.result.data.gaps.length > 0);
  assert.ok(callRes.result.data.blockers.length > 0);
});

test('MCP: Handles JSON-RPC 2.0 batch requests', async () => {
  const batchRes = await handleMcpRequest([
    { jsonrpc: '2.0', id: 'b1', method: 'ping' },
    { jsonrpc: '2.0', id: 'b2', method: 'tools/list' }
  ]);

  assert.ok(Array.isArray(batchRes), 'Batch response must be an array');
  assert.equal(batchRes.length, 2);
  assert.equal(batchRes[0].id, 'b1');
  assert.equal(batchRes[1].id, 'b2');
  assert.equal(batchRes[1].result.tools.length, MCP_TOOLS.length);
});

test('MCP: Rejects unknown tools and missing params with proper error codes', async () => {
  const missingName = await handleMcpRequest({
    jsonrpc: '2.0',
    id: 'err-1',
    method: 'tools/call',
    params: {}
  });
  assert.equal(missingName.error.code, -32602);

  const unknownTool = await handleMcpRequest({
    jsonrpc: '2.0',
    id: 'err-2',
    method: 'tools/call',
    params: { name: 'non_existent_tool' }
  });
  assert.equal(unknownTool.error.code, -32601);

  const unknownMethod = await handleMcpRequest({
    jsonrpc: '2.0',
    id: 'err-3',
    method: 'unknown/method'
  });
  assert.equal(unknownMethod.error.code, -32601);
});

// ============================================================================
// 4. ROVO ACTION HANDLER & RECEIPT VERIFICATION TESTS
// ============================================================================

test('Rovo: actionHandler dispatches all 4 actions cleanly', async () => {
  // Action 1: calculate-blast-radius
  const res1 = await actionHandler({
    actionKey: 'calculate-blast-radius',
    payload: { issueKey: 'PROJ-1088' }
  }, { shipguardGraphOptions: { mode: 'demo' } });
  assert.equal(res1.status, 'SAFE_TO_SHIP');

  // Action 2: assess-release-readiness
  const res2 = await actionHandler({
    actionKey: 'assess-release-readiness',
    payload: { releaseVersion: 'v2.4.0' }
  }, { shipguardGraphOptions: { mode: 'demo' } });
  assert.equal(res2.releaseVersion, 'v2.4.0');

  // Action 3: scan-context-gaps
  const res3 = await actionHandler({
    actionKey: 'scan-context-gaps',
    payload: { issueKey: 'PROJ-1042' }
  }, { shipguardGraphOptions: { mode: 'demo' } });
  assert.equal(res3.issueKey, 'PROJ-1042');
  assert.ok(res3.gapsDetected.length > 0);
  assert.ok(res3.remediationChecklist.length > 0);

  // Action 4: post-readiness-receipt
  const res4 = await actionHandler({
    actionKey: 'post-readiness-receipt',
    payload: { issueKey: 'PROJ-1042', receiptSummary: 'Verified by Lead SRE' }
  }, { shipguardGraphOptions: { mode: 'demo' } });
  assert.equal(res4.confirmed, true);
  assert.ok(res4.receiptId.startsWith('REC-'));

  // Unknown action returns informative error
  const resErr = await actionHandler({ actionKey: 'unknown-action' }, { shipguardGraphOptions: { mode: 'demo' } });
  assert.ok(resErr.error);
  assert.ok(resErr.supportedActions.length >= 4);
});


test('TWG contract: Cypher parameter names match queryParams sent by code', async () => {
  const issueCypher = await readFile(new URL('../docs/teamwork-graph/shipguard-issue-context.cypher', import.meta.url), 'utf8');
  const releaseCypher = await readFile(new URL('../docs/teamwork-graph/shipguard-release-issues.cypher', import.meta.url), 'utf8');
  const params = (text) => [...new Set([...text.matchAll(/\$([A-Za-z][A-Za-z0-9_]*)/g)].map((m) => m[1]))].sort();
  assert.deepEqual(params(issueCypher), ['issueKey']);
  assert.deepEqual(params(releaseCypher), ['projectAri']);
});

test('Receipt: SHA-256 digest ID is deterministic for identical content', () => {
  const input = { issueKey: 'PROJ-1042', summary: 'Verified', timestamp: '2026-12-17T00:00:00.000Z', nonce: 'test-nonce' };
  const a = buildReceiptId(input);
  const b = buildReceiptId({ ...input });
  assert.equal(a, b);
  assert.match(a, /^REC-[0-9A-F]{16}$/);
  assert.notEqual(buildReceiptId({ ...input, summary: 'Different' }), a);
  assert.notEqual(buildReceiptId({ ...input, nonce: 'other-nonce' }), a);
});

// ============================================================================
// SECURITY HARDENING TESTS
// ============================================================================

test('Security: preview static paths cannot escape the frontend directory', async () => {
  const { resolveStaticPath } = await import('../server.js');
  assert.equal(resolveStaticPath('/../package.json'), null);
  assert.equal(resolveStaticPath('/%2e%2e%2fmanifest.yml'), null);
  assert.equal(resolveStaticPath('/..%2f..%2fsrc/index.js'), null);
  assert.ok(resolveStaticPath('/index.html').endsWith('index.html'));
  assert.ok(resolveStaticPath('/').endsWith('index.html'));
});

test('Security: malformed issue keys are rejected without echoing input', async () => {
  const { requireIssueKey } = await import('../src/twg_graph.js');
  assert.equal(requireIssueKey(' kan-1 '), 'KAN-1');
  assert.throws(() => requireIssueKey('<script>alert(1)</script>'), (err) => {
    assert.ok(!err.message.includes('<script>'));
    return true;
  });
  assert.throws(() => requireIssueKey('1KAN-1'));
  assert.throws(() => requireIssueKey(`KAN-${'9'.repeat(40)}`));
});

test('Security: MCP batch fan-out is bounded', async () => {
  const batch = Array.from({ length: 21 }, (_, i) => ({ jsonrpc: '2.0', id: i, method: 'ping' }));
  const res = await handleMcpRequest(batch);
  assert.equal(res.error.code, -32600);
});

test('Security: unknown action is rejected without echoing the action key', async () => {
  const res = await actionHandler({ actionKey: '<img src=x onerror=alert(1)>', payload: {} }, { shipguardGraphOptions: { mode: 'demo' } });
  assert.equal(res.error, 'Unrecognized action key.');
});
