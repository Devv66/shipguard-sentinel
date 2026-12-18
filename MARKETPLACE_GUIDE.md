# ShipGuard Sentinel — Marketplace status and safe next steps

## Current status: do not submit as a Marketplace app

ShipGuard uses the Teamwork Graph API, a Forge Preview capability. As of 2026-12-18 the app is deployed (development v5.1.0, production v2.2.0), live-verified on the test Jira site, and distributed to Codegeist judges through a verified Forge installation link recorded in the Devpost submission. It has not undergone Marketplace review.

This is **not** a Marketplace-published app and has **no** Marketplace review ticket or listing URL. The judge installation link is a Forge distribution link, not a Marketplace listing.

Do not:

- select a Marketplace-published-app bonus category,
- paste a placeholder Marketplace ticket URL,
- claim Marketplace publication, or
- submit this exact Teamwork Graph build for Marketplace publication without checking the current Atlassian requirements.

## What can be proven now

- Public Apache-2.0 source code
- Live Forge deployment (production v2.2.0) with live Teamwork Graph evidence (v2.4.0, KAN-1, 55/100)
- 42/42 automated tests, green GitHub Actions CI
- Public demo video (3:04) and submitted Devpost entry with verified judge installation link
- Rovo agent configured, not live-tested (Rovo not enabled on the test site)

## Future Marketplace path — only after live validation

1. Rotate/revoke exposed Atlassian tokens and retest (owner, pending).
2. Re-check current Forge Preview, distribution, and Marketplace requirements.
3. If requirements permit a compliant Marketplace release, complete Marketplace listing requirements with the production build.
4. Only then add a real listing or review-ticket URL to Devpost.

## Credential safety

Authenticate interactively in the owner’s browser or terminal. Never put an Atlassian API token, password, browser cookie, or Forge variable value into this repository, a video, an issue, or a chat.

## Official references

- Teamwork Graph limitations: https://developer.atlassian.com/platform/teamwork-graph/limitations-and-considerations/
- Forge distribution: https://developer.atlassian.com/platform/forge/distribute-your-apps/
