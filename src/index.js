/**
 * ShipGuard Main Backend Entrypoint
 * Forge UI Resolvers and Rovo Action Handlers
 */

import { createHash, randomUUID } from 'node:crypto';
import ResolverPkg from '@forge/resolver';
import api, { route } from '@forge/api';
import { calculateBlastRadius } from './blast_radius.js';
import { requireIssueKey, normalizeIssueKey } from './twg_graph.js';
import { assessReleaseReadiness } from './release_assessment.js';
import { buildJiraProjectAri, resolveJiraProjectAri } from './live_teamwork_graph.js';
import { handleMcpRequest } from './mcp_server.js';

// Handle both ESM and CJS bundle shapes for @forge/resolver
const Resolver = ResolverPkg.default?.default || ResolverPkg.default || ResolverPkg;
const resolver = new Resolver();


/**
 * Deterministic SHA-256 content-digest receipt ID.
 * Digest input is the canonical JSON of {issueKey, summary, timestamp, nonce};
 * identical inputs always produce the identical ID (unit-tested), while the
 * per-receipt random nonce keeps real receipts unique. This is a content
 * digest for audit correlation, not a cryptographic signature: anyone with
 * the inputs can recompute it, and it does not authenticate the poster.
 * node:crypto is already used in this module (randomUUID) in the Forge
 * nodejs22.x runtime, so createHash needs no extra dependency.
 */
export function buildReceiptId({ issueKey, summary, timestamp, nonce }) {
  const digest = createHash('sha256')
    .update(JSON.stringify({ issueKey, summary, timestamp, nonce }))
    .digest('hex')
    .slice(0, 16)
    .toUpperCase();
  return `REC-${digest}`;
}

// 1. UI Resolver: Fetch Issue Blast Radius & Receipts
resolver.define('getIssueBlastRadius', async (req) => {
  // calculateBlastRadius validates live input and never changes an invalid key
  // into a fixture/default issue.
  return await calculateBlastRadius(req?.payload?.issueKey, {
    mode: 'live',
    cloudId: req?.context?.cloudId
  });
});

// 2. UI Resolver: Fetch Release Dashboard Data
resolver.define('getReleaseDashboard', async (req) => {
  // The project page is scoped to one Jira project. Resolve its numeric ID
  // from Forge context and constrain release membership to that project.
  const projectId = req?.context?.extension?.project?.id;
  const cloudId = req?.context?.cloudId;
  const projectAri = buildJiraProjectAri(projectId, cloudId);
  return await assessReleaseReadiness(req?.payload?.version, {
    mode: 'live',
    cloudId,
    projectAri
  });
});

// 3. UI Resolver: Post content-digest audit receipt as a Jira ADF comment
resolver.define('postReceiptToIssue', async (req) => {
  const issueKey = requireIssueKey(req?.payload?.issueKey);
  const summary = String(req?.payload?.receiptSummary || 'ShipGuard Automated Pre-Flight Verification')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .trim()
    .slice(0, 1_000) || 'ShipGuard Automated Pre-Flight Verification';
  const timestamp = new Date().toISOString();
  const receiptId = buildReceiptId({ issueKey, summary, timestamp, nonce: randomUUID() });

  if (typeof api?.asApp !== 'function') {
    throw new Error('Jira receipt posting is available only in a Forge runtime.');
  }

  // A write must fail visibly. Never tell the reviewer a Jira comment exists
  // unless Jira confirms a successful response.
  const response = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}/comment`, {
    method: 'POST',
    headers: {
      'Accept': 'application/json',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      body: {
        type: 'doc',
        version: 1,
        content: [
          {
            type: 'paragraph',
            content: [
              { type: 'text', text: `ShipGuard Sentinel receipt: ${receiptId}`, marks: [{ type: 'strong' }] }
            ]
          },
          {
            type: 'paragraph',
            content: [
              { type: 'text', text: `${summary} · Audit timestamp: ${timestamp}` }
            ]
          }
        ]
      }
    })
  });
  if (!response.ok) {
    throw new Error(`Jira receipt post failed with HTTP ${response.status}.`);
  }

  return {
    success: true,
    receiptId,
    postedAt: timestamp,
    issueKey,
    summary,
    dataSource: 'jira-live',
    message: `Verification receipt ${receiptId} was posted to Jira issue ${issueKey}.`
  };
});

// 4. UI Resolver: MCP JSON-RPC dispatch inside Forge (live mode).
// The standalone preview posts to /api/mcp; inside Forge there is no such
// HTTP route, so the Custom UI invokes this resolver instead. Only
// calculate_blast_radius is dispatched live here; other methods return a
// JSON-RPC error rather than a fabricated response.
resolver.define('mcpJsonRpc', async (req) => {
  const rpc = req?.payload || {};
  const id = rpc.id ?? null;
  if (rpc.method !== 'tools/call' || rpc.params?.name !== 'calculate_blast_radius') {
    return { jsonrpc: '2.0', id, error: { code: -32601, message: 'Only tools/call calculate_blast_radius is dispatched live in Forge.' } };
  }
  const issueKey = requireIssueKey(rpc.params?.arguments?.issueKey);
  const assessment = await calculateBlastRadius(issueKey, {
    mode: 'live',
    cloudId: req?.context?.cloudId
  });
  return {
    jsonrpc: '2.0',
    id,
    result: {
      content: [{ type: 'text', text: JSON.stringify(assessment, null, 2) }],
      structuredContent: assessment,
      isError: false
    }
  };
});

export const uiResolver = resolver.getDefinitions();

/**
 * Rovo Agent Action & MCP Invocation Handler
 * Dispatches actions invoked by Atlassian Rovo or external MCP clients.
 */
export async function actionHandler(event, context) {
  // Production Forge actions always use live mode. The optional override exists
  // only for deterministic unit tests; no production manifest path sets it.
  const graphOptions = context?.shipguardGraphOptions || { mode: 'live' };
  const actionKey = event?.actionKey || event?.action || '';
  const payload = event?.payload || event?.inputs || {};

  // Log only the action name. Payloads may contain tenant data and must
  // never be written to Forge logs.

  switch (actionKey) {
    case 'calculate-blast-radius': {
      const issueKey = graphOptions.mode === 'live'
        ? requireIssueKey(payload.issueKey)
        : normalizeIssueKey(payload.issueKey || 'PROJ-1042');
      return await calculateBlastRadius(issueKey, graphOptions);
    }

    case 'assess-release-readiness': {
      const version = graphOptions.mode === 'live'
        ? payload.releaseVersion
        : (payload.releaseVersion || 'v2.4.0');
      if (graphOptions.mode === 'live') {
        const projectAri = await resolveJiraProjectAri(payload.projectKey, {
          apiClient: api,
          cloudId: context?.cloudId
        });
        return await assessReleaseReadiness(version, { ...graphOptions, projectAri });
      }
      return await assessReleaseReadiness(version, graphOptions);
    }

    case 'scan-context-gaps': {
      const issueKey = graphOptions.mode === 'live'
        ? requireIssueKey(payload.issueKey)
        : normalizeIssueKey(payload.issueKey || 'PROJ-1042');
      const result = await calculateBlastRadius(issueKey, graphOptions);
      return {
        issueKey: result.issueKey,
        score: result.score,
        status: result.status,
        gapsDetected: result.receipts.filter(r => r.type.startsWith('GAP_') || r.type.startsWith('RISK_')),
        blockers: result.blockers,
        remediationChecklist: result.doNext
      };
    }

    case 'post-readiness-receipt': {
      const issueKey = graphOptions.mode === 'live'
        ? requireIssueKey(payload.issueKey)
        : normalizeIssueKey(payload.issueKey || 'PROJ-1042');
      const summary = String(payload.receiptSummary || 'Pre-flight verified').replace(/[\u0000-\u001F\u007F]/g, ' ').trim().slice(0, 1_000) || 'Pre-flight verified';
      const timestamp = new Date().toISOString();
      const hash = buildReceiptId({ issueKey, summary, timestamp, nonce: randomUUID() });

      if (graphOptions.mode === 'demo') {
        return {
          confirmed: true,
          receiptId: hash,
          issueKey,
          summary,
          dataSource: 'demo-fixture',
          status: `Demo receipt ${hash} generated locally; it was not posted to Jira.`
        };
      }

      const response = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}/comment`, {
        method: 'POST',
        headers: {
          'Accept': 'application/json',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          body: {
            type: 'doc',
            version: 1,
            content: [{
              type: 'paragraph',
              content: [{
                type: 'text',
                text: `ShipGuard Sentinel receipt ${hash}: ${summary}`
              }]
            }]
          }
        })
      });
      if (!response.ok) {
        throw new Error(`Jira receipt post failed with HTTP ${response.status}.`);
      }

      return {
        confirmed: true,
        receiptId: hash,
        issueKey,
        summary,
        dataSource: 'jira-live',
        status: `Receipt ${hash} posted to Jira issue ${issueKey}.`
      };
    }

    default:
      // Direct MCP JSON-RPC call support
      if (payload.jsonrpc || Array.isArray(payload)) {
        return await handleMcpRequest(payload);
      }
      return {
        error: 'Unrecognized action key.',
        supportedActions: [
          'calculate-blast-radius',
          'assess-release-readiness',
          'scan-context-gaps',
          'post-readiness-receipt'
        ]
      };
  }
}
