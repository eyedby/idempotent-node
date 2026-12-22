# IDEMPOTENT Architecture Principles

Status: Design baseline
Date: 2026-12-18

## Privacy
- NODE must never become a signpost.
- Use opaque, operation-neutral acknowledgment IDs.
- Separate identity, activity and financial settlement.
- Publish approved outputs, not private activity histories.

## Authority
- Default deny.
- Authentication is not consent.
- Governance cannot override individual consent.
- Financial contributions do not purchase voting authority.

## Economics
- Reward participation without purchasing allegiance.
- No lottery-based rewards.
- No unfunded reward promises.
- No settlement without verified entitlement.
- No duplicate disbursement.

## Naming
- Name the undertaking, not the participant.
- Resolve destinations at the point of delivery.
- Default to non-renewal of temporary names.
- Preserve authoritative archival references.

## Development
- Open-source and replaceable infrastructure.
- Verify functionality before enabling applets.
- Distinguish proposed designs from tested capabilities.
- Maintain recoverable Git checkpoints.

## Modularity and Independence
- Support all, none or selected applet installations.
- Maintain a shared, independently deployable NODE core.
- Declare and verify applet dependencies.
- Isolate applet permissions and data access.
- Support independently developed applets through an SDK.
- Support independent and proprietary implementations.
- Require no mandatory KeepAIon hosting or account.
- Require no mandatory GitHub or Protocol.Land service.
- Support independent applet upgrades and testing.
- Distinguish software licensing from Charter compliance.
- Preserve reproducible and portable installations.
