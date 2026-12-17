/**
 * ShipGuard live Teamwork Graph adapter.
 *
 * This module deliberately has no fixture fallback. A Forge request must either
 * return a real persisted-query response or fail clearly. Local demo fixtures
 * live in twg_graph.js and are only selected explicitly by local preview code.
 */
import api, { route } from '@forge/api';

export class LiveGraphConfigurationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'LiveGraphConfigurationError';
  }
}

export class LiveGraphResponseError extends Error {
  constructor(message) {
    super(message);
    this.name = 'LiveGraphResponseError';
  }
}

/**
 * Persisted-query GraphQL wrapper for a single issue context. The registered
 * Cypher contract is documented in docs/teamwork-graph/shipguard-issue-context.cypher.
 */
export const ISSUE_CONTEXT_GRAPHQL = `
query shipguard_issueContext($queryKey: String!, $queryParams: CypherRequestParams, $after: String) {
  customQuery(queryKey: $queryKey, queryParams: $queryParams, first: 25, after: $after) {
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
                ... on JiraWorkItem {
                  id
                  key
                  summary
                  webUrl
                  status { name }
                }
                ... on JiraWorkItemRemoteLink {
                  id
                  title
                  webUrl
                  relationship
                }
              }
            }
            ... on CypherQueryResultListNode {
              nodes {
                id
                data {
                  __typename
                  ... on JiraWorkItem {
                    id
                    key
                    summary
                    webUrl
                    status { name }
                  }
                  ... on JiraWorkItemRemoteLink {
                    id
                    title
                    webUrl
                    relationship
                  }
                }
              }
            }
          }
        }
      }
    }
    pageInfo {
      hasNextPage
      endCursor
    }
  }
}
`;

/**
 * Persisted-query GraphQL wrapper for the JiraVersion -> JiraWorkItem release
 * traversal. The saved Cypher query returns `version, issue` rows.
 */
export const RELEASE_ISSUES_GRAPHQL = `
query shipguard_releaseIssues($queryKey: String!, $queryParams: CypherRequestParams, $after: String) {
  customQuery(queryKey: $queryKey, queryParams: $queryParams, first: 25, after: $after) {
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
                ... on JiraVersion {
                  id
                  name
                  versionId
                }
                ... on JiraWorkItem {
                  id
                  key
                  summary
                  webUrl
                  status { name }
                }
              }
            }
          }
        }
      }
    }
    pageInfo {
      hasNextPage
      endCursor
    }
  }
}
`;

function valuesFromColumn(column) {
  const value = column?.value;
  if (!value) return [];
  if (Array.isArray(value.nodes)) {
    return value.nodes.map((node) => node?.data).filter(Boolean);
  }
  if (value.data) return [value.data];
  return [];
}

function collectColumns(payload) {
  const output = new Map();
  const edges = payload?.data?.customQuery?.edges;
  if (!Array.isArray(edges)) return output;

  for (const edge of edges) {
    for (const column of edge?.node?.columns || []) {
      if (!column?.key) continue;
      const existing = output.get(column.key) || [];
      existing.push(...valuesFromColumn(column));
      output.set(column.key, existing);
    }
  }
  return output;
}

function toIssue(item) {
  if (!item || item.__typename !== 'JiraWorkItem' || !item.key) return null;
  return {
    key: item.key,
    summary: item.summary || item.key,
    status: item.status?.name || 'Unknown',
    priority: item.priority?.name || 'Not returned',
    assignee: 'Not returned',
    webUrl: item.webUrl || null
  };
}

function toContextLink(item) {
  if (!item || item.__typename !== 'JiraWorkItemRemoteLink') return null;
  return {
    id: item.id,
    title: item.title || 'Linked context record',
    url: item.webUrl || null,
    relationship: item.relationship || 'linked'
  };
}

function dedupeIssues(items) {
  const seen = new Set();
  return items.filter((issue) => {
    if (!issue || seen.has(issue.key)) return false;
    seen.add(issue.key);
    return true;
  });
}

function mapIssueContext(payload, requestedIssueKey) {
  const columns = collectColumns(payload);
  const issue = (columns.get('issue') || []).map(toIssue).find(Boolean);
  if (!issue) {
    throw new LiveGraphResponseError(
      `The persisted Teamwork Graph query returned no JiraWorkItem in the "issue" column for ${requestedIssueKey}.`
    );
  }

  const blockers = (columns.get('blockers') || [])
    .map(toIssue)
    .filter(Boolean);
  const linkedWorkItems = (columns.get('linkedWorkItems') || [])
    .map(toIssue)
    .filter(Boolean);
  const contextLinks = (columns.get('contextLinks') || [])
    .map(toContextLink)
    .filter(Boolean);

  return {
    issue,
    // Remote links are evidence of context, but are not asserted to be
    // Confluence documents until a query specifically returns Confluence data.
    documentation: contextLinks.map((link) => ({
      id: link.id,
      title: link.title,
      url: link.url,
      relationship: link.relationship,
      freshnessStatus: 'UNKNOWN',
      verifiedBy: 'Teamwork Graph persisted query'
    })),
    downstreamServices: [],
    pullRequests: [],
    coverage: {
      documentationFreshness: false,
      downstreamServices: false,
      pullRequestsAndCi: false,
      blockerRelationships: columns.has('blockers')
    },
    blockers: blockers.map((blocker) => ({
      key: blocker.key,
      summary: blocker.summary,
      status: blocker.status,
      assignee: blocker.assignee
    })),
    linkedWorkItems,
    dataSource: 'teamwork-graph-live',
    evidence: {
      queryType: 'persisted-cypher',
      queryScope: 'issue-context',
      returnedColumns: [...columns.keys()]
    }
  };
}

function mapReleaseIssues(payload, requestedReleaseVersion) {
  const edges = payload?.data?.customQuery?.edges;
  if (!Array.isArray(edges)) {
    throw new LiveGraphResponseError('The persisted Teamwork Graph release query returned no valid edge collection.');
  }
  const issues = [];
  const returnedColumns = new Set();
  let matchingVersionRows = 0;
  for (const edge of edges) {
    const row = new Map((edge?.node?.columns || []).map((column) => [column.key, column]));
    for (const key of row.keys()) returnedColumns.add(key);
    const version = valuesFromColumn(row.get('version')).find((item) => item?.__typename === 'JiraVersion');
    if (!version) throw new LiveGraphResponseError('The release query row is missing its JiraVersion object.');
    if (version.name !== requestedReleaseVersion) continue;
    matchingVersionRows += 1;
    const issue = valuesFromColumn(row.get('issue')).map(toIssue).find(Boolean);
    if (issue) issues.push(issue);
  }
  const uniqueIssues = dedupeIssues(issues);
  const isEmpty = uniqueIssues.length === 0;
  return {
    releaseVersion: requestedReleaseVersion,
    totalIssues: uniqueIssues.length,
    issues: uniqueIssues,
    dataSource: 'teamwork-graph-live',
    timestamp: new Date().toISOString(),
    evidence: {
      queryType: 'persisted-cypher',
      queryScope: 'project-version-membership',
      returnedColumns: [...returnedColumns],
      matchingVersionRows,
      resultState: isEmpty ? 'empty-result' : 'evidence-returned',
      notice: isEmpty
        ? 'No work-item membership was returned for this version in the selected Jira project. This is not a READY verdict; check the version name, graph scopes, and user permissions.'
        : 'The selected Jira project version and its work-item membership were returned by Teamwork Graph.'
    }
  };
}

function requireConfiguredQueryKey(queryKey, variableName) {
  if (!queryKey || typeof queryKey !== 'string' || !queryKey.trim()) {
    throw new LiveGraphConfigurationError(
      `${variableName} is not configured. Register the persisted query in Teamwork Graph Query Builder, then set the returned key as a Forge variable.`
    );
  }
  return queryKey.trim();
}

const MAX_TWG_PAGES = 100;

async function executePersistedQuery({ apiClient, query, queryKey, queryParams, variableName }) {
  const configuredQueryKey = requireConfiguredQueryKey(queryKey, variableName);

  if (!apiClient?.asUser || typeof apiClient.asUser !== 'function') {
    throw new LiveGraphConfigurationError('Forge api.asUser() is unavailable in this runtime.');
  }

  const allEdges = [];
  const seenCursors = new Set();
  let after;
  let finalPageInfo = { hasNextPage: false, endCursor: null };

  for (let page = 0; page < MAX_TWG_PAGES; page += 1) {
    let response;
    try {
      response = await apiClient.asUser().requestTeamworkGraph(query, {
        queryKey: configuredQueryKey,
        queryParams,
        ...(after ? { after } : {})
      });
    } catch (error) {
      throw new LiveGraphResponseError(
        `Teamwork Graph request could not be completed: ${error?.message || String(error)}`
      );
    }

    let payload;
    try {
      payload = typeof response?.json === 'function' ? await response.json() : response;
    } catch (error) {
      throw new LiveGraphResponseError(
        `Teamwork Graph returned a response that could not be parsed: ${error?.message || String(error)}`
      );
    }

    if (!payload || typeof payload !== 'object') {
      throw new LiveGraphResponseError('Teamwork Graph returned an empty response.');
    }
    if (response?.ok === false) {
      const details = Array.isArray(payload.errors)
        ? payload.errors.map((error) => error.message || String(error)).join('; ')
        : 'no error detail was returned';
      throw new LiveGraphResponseError(
        `Teamwork Graph request failed with HTTP ${response.status || 'unknown'}: ${details}`
      );
    }
    if (Array.isArray(payload.errors) && payload.errors.length > 0) {
      throw new LiveGraphResponseError(
        `Teamwork Graph query failed: ${payload.errors.map((error) => error.message || String(error)).join('; ')}`
      );
    }

    const connection = payload.data?.customQuery;
    if (!connection || !Array.isArray(connection.edges)) {
      throw new LiveGraphResponseError('Teamwork Graph response is missing the customQuery edge collection.');
    }
    allEdges.push(...connection.edges);
    if (!connection.pageInfo || typeof connection.pageInfo.hasNextPage !== 'boolean') {
      throw new LiveGraphResponseError('Teamwork Graph response is missing pagination metadata; refusing to assess a potentially partial result.');
    }
    finalPageInfo = connection.pageInfo;

    if (finalPageInfo.hasNextPage !== true) {
      return {
        ...payload,
        data: {
          ...payload.data,
          customQuery: { ...connection, edges: allEdges, pageInfo: finalPageInfo }
        }
      };
    }

    const nextCursor = finalPageInfo.endCursor;
    if (typeof nextCursor !== 'string' || !nextCursor.trim()) {
      throw new LiveGraphResponseError('Teamwork Graph indicated another page but did not return pageInfo.endCursor.');
    }
    if (seenCursors.has(nextCursor)) {
      throw new LiveGraphResponseError('Teamwork Graph pagination returned a repeated cursor; refusing an incomplete assessment.');
    }
    seenCursors.add(nextCursor);
    after = nextCursor;
  }

  throw new LiveGraphResponseError(`Teamwork Graph exceeded the ${MAX_TWG_PAGES}-page safety limit; the result is incomplete and cannot be assessed.`);
}

/**
 * Validate that the Jira issue exists and is visible to the current user
 * before running the persisted query. The registered Cypher contract
 * (docs/teamwork-graph/shipguard-issue-context.cypher) declares exactly one
 * parameter, $issueKey, and matches {key: $issueKey}; the queryParams sent
 * here must therefore be exactly { issueKey }. Sending an issueAri instead
 * would not bind to the documented query. The Jira lookup remains as a
 * fail-closed existence/visibility check (and cloudId validation) so a
 * missing or inaccessible issue errors clearly before graph execution.
 */
async function resolveIssueQueryParams(apiClient, issueKey, cloudId) {
  if (!apiClient?.asUser || typeof apiClient.asUser !== 'function') {
    throw new LiveGraphConfigurationError('Forge api.asUser() is unavailable while resolving the Jira issue.');
  }

  if (typeof cloudId !== 'string' || !/^[0-9a-f-]{36}$/i.test(cloudId)) {
    throw new LiveGraphConfigurationError('A valid Forge Jira cloudId is required to construct the issue ARI.');
  }

  let response;
  try {
    const jiraApi = apiClient.asUser();
    if (typeof jiraApi?.requestJira !== 'function') {
      throw new Error('Forge requestJira() is unavailable.');
    }
    response = await jiraApi.requestJira(
      route`/rest/api/3/issue/${issueKey}?fields=id`,
      { headers: { Accept: 'application/json' } }
    );
  } catch (error) {
    throw new LiveGraphResponseError(
      `Could not resolve Jira issue ${issueKey}: ${error?.message || String(error)}`
    );
  }

  if (!response || response.ok !== true) {
    throw new LiveGraphResponseError(
      `Jira issue lookup failed with HTTP ${response?.status || 'unknown'}.`
    );
  }

  let issue;
  try {
    issue = await response.json();
  } catch (error) {
    throw new LiveGraphResponseError(
      `Jira issue response could not be parsed: ${error?.message || String(error)}`
    );
  }

  const issueId = String(issue?.id ?? '');
  if (!/^[1-9]\d*$/.test(issueId)) {
    throw new LiveGraphResponseError('Jira issue lookup did not return a valid numeric issue ID.');
  }

  // Live registered query binds $issueAri (verified by live smoke error
  // 'Missing parameter issueAri' on 2026-12-18); send issueKey too so the
  // documented $issueKey contract also binds if the query is re-registered.
  return { issueKey, issueAri: `ari:cloud:jira:${cloudId}:issue/${issueId}` };
}

/**
 * Executes the pre-registered issue-context query as the current Forge user.
 * The key is intentionally configured outside source control.
 */
export async function fetchLiveIssueContext(issueKey, {
  apiClient = api,
  queryKey = process.env.SHIPGUARD_TWG_ISSUE_QUERY_KEY,
  cloudId
} = {}) {
  requireConfiguredQueryKey(queryKey, 'SHIPGUARD_TWG_ISSUE_QUERY_KEY');

  const queryParams = await resolveIssueQueryParams(apiClient, issueKey, cloudId);

  const payload = await executePersistedQuery({
    apiClient,
    query: ISSUE_CONTEXT_GRAPHQL,
    queryKey,
    queryParams,
    variableName: 'SHIPGUARD_TWG_ISSUE_QUERY_KEY'
  });

  const context = mapIssueContext(payload, issueKey);
  if (context.issue.key !== issueKey) {
    throw new LiveGraphResponseError(
      `The persisted Teamwork Graph query returned issue ${context.issue.key}, but ShipGuard requested ${issueKey}.`
    );
  }
  return context;
}

/**
 * Executes the separately registered release-membership query as the current
 * Forge user. It returns only the Jira work items actually selected by the
 * JiraVersion traversal; it never substitutes demo fixtures.
 */
export function buildJiraProjectAri(projectId, cloudId) {
  const id = String(projectId ?? '');
  if (!/^[1-9]\d*$/.test(id)) {
    throw new LiveGraphConfigurationError('A valid numeric Jira project ID is required for release membership lookup.');
  }
  if (typeof cloudId !== 'string' || !/^[0-9a-f-]{36}$/i.test(cloudId)) {
    throw new LiveGraphConfigurationError('A valid Forge Jira cloudId is required for project-scoped release lookup.');
  }
  return `ari:cloud:jira:${cloudId}:project/${id}`;
}

export async function resolveJiraProjectAri(projectKey, {
  apiClient = api,
  cloudId
} = {}) {
  const key = String(projectKey ?? '').trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9_]*$/.test(key)) {
    throw new LiveGraphConfigurationError('Enter a valid Jira project key for release assessment.');
  }
  if (!apiClient?.asUser || typeof apiClient.asUser !== 'function') {
    throw new LiveGraphConfigurationError('Forge api.asUser() is unavailable while resolving the Jira project.');
  }
  let response;
  try {
    response = await apiClient.asUser().requestJira(
      route`/rest/api/3/project/${key}`,
      { headers: { Accept: 'application/json' } }
    );
  } catch (error) {
    throw new LiveGraphResponseError(`Could not resolve Jira project ${key}: ${error?.message || String(error)}`);
  }
  if (!response || response.ok !== true) {
    throw new LiveGraphResponseError(`Jira project lookup failed with HTTP ${response?.status || 'unknown'}.`);
  }
  let project;
  try {
    project = await response.json();
  } catch (error) {
    throw new LiveGraphResponseError(`Jira project response could not be parsed: ${error?.message || String(error)}`);
  }
  if (String(project?.key || '').toUpperCase() !== key) {
    throw new LiveGraphResponseError(`Jira project lookup did not confirm project key ${key}.`);
  }
  return buildJiraProjectAri(project.id, cloudId);
}

export async function fetchLiveReleaseIssues(releaseVersion, {
  apiClient = api,
  queryKey = process.env.SHIPGUARD_TWG_RELEASE_QUERY_KEY,
  projectAri
} = {}) {
  if (typeof projectAri !== 'string' || !/^ari:cloud:jira:[0-9a-f-]{36}:project\/[1-9]\d*$/i.test(projectAri)) {
    throw new LiveGraphConfigurationError('A valid Jira project ARI is required for live release assessment.');
  }
  const payload = await executePersistedQuery({
    apiClient,
    query: RELEASE_ISSUES_GRAPHQL,
    queryKey,
    queryParams: { projectAri },
    variableName: 'SHIPGUARD_TWG_RELEASE_QUERY_KEY'
  });
  return mapReleaseIssues(payload, releaseVersion);
}
