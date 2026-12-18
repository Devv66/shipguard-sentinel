/**
 * ShipGuard Model Context Protocol (MCP) Server Module
 * Implements JSON-RPC 2.0 / MCP spec for external developer AI clients (Cursor, Claude Code, Windsurf)
 * Integrates directly with Atlassian Teamwork Graph and Forge runtime.
 */

import { calculateBlastRadius } from './blast_radius.js';
import { queryTeamworkGraph, normalizeIssueKey } from './twg_graph.js';
import { assessReleaseReadiness } from './release_assessment.js';

export const MCP_TOOLS = [
  {
    name: 'calculate_blast_radius',
    description: 'Calculates a deterministic 5-100 blast radius score for a Jira issue from returned Teamwork Graph context; evidence categories not returned are reported as unknown gaps.',
    inputSchema: {
      type: 'object',
      properties: {
        issueKey: {
          type: 'string',
          description: 'The Jira issue key to audit, e.g. PROJ-1042'
        }
      },
      required: ['issueKey']
    }
  },
  {
    name: 'assess_release_readiness',
    description: 'Audits all tickets and context within a target release version/FixVersion and flags critical release blockers.',
    inputSchema: {
      type: 'object',
      properties: {
        releaseVersion: {
          type: 'string',
          description: 'The release version string, e.g. v2.4.0'
        }
      },
      required: ['releaseVersion']
    }
  },
  {
    name: 'query_teamwork_graph',
    description: 'Returns the configured Teamwork Graph query result for an issue (blockers, linked work items, remote-link context), or an explicit configuration error. Local stdio/demo tool.',
    inputSchema: {
      type: 'object',
      properties: {
        issueKey: {
          type: 'string',
          description: 'The Jira issue key'
        }
      },
      required: ['issueKey']
    }
  },
  {
    name: 'scan_context_gaps',
    description: 'Scans returned evidence for context gaps; categories not returned by the configured source are reported as unknown, never as verified.',
    inputSchema: {
      type: 'object',
      properties: {
        issueKey: {
          type: 'string',
          description: 'The Jira issue key'
        }
      },
      required: ['issueKey']
    }
  }
];

/**
 * Handle a single JSON-RPC 2.0 request
 */
async function handleSingleMcpRequest(requestBody) {
  if (!requestBody || typeof requestBody !== 'object') {
    return {
      jsonrpc: '2.0',
      id: null,
      error: { code: -32600, message: 'Invalid Request: payload must be an object' }
    };
  }

  const { jsonrpc, id, method, params } = requestBody;

  if (jsonrpc !== '2.0') {
    return {
      jsonrpc: '2.0',
      id: id || null,
      error: { code: -32600, message: 'Invalid Request: jsonrpc must be "2.0"' }
    };
  }

  // MCP Ping
  if (method === 'ping') {
    return { jsonrpc: '2.0', id, result: {} };
  }

  // MCP Initialize
  if (method === 'initialize') {
    return {
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: '2024-11-05',
        capabilities: {
          tools: { listChanged: false },
          resources: { listChanged: false },
          prompts: { listChanged: false }
        },
        serverInfo: {
          name: 'shipguard-mcp-server',
          version: '1.0.0'
        }
      }
    };
  }

  // MCP Initialized Notification (no response needed if no ID)
  if (method === 'notifications/initialized') {
    return id ? { jsonrpc: '2.0', id, result: {} } : null;
  }

  // MCP List Tools
  if (method === 'tools/list') {
    return {
      jsonrpc: '2.0',
      id,
      result: { tools: MCP_TOOLS }
    };
  }

  // MCP List Resources (Clean capability support)
  if (method === 'resources/list') {
    return {
      jsonrpc: '2.0',
      id,
      result: { resources: [] }
    };
  }

  // MCP List Prompts (Clean capability support)
  if (method === 'prompts/list') {
    return {
      jsonrpc: '2.0',
      id,
      result: { prompts: [] }
    };
  }

  // MCP Call Tool
  if (method === 'tools/call') {
    const { name, arguments: args } = params || {};

    if (!name || typeof name !== 'string') {
      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32602, message: 'Invalid params: tool "name" is required' }
      };
    }

    try {
      if (name === 'calculate_blast_radius') {
        const issueKey = normalizeIssueKey(args?.issueKey);
        const assessment = await calculateBlastRadius(issueKey);
        const formattedMarkdown = [
          `### ShipGuard Blast Radius: ${assessment.issueKey} (${assessment.score}/100 - ${assessment.status})`,
          `**Summary:** ${assessment.summary}`,
          `**Risk Category:** ${assessment.blastRadiusCategory}`,
          '',
          '#### Audit Receipts (Teamwork Graph):',
          ...assessment.receipts.map(r => `- \`[${r.category}]\` ${r.message} (${r.receiptId}) [${r.points}]`),
          '',
          assessment.blockers.length > 0 ? `#### Critical Blockers:\n${assessment.blockers.map(b => `- **[${b.severity}]** ${b.reason}`).join('\n')}\n` : '',
          '#### Do Next Remediation Checklist:',
          ...assessment.doNext.map(d => `1. ${d}`)
        ].join('\n');

        return {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: formattedMarkdown }],
            data: assessment
          }
        };
      }

      if (name === 'assess_release_readiness') {
        const version = args?.releaseVersion || 'v2.4.0';
        // The local MCP endpoint intentionally runs the labelled demo source.
        // Forge/Rovo invokes the same orchestration with mode: 'live'.
        const release = await assessReleaseReadiness(version, { mode: 'demo' });

        const summaryText = [
          `### Release Readiness Assessment: ${release.releaseVersion}`,
          `- **Evidence source:** ${release.dataSource}`,
          `- **Total Tracked Issues:** ${release.totalTracked}`,
          `- **Average Blast Radius:** ${release.avgScore === null ? 'not calculated' : `${release.avgScore}/100`}`,
          `- **Critical Blockers Detected:** ${release.blockedCount}`,
          `- **Overall Verdict:** ${release.status === 'EVIDENCE_UNAVAILABLE' ? 'EVIDENCE UNAVAILABLE' : (release.status === 'BLOCKED' ? 'BLOCKED' : 'READY TO SHIP')}`,
          '',
          release.message || '',
          '#### Issues Breakdown:',
          ...release.assessments.map((assessment) => `- **${assessment.issueKey}**: ${assessment.summary} (${assessment.score}% - ${assessment.status})`)
        ].filter(Boolean).join('\n');

        return {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: summaryText }],
            data: release
          }
        };
      }

      if (name === 'query_teamwork_graph') {
        const issueKey = normalizeIssueKey(args?.issueKey);
        const rawGraph = await queryTeamworkGraph(issueKey);
        return {
          jsonrpc: '2.0',
          id,
          result: {
            content: [
              {
                type: 'text',
                text: JSON.stringify(rawGraph, null, 2)
              }
            ],
            data: rawGraph
          }
        };
      }

      if (name === 'scan_context_gaps') {
        const issueKey = normalizeIssueKey(args?.issueKey);
        const assessment = await calculateBlastRadius(issueKey);
        const gaps = assessment.receipts.filter(r => r.type.startsWith('GAP_') || r.type.startsWith('RISK_'));
        return {
          jsonrpc: '2.0',
          id,
          result: {
            content: [
              {
                type: 'text',
                text: `Identified ${gaps.length} context gaps for ${issueKey}.`
              }
            ],
            data: { issueKey, gaps, blockers: assessment.blockers }
          }
        };
      }

      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32601, message: `Tool not found: ${name}` }
      };
    } catch (err) {
      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32000, message: `Execution error: ${err.message}` }
      };
    }
  }

  return {
    jsonrpc: '2.0',
    id,
    error: { code: -32601, message: `Method not supported: ${method}` }
  };
}

/**
 * Handle MCP Request with Batch support
 */
export async function handleMcpRequest(requestBody) {
  if (Array.isArray(requestBody)) {
    // Bound batch fan-out so one request cannot trigger unbounded work.
    if (requestBody.length > 20) {
      return { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Batch size exceeds the limit of 20 requests.' } };
    }
    return await Promise.all(requestBody.map(req => handleSingleMcpRequest(req)));
  }
  return await handleSingleMcpRequest(requestBody);
}
