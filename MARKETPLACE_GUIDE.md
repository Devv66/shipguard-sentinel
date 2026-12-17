# ShipGuard Sentinel — Marketplace status and safe next steps

## Current status: do not submit as a Marketplace app

ShipGuard currently uses the Teamwork Graph API, which is a Forge Preview capability. This source package has not yet completed owner-authenticated Forge deployment, clean-site installation-link validation, or Marketplace review.

Therefore this repository is **not** a Marketplace-published app and has **no** Marketplace review ticket, listing URL, or proven public Forge Distribution installation link.

Do not:

- select a Marketplace-published-app bonus category,
- paste a placeholder Marketplace ticket URL,
- claim production deployment,
- claim a public Forge installation link, or
- submit this exact Teamwork Graph build for Marketplace publication without checking the current Atlassian requirements.

## What can be proven now

- Public Apache-2.0 source code
- A local fixture-labelled demo
- Passing automated tests
- Forge manifest modules and development setup materials
- A persisted Teamwork Graph query contract ready to validate in a test organization

## Future Marketplace path — only after live validation

1. Register the app with the owner’s Forge account.
2. Validate the persisted Teamwork Graph query in an approved test organization.
3. Capture authenticated deployment, installation, and source-labelled live-query evidence.
4. Re-check the current Forge Preview, distribution, and Marketplace requirements.
5. If the current requirements permit a compliant Marketplace release, create a separately tested production-ready release candidate and complete Marketplace listing requirements.
6. Only then add a real listing or review-ticket URL to Devpost.

## Credential safety

Authenticate interactively in the owner’s browser or terminal. Never put an Atlassian API token, password, browser cookie, or Forge variable value into this repository, a video, an issue, or a chat.

## Official references

- Teamwork Graph limitations: https://developer.atlassian.com/platform/teamwork-graph/limitations-and-considerations/
- Forge distribution: https://developer.atlassian.com/platform/forge/distribute-your-apps/
