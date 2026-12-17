// ShipGuard persisted Teamwork Graph query — register this query in the
// Teamwork Graph Query Builder against the real Forge app before deploying.
// Parameter: issueKey (for example, DEMO-123)
//
// The query intentionally returns only evidence that ShipGuard's current
// scoring engine knows how to label. It does not claim CI, schema, or on-call
// facts that the returned graph columns do not actually prove.

MATCH (issue:JiraWorkItem {key: $issueKey})
OPTIONAL MATCH (issue)-[:jira_work_item_blocks_jira_work_item]->(blocker:JiraWorkItem)
OPTIONAL MATCH (issue)-[:jira_work_item_links_jira_work_item]->(linked:JiraWorkItem)
OPTIONAL MATCH (issue)-[:jira_work_item_links_jira_work_item_remote_link]->(context:JiraWorkItemRemoteLink)
RETURN issue,
       collect(DISTINCT blocker) AS blockers,
       collect(DISTINCT linked) AS linkedWorkItems,
       collect(DISTINCT context) AS contextLinks
