// ShipGuard project-scoped Teamwork Graph release-membership query.
// Register independently from shipguard-issue-context.cypher.
// Parameter: projectAri (ARI for the JiraSpace / project).
//
// JiraVersion.name is an object field, not a supported Cypher filter property.
// Traverse the selected Jira project to its versions, then return each version
// with each linked work item. The app matches the exact requested version name
// against the returned JiraVersion.name field; this prevents cross-project
// collisions and keeps membership rows pageable.

MATCH (space:JiraSpace {ari: $projectAri})
      -[:jira_space_has_jira_release_version]->(version:JiraVersion)
MATCH (version)-[:jira_version_links_jira_work_item]->(issue:JiraWorkItem)
RETURN version, issue
