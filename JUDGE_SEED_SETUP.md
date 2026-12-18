# Judge seed-data setup (clean Jira site)

ShipGuard assesses a Jira fixVersion through Teamwork Graph. On an empty
site there is nothing to assess, so create this minimal data first
(about five minutes, no credentials or configuration needed in the app):

1. Install ShipGuard from the Devpost installation link and approve the
   requested scopes.
2. Create a software project (any key, for example `KAN`).
3. In the project, create a release/version named exactly `v2.4.0`
   (Project settings -> Versions, or the Releases page).
4. Create at least one issue and set its Fix version to `v2.4.0`.
   For a richer result, create two or three issues, link one issue to
   another (for example "blocks"), and leave one issue without a
   documentation/context link so the missing-evidence receipt appears.
5. Open the ShipGuard project page, enter `v2.4.0` exactly, and run the
   assessment. Expect a deterministic score from 5 to 100, a verdict,
   evidence receipts, and a remediation checklist.
6. Open any assessed issue to see the same result in the issue panel.
7. Optional: post the assessment receipt back to Jira from the app and
   confirm the audit comment appears on the issue.

Notes:
- The app is free of charge and needs no API keys or configuration;
  Teamwork Graph query keys are set by the vendor in production.
- If the version name does not match exactly, or the version has no
  issues, the app fails closed and reports missing evidence instead of
  inventing a score. That is intended behaviour.
- Rovo agent/actions are configured in the manifest but were not
  live-tested because Rovo is not enabled on the vendor test site.
