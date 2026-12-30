# Community Offer food acknowledgement — #364

## Scope and authority

This implements the owner's consumer-side extension in [#364](https://github.com/caliofmarian-ai/dropi-mobile/issues/364#issuecomment-5552146918). A customer can record that they read the seller's ingredients, allergens, storage instructions and applicable use-by information in the existing Marketplace food panel.

The acknowledgement is a reading receipt under DROPi product policy. It is separate from the seller's posting attestation. It does not certify food safety, waive rights, reserve an offer, transfer ownership, create an order, charge money or authorize delivery. The governed acquisition path remains open in #364 and subject to `canonical/LEGAL_COMPLIANCE_SOURCE_OF_TRUTH.md`.

## Version and content binding

`shared/community-food-acknowledgement.ts` owns the acknowledgement wording and its independent version. `server/community-food-acknowledgement.ts` builds the persisted snapshot from the current listing, normalizing the displayed food text in the same way as the panel. Its SHA-256 revision includes the offer context, seller policy/version, attestation time and internal seller identity.

The public Community Offer response adds only `foodDisclosureRevision`. It does not disclose the seller's account ID, private attestation record or buyer receipts. Incomplete, unavailable and nonfood offers have no eligible disclosure revision. To publish a revision and accept a new acknowledgement, the existing public gallery filter must accept at least one stored photo path. A buyer can still recover an earlier receipt if the gallery later becomes ineligible.

The client submits the revision it displayed, the acknowledgement version, an explicit `true`, and its account/zone context. It never submits authoritative food text or an acknowledgement time.

## Protected write and recovery

`p2p.acknowledgeCommunityFood` requires an active persisted C1 customer in the same operating zone and a currently approved, unexpired, complete food offer belonging to another user. It also requires positive evidence of a current normal personal session. Demo, Phantom, AI and unknown session attribution cannot assert that a customer personally read the declarations.

The transaction locks the buyer and listing, reconstructs the disclosure revision and rejects a mismatch. A unique buyer/listing/policy/revision key prevents duplicate receipts. The receipt and required domain audit event commit together; an audit failure rolls back the receipt. The transaction rechecks the offer expiry and session validity before commit.

`p2p.myCommunityFoodAcknowledgement` is scoped to the signed-in buyer and exact requested revision. It can recover a saved receipt after the listing closes or expires. A recovered receipt is evidence of that earlier acknowledgement and does not grant current availability. Matching policy/revision strings are rechecked case-sensitively after the SQL read.

## Client behavior

The existing panel continues to recheck the selected offer on open and foreground return and hides cached declarations during that check. The acknowledgement component belongs to one account, zone, listing and disclosure revision.

- The checkbox begins unchecked and Save is disabled until the customer selects it.
- The client shows a saved timestamp only after a server acknowledgement or an authoritative private receipt read.
- A failed response triggers a receipt check; it does not automatically send a second mutation.
- A changed disclosure or access rejection asks the customer to check the offer again.
- Closing the panel, changing context or refreshing declarations clears unfinished local confirmation state. Late responses cannot update a different session.
- A saved receipt appears again when the same customer reopens the unchanged disclosure.

## Persistence, privacy and rollout

Migration `0025_community_food_acknowledgements` adds one table, its duplicate-prevention index and a foreign key to the source listing. It does not change the listing lifecycle or existing seller records. Apply the committed migration before serving the new receipt endpoints. Existing clients can ignore the additional public response field.

The subject export includes only the requesting buyer's receipts. Account erasure deletes the erased buyer's receipts and snapshots of an erased seller's listings. Listing deletion also cascades to its receipts. The erasure transaction uses the same user-before-listing lock order as acknowledgement writes and reads the subject's audit rows after the user lock. Existing audit pseudonymization remains in force. This feature collects no allergy profile, health information or buyer free text, and introduces no new statutory retention claim.

The complete `0025` Drizzle snapshot also captures the already-committed schema changes in migrations `0022` through `0024`; those migrations had not added corresponding snapshots. The new SQL migration changes only the acknowledgement table and its constraints.

## Verification

The normal repository suite includes `tests/community-food-acknowledgement.test.ts` for disclosure identity, public-field privacy, explicit confirmation, role/zone restrictions and personal-session evidence.

The isolated MariaDB regressions are:

- `scripts/qa/community-food-acknowledgement.mysql.test.ts`: concurrent duplicate requests, one durable domain audit, buyer isolation, recovery after closure, changed disclosures, persisted account changes, invalid offers, audit rollback, expiry during a delayed write and concurrent withdrawal.
- `scripts/qa/community-food-privacy.mysql.test.ts`: real acknowledgement writes, private export, buyer erasure, seller erasure and preservation of unrelated records.

Both SQL scripts require a loopback QA database. They accept the local endpoint `127.0.0.1:33437/dropi_food_ack_qa` or the disposable MySQL service schema `dropi_privacy_qa` in the Privacy rights reporting workflow. The workflow runs them serially because the failure-injection test temporarily adds a check constraint to the audit table.

Android acceptance uses an existing authorized human customer and an approved synthetic food offer: open Marketplace → Community offers → View offer details, read the Food declarations section, select the acknowledgement and save. Reopen the panel to verify the server timestamp, then test an interrupted response and a changed or expired fixture. Record the exact APK/runtime and device separately. Source, browser and emulator checks do not establish physical-device acceptance.
