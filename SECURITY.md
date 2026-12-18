# Security

ShipGuard Sentinel is an Atlassian Forge app. This document states the
security posture that is implemented in this repository; it does not claim
certifications, audits, or live behaviour beyond what the README records as
verified.

## Least-privilege scopes

The Forge manifest requests eight scopes and no others:

- `read:jira-work` and `write:jira-work` (the write scope is used only to
  post an audit receipt comment after an explicit user action)
- Six read-only Teamwork Graph scopes: issue, project, version,
  issue-status, priority, and issue-remote-link

There is no external egress permission, no storage of personal data outside
Forge, and no outbound call to a third-party service. See `PRIVACY.md`.

## Fail-closed evidence handling

- Live mode never substitutes demo fixtures for missing, malformed, or
  unavailable live evidence.
- Invalid issue keys and release versions are rejected, never silently
  replaced with a default issue or release.
- An empty live release result is reported as `EVIDENCE_UNAVAILABLE`, not
  as a ready release.
- A receipt is reported as posted only after Jira confirms the write.
- Unsupported evidence (documentation freshness, downstream-service
  inventory, PR/CI state) is reported as unknown, never as a passing check.

## Input handling

- Jira issue keys are validated against a strict pattern before any API
  call, and untrusted input is not echoed back in error messages.
- Receipt summaries are length-bounded and stripped of control characters.
- Action payloads are not written to logs.
- The frontend renders tenant-supplied text with HTML escaping or
  `textContent`, never as raw markup.
- MCP batch requests are size-bounded; only `calculate_blast_radius` is
  dispatched live inside Forge, other methods return an explicit error.
- The local preview server binds to loopback only, rejects path traversal
  outside its static directory, bounds request bodies, sends no CORS
  headers, and labels all fixture data as demo data.

## Receipts

Receipt IDs are SHA-256 content digests over the issue key, summary,
timestamp, and a random nonce. They are audit-correlation identifiers, not
cryptographic signatures, and do not authenticate the poster.

## Secrets

No credentials, API tokens, query keys, or signed installation links are
stored in this repository. Teamwork Graph query keys are supplied through
Forge environment variables. Never commit a token, query key, or tenant
data; rotate any credential that has been exposed outside a secure channel.

## Reporting

Report a suspected vulnerability to the support contact listed in the
Devpost submission. Please do not test against tenants you do not own or
have explicit permission to test.
