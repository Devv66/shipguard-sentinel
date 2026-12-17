/**
 * Teamwork Graph (TWG) data sources for ShipGuard Sentinel.
 *
 * Demo fixtures are explicit local-preview data. Forge live mode is handled by
 * a persisted-query adapter and never silently falls back to fixtures.
 */

import { fetchLiveIssueContext, fetchLiveReleaseIssues } from './live_teamwork_graph.js';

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
 * Standardizes and validates Jira issue key input for the UI and actions.
 */
export function normalizeIssueKey(rawKey) {
  if (!rawKey || typeof rawKey !== 'string') return 'PROJ-1042';
  const trimmed = rawKey.trim().toUpperCase();
  return /^[A-Z0-9]+-\d+$/.test(trimmed) ? trimmed : 'PROJ-1042';
}

/**
 * Validates an explicitly supplied issue key. Unlike normalizeIssueKey, this
 * helper never substitutes a different key — essential for a live audit where
 * a typo must not accidentally review a default issue.
 */
export function requireIssueKey(rawKey) {
  if (typeof rawKey !== 'string') {
    throw new Error('A Jira issue key is required, for example PROJ-1042.');
  }
  const issueKey = rawKey.trim().toUpperCase();
  if (!/^[A-Z0-9]+-\d+$/.test(issueKey)) {
    throw new Error(`Invalid Jira issue key: ${rawKey}. Use the format PROJECT-123.`);
  }
  return issueKey;
}

/**
 * Validates a live Jira release name. Release names are tenant-defined, so the
 * only safe normalization is trimming; an empty or control-character value
 * must not be changed into a sample fixture release.
 */
export function requireReleaseVersion(rawVersion) {
  if (typeof rawVersion !== 'string') {
    throw new Error('A Jira release version is required.');
  }
  const releaseVersion = rawVersion.trim();
  if (!releaseVersion || releaseVersion.length > 255 || /[\u0000-\u001F\u007F]/.test(releaseVersion)) {
    throw new Error('Invalid Jira release version. Use a non-empty release name up to 255 characters.');
  }
  return releaseVersion;
}

/**
 * Reads a single issue context. The caller must select its execution mode:
 * - demo: the finite, visibly-labelled local fixture set
 * - live: a real Forge Teamwork Graph persisted query
 */
export async function queryTeamworkGraph(rawIssueKey, {
  mode = 'demo',
  apiClient,
  queryKey,
  cloudId
} = {}) {
  // A live request must never silently replace an invalid user-supplied key
  // with the default demo fixture key.
  const issueKey = mode === 'live' ? requireIssueKey(rawIssueKey) : normalizeIssueKey(rawIssueKey);

  if (mode === 'live') {
    return fetchLiveIssueContext(issueKey, { apiClient, queryKey, cloudId });
  }

  if (mode !== 'demo') {
    throw new Error(`Unsupported ShipGuard graph mode: ${mode}`);
  }

  const fixture = ENTERPRISE_GRAPH_NODES[issueKey];
  if (!fixture) {
    throw new Error(
      `No demo fixture exists for ${issueKey}. Standalone preview accepts only the listed sample issues; it will not fabricate release evidence.`
    );
  }

  return {
    ...fixture,
    dataSource: 'demo-fixture',
    evidence: {
      queryType: 'local-fixture',
      notice: 'Demo fixture only — not data from a Jira or Teamwork Graph tenant.'
    }
  };
}

/**
 * Reads release membership. Demo mode only returns explicitly matched fixture
 * issues; live mode executes a separate JiraVersion-to-JiraWorkItem persisted
 * query. Neither path substitutes an unrelated release for an unknown name.
 */
export async function queryReleaseGraph(rawVersion = 'v2.4.0', {
  mode = 'demo',
  apiClient,
  releaseQueryKey,
  projectAri
} = {}) {
  if (mode === 'live') {
    const version = requireReleaseVersion(rawVersion);
    return fetchLiveReleaseIssues(version, { apiClient, queryKey: releaseQueryKey, projectAri });
  }
  if (mode !== 'demo') throw new Error(`Unsupported ShipGuard graph mode: ${mode}`);

  const version = typeof rawVersion === 'string' && rawVersion.trim() ? rawVersion.trim() : 'v2.4.0';
  const matchedNodes = Object.values(ENTERPRISE_GRAPH_NODES)
    .filter((node) => node.issue.fixVersion === version);
  const isEmpty = matchedNodes.length === 0;

  return {
    releaseVersion: version,
    totalIssues: matchedNodes.length,
    issues: matchedNodes.map((item) => ({
      key: item.issue.key,
      summary: item.issue.summary,
      status: item.issue.status,
      priority: item.issue.priority,
      assignee: item.issue.assignee
    })),
    dataSource: 'demo-fixture',
    timestamp: new Date().toISOString(),
    evidence: {
      queryType: 'local-fixture',
      queryScope: 'release-version',
      resultState: isEmpty ? 'empty-result' : 'evidence-returned',
      notice: isEmpty
        ? `No demo fixture belongs to release ${version}; ShipGuard did not substitute another fixture release.`
        : 'Demo fixture only — not data from a Jira or Teamwork Graph tenant.'
    }
  };
}
