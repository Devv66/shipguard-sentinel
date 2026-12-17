/**
 * Shared release-wide assessment orchestration.
 *
 * Release membership and each issue context have distinct persisted-query
 * contracts. This module keeps the Forge resolver, Rovo action, local preview,
 * and MCP implementation on the same evidence and empty-result semantics.
 */
import { calculateBlastRadius } from './blast_radius.js';
import { queryReleaseGraph } from './twg_graph.js';

const ISSUE_ASSESSMENT_CONCURRENCY = 4;
const MAX_RELEASE_ISSUES = 2500;

async function mapWithConcurrency(items, concurrency, mapper) {
  const results = new Array(items.length);
  let nextIndex = 0;
  let failure = null;
  async function worker() {
    while (!failure) {
      const index = nextIndex;
      nextIndex += 1;
      if (index >= items.length) return;
      try {
        results[index] = await mapper(items[index], index);
      } catch (error) {
        failure = error;
        return;
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => worker()));
  if (failure) throw failure;
  return results;
}

function issueGraphOptions(graphOptions) {
  if (graphOptions.mode !== 'live') return graphOptions;
  return {
    ...graphOptions,
    // Keep the two persisted-query keys explicit. Passing a release key to an
    // issue query would otherwise produce a confusing response-shape failure.
    queryKey: graphOptions.issueQueryKey
  };
}

/**
 * Assess every issue actually returned by the selected release query.
 *
 * An empty release membership response is deliberately NOT treated as a ready
 * release because Teamwork Graph empty responses can also result from withheld
 * scopes or end-user permission filtering. The returned state asks for review
 * rather than presenting a synthetic or optimistic verdict.
 */
export async function assessReleaseReadiness(rawVersion, graphOptions = {}) {
  const release = await queryReleaseGraph(rawVersion, graphOptions);

  if (release.totalIssues === 0) {
    return {
      ...release,
      avgScore: null,
      blockedCount: 0,
      totalTracked: 0,
      status: 'EVIDENCE_UNAVAILABLE',
      requiresReview: true,
      assessments: [],
      message: `No issue evidence was returned for release ${release.releaseVersion}. ShipGuard will not mark it READY without release membership evidence.`
    };
  }

  if (release.issues.length > MAX_RELEASE_ISSUES) {
    throw new Error(`Release contains more than ${MAX_RELEASE_ISSUES} issues; refusing an unbounded assessment.`);
  }

  // A small worker pool prevents burst throttling. Any failed issue assessment
  // rejects the entire release result; partial evidence is never summarized.
  const assessments = await mapWithConcurrency(
    release.issues,
    ISSUE_ASSESSMENT_CONCURRENCY,
    (issue) => calculateBlastRadius(issue.key, issueGraphOptions(graphOptions))
  );
  const avgScore = Math.round(
    assessments.reduce((accumulator, assessment) => accumulator + assessment.score, 0) / assessments.length
  );
  const blockedCount = assessments.filter((assessment) => assessment.status === 'RELEASE_BLOCKED').length;
  const cautionCount = assessments.filter((assessment) => assessment.status === 'CAUTION_REQUIRED').length;
  const incompleteCount = assessments.filter((assessment) => assessment.status === 'EVIDENCE_UNAVAILABLE' || assessment.status === 'EVIDENCE_INCOMPLETE').length;

  return {
    ...release,
    avgScore,
    blockedCount,
    totalTracked: assessments.length,
    cautionCount,
    incompleteCount,
    status: blockedCount > 0 ? 'BLOCKED' : (cautionCount > 0 || incompleteCount > 0 ? 'CAUTION_REQUIRED' : 'READY'),
    requiresReview: blockedCount > 0 || cautionCount > 0 || incompleteCount > 0,
    assessments
  };
}
