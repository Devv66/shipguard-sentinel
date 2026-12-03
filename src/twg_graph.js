/**
 * Teamwork Graph (TWG) Traversal Module for ShipGuard Sentinel
 * Executes native Cypher graph queries via Atlassian Teamwork Graph API
 * with robust local cache / fallback traversal engine for testing and local dev.
 */

// Enterprise Multi-Hop Knowledge Graph Dataset
const ENTERPRISE_GRAPH_NODES = {
  // Scenario 1: High Risk / Blocked (Payment Gateway Refactoring)
  'PROJ-1042': {
    issue: {
      key: 'PROJ-1042',
      summary: 'Migrate Payment Processing to Microservice v2',
      status: 'Ready for Release',
      priority: 'Highest',
      assignee: 'Sarah Chen (Lead Payments)',
      fixVersion: 'v2.4.0',
      component: 'Billing & Checkout'
    },
    documentation: [
      {
        id: 'conf-8821',
        title: 'ADR-42: Payment Gateway v2 Idempotency Contract',
        space: 'ENG-ARCH',
        lastModified: '2026-11-10',
        freshnessStatus: 'FRESH',
        url: 'https://confluence.company.atlassian.net/wiki/spaces/ENG/pages/8821',
        verifiedBy: 'Arch Review Board'
      }
    ],
    downstreamServices: [
      {
        service: 'checkout-api',
        tier: 'Tier-1 Critical',
        owner: 'Checkout Pod',
        onCallStatus: 'ACTIVE',
        breakingChangeRisk: true,
        contractSchemaUpdated: false,
        protocol: 'gRPC / Protobuf'
      },
      {
        service: 'ledger-sync',
        tier: 'Tier-2 High',
        owner: 'Finance Tech',
        onCallStatus: 'OUT_OF_OFFICE',
        breakingChangeRisk: true,
        contractSchemaUpdated: true,
        protocol: 'REST / Webhook'
      }
    ],
    pullRequests: [
      {
        id: 'PR-304',
        repo: 'payments-core',
        author: 'Sarah Chen',
        state: 'MERGED',
        ciStatus: 'PASSED',
        databaseMigrations: true,
        filesChanged: 42,
        additions: 1240,
        deletions: 310
      }
    ],
    blockers: [
      {
        key: 'FIN-319',
        summary: 'Update ledger database double-entry webhook consumer',
        status: 'In Progress',
        assignee: 'David Miller',
        team: 'Finance Tech'
      }
    ]
  },

  // Scenario 2: Safe / Low Risk (UI Preferences)
  'PROJ-1088': {
    issue: {
      key: 'PROJ-1088',
      summary: 'Refactor User Notification Preferences Dropdown',
      status: 'In Review',
      priority: 'Low',
      assignee: 'Alex Rivera',
      fixVersion: 'v2.4.0',
      component: 'Frontend UI'
    },
    documentation: [
      {
        id: 'conf-4112',
        title: 'UI Design Specs: Notification Preferences',
        space: 'DESIGN',
        lastModified: '2026-11-14',
        freshnessStatus: 'FRESH',
        url: 'https://confluence.company.atlassian.net/wiki/spaces/DESIGN/pages/4112',
        verifiedBy: 'Design System Lead'
      }
    ],
    downstreamServices: [
      {
        service: 'frontend-web',
        tier: 'Tier-3 Normal',
        owner: 'Design System Team',
        onCallStatus: 'ACTIVE',
        breakingChangeRisk: false,
        contractSchemaUpdated: true,
        protocol: 'HTTPS'
      }
    ],
    pullRequests: [
      {
        id: 'PR-410',
        repo: 'frontend-monorepo',
        author: 'Alex Rivera',
        state: 'OPEN',
        ciStatus: 'PASSED',
        databaseMigrations: false,
        filesChanged: 4,
        additions: 85,
        deletions: 12
      }
    ],
    blockers: [
      {
        key: 'PROJ-1080',
        summary: 'Update base design tokens for button component',
        status: 'Done', // Already resolved!
        assignee: 'Alex Rivera',
        team: 'Design System Team'
      }
    ]
  },

  // Scenario 3: Extreme Risk (Zero Docs, Broken CI, Downstream Tier-1 Blocker)
  'PROJ-2001': {
    issue: {
      key: 'PROJ-2001',
      summary: 'Direct Core Database Partitioning & Schema Drop',
      status: 'In Progress',
      priority: 'Blocker',
      assignee: 'Alex Rivera',
      fixVersion: 'v2.4.0',
      component: 'Database Infrastructure'
    },
    documentation: [], // Zero ADR / Docs!
    downstreamServices: [
      {
        service: 'user-auth-service',
        tier: 'Tier-1 Critical',
        owner: 'Security Core',
        onCallStatus: 'OUT_OF_OFFICE',
        breakingChangeRisk: true,
        contractSchemaUpdated: false,
        protocol: 'mTLS'
      }
    ],
    pullRequests: [
      {
        id: 'PR-901',
        repo: 'infra-db',
        author: 'Alex Rivera',
        state: 'OPEN',
        ciStatus: 'FAILED',
        databaseMigrations: true,
        filesChanged: 18,
        additions: 512,
        deletions: 890
      }
    ],
    blockers: [
      {
        key: 'SEC-89',
        summary: 'Emergency SOC2 security audit for partition changes',
        status: 'Open',
        assignee: 'Unassigned',
        team: 'InfoSec'
      }
    ]
  },

  // Scenario 4: Caution / Moderate Risk (v2.4.0 release candidate)
  'PROJ-3050': {
    issue: {
      key: 'PROJ-3050',
      summary: 'Upgrade Kafka Event Streaming Cluster to v3.7',
      status: 'Ready for Release',
      priority: 'High',
      assignee: 'DevOps Pod',
      fixVersion: 'v2.4.0',
      component: 'Data Pipeline'
    },
    documentation: [
      {
        id: 'conf-9901',
        title: 'Kafka 3.7 Infrastructure Upgrade Runbook',
        space: 'DEVOPS',
        lastModified: '2026-10-01',
        freshnessStatus: 'OUTDATED', // > 45 days old
        url: 'https://confluence.company.atlassian.net/wiki/spaces/DEVOPS/pages/9901',
        verifiedBy: 'SRE Team'
      }
    ],
    downstreamServices: [
      {
        service: 'event-ingestion-worker',
        tier: 'Tier-2 High',
        owner: 'Data Platform',
        onCallStatus: 'ACTIVE',
        breakingChangeRisk: false,
        contractSchemaUpdated: true,
        protocol: 'Kafka TCP'
      }
    ],
    pullRequests: [
      {
        id: 'PR-552',
        repo: 'infra-terraform',
        author: 'DevOps Pod',
        state: 'MERGED',
        ciStatus: 'PASSED',
        databaseMigrations: false,
        filesChanged: 6,
        additions: 120,
        deletions: 45
      }
    ],
    blockers: []
  }
};

/**
 * Standardizes and validates Jira issue key input
 */
export function normalizeIssueKey(rawKey) {
  if (!rawKey || typeof rawKey !== 'string') {
    return 'PROJ-1042';
  }
  const trimmed = rawKey.trim().toUpperCase();
  return /^[A-Z0-9]+-\d+$/.test(trimmed) ? trimmed : 'PROJ-1042';
}

/**
 * Executes a Cypher query against the Atlassian Teamwork Graph
 * In Forge runtime, calls requestTeamworkGraph() with proper scopes.
 */
export async function queryTeamworkGraph(rawIssueKey) {
  const issueKey = normalizeIssueKey(rawIssueKey);

  if (process.env.FORGE_RUNTIME === 'true') {
    const queryKey = process.env.SHIPGUARD_TWG_QUERY_KEY;
    if (!queryKey) {
      throw new Error('SHIPGUARD_TWG_QUERY_KEY is not configured. Register the persisted Teamwork Graph query first.');
    }
    const { default: api } = await import('@forge/api');
    const graphql = `
      query ShipGuardIssueContext($queryKey: String!, $queryParams: CypherRequestParams) {
        customQuery(queryKey: $queryKey, queryParams: $queryParams, first: 25) {
          edges {
            node {
              columns {
                key
                value {
                  __typename
                  ... on CypherQueryResultNode {
                    id
                    data {
                      __typename
                      ... on JiraWorkItem { id summary }
                      ... on ConfluencePage { id title webUrl }
                    }
                  }
                  ... on CypherQueryResultListNode {
                    nodes {
                      id
                      data {
                        __typename
                        ... on JiraWorkItem { id summary }
                        ... on ConfluencePage { id title webUrl }
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }
    `;
    const response = await api.asUser().requestTeamworkGraph(graphql, {
      queryKey,
      queryParams: { issueKey }
    });
    const { data, errors } = await response.json();
    if (errors?.length) throw new Error(`Teamwork Graph query failed: ${errors.map(e => e.message).join('; ')}`);
    const columns = (data?.customQuery?.edges || []).flatMap(edge => edge.node?.columns || []);
    const unpack = key => {
      const col = columns.find(item => item.key === key);
      const value = col?.value;
      if (Array.isArray(value?.nodes)) return value.nodes.map(n => n.data).filter(Boolean);
      return value?.data ? [value.data] : [];
    };
    const issue = unpack('issue')[0];
    if (!issue) throw new Error(`No readable Teamwork Graph issue found for ${issueKey}`);
    return {
      issue: { key: issueKey, summary: issue.summary || issue.title || issueKey, ...issue },
      documentation: unpack('documentation'),
      downstreamServices: unpack('downstreamServices'),
      pullRequests: unpack('pullRequests'),
      blockers: unpack('blockers')
    };
  }

  if ((process.env.NODE_ENV || 'development') === 'production') {
    throw new Error('Live Teamwork Graph is unavailable outside Forge runtime; fixture data is disabled in production.');
  }
  if (ENTERPRISE_GRAPH_NODES[issueKey]) return ENTERPRISE_GRAPH_NODES[issueKey];
  return {
    issue: { key: issueKey, summary: `Fixture audit target ${issueKey}`, status: 'In Progress', priority: 'Medium', fixVersion: 'v2.4.0' },
    documentation: [], downstreamServices: [], pullRequests: [], blockers: []
  };
}

/**
 * Traverses release version subgraph across all tracked issues
 */
export async function queryReleaseGraph(rawVersion = 'v2.4.0') {
  const version = typeof rawVersion === 'string' && rawVersion.trim() ? rawVersion.trim() : 'v2.4.0';
  const allNodes = Object.values(ENTERPRISE_GRAPH_NODES);
  const matchedNodes = allNodes.filter(n => n.issue.fixVersion === version);
  const targetNodes = matchedNodes.length > 0 ? matchedNodes : allNodes;

  return {
    releaseVersion: version,
    totalIssues: targetNodes.length,
    issues: targetNodes.map(item => ({
      key: item.issue.key,
      summary: item.issue.summary,
      status: item.issue.status,
      priority: item.issue.priority,
      assignee: item.issue.assignee
    })),
    timestamp: new Date().toISOString()
  };
}
