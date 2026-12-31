# DROPi Mobile — Test Registry

Cumulative record of all test lists generated per feature/update.
See `/docs/BLUEPRINT_TESTING_REQUIREMENTS.md` for the testing standard.

---

## M1 — Scope public review reads to the current Marketplace listing (#71)

- Isolated HTTP/MySQL verifies correct publication, requested and signed-in zones, no reviews for absent, pending, sold-out or ineligible merchant listings, and restoration when eligibility returns. A mismatched storefront review is omitted from both public responses and the authorized merchant product review list, which still shows the matching reviews. The existing concurrent removal test verifies the page and total use one snapshot.
- On the retained Android APK, reopen **Manage store → Manage Products → Product details → Recent Reviews** on the authorized fixture. Record authenticated physical results separately.

## M1 — Require readable titles in public Community Offer discovery (#364)

- MySQL verifies approved historical rows with empty, separator-only or invisible titles are excluded from the page, total, detail and public photo. A readable Romanian title with internal formatting restores discovery without editing the approval or audit.
- The food acknowledgement test checks that new acknowledgement is unavailable for an unreadable title and earlier receipts remain recoverable. On the retained Android APK, reopen **Shop → Marketplace → Community offers** for an authorized fixture. Record physical Android evidence separately.

## M1 — Verify recorded parcel measurements for catalogue modes (#71)

- Isolated HTTP/MySQL verifies that valid boundary measurements keep recorded catalogue modes. Excessive weight or size, missing measurements, zero sides and quoted numbers exclude drone and multimodal from catalogue cards and filtered totals. A nested legacy mode does not match the filter. Terrestrial selection and recovery still work.
- The focused catalogue regression checks that paginated delivery-mode results and totals use the same filter. On the retained Android APK, reopen **Marketplace** or **View store → Available products** for the authorized fixture. Record physical Android evidence separately.

## M1 — Verify recorded parcel measurements for public product badges (#71)

- Isolated HTTP/MySQL tests that a parcel on the existing catalogue limit can show recorded drone and multimodal badges. Increasing a measured side or the parcel weight beyond the limit, or removing the dimensions, suppresses both from eligible modes and keeps the terrestrial badge. The read preserves the saved badge rows; restoring valid measurements restores eligibility.
- On the retained Android APK, reopen **Marketplace → Product details → Eligible delivery modes** for an authorized isolated listing and record the result on a physical Android device separately.

## M1 — Check current merchant eligibility for internal storefronts (#71)

- Isolated HTTP/MySQL verifies that deactivation, role changes and leaving C1 hide the internal storefront from the public detail, catalogue and total. The external partner storefront remains visible in its zone, and restoring eligibility restores the internal profile without changing its stored status.
- The focused storefront regression verifies one read snapshot and the same filter for the page and count. On the retained Android APK, reopen **View store** for the isolated fixture and verify **Store unavailable in this zone** when access is revoked. Record physical Android acceptance separately.

## M1 — Apply current merchant eligibility to public Marketplace listings (#71)

- Isolated HTTP/MySQL verifies that deactivation, role changes and leaving C1 hide an approved product from catalogue pages, totals, details and direct guest photo reads. Moderator photo access and the saved listing remain available. Restoring eligibility restores public access.
- The focused catalogue test verifies that the page and total share the eligibility filter. On the retained Android APK, refresh **Shop → Marketplace** and revisit the product detail for the isolated listing. Record authenticated physical acceptance separately.

## M1 — Check the current merchant before placing a Marketplace order (#103)

- Isolated HTTP/MySQL verifies both checkout paths refuse a store when the owner is inactive, changes role or leaves C1. The cart attempt creates no receipt, order, stock change, decision audit or notice. An earlier saved order can still be recovered. The focused service test checks that refusal happens before catalogue locks or writes.
- On the retained Android APK, verify the existing **Order could not be placed** alert and retained cart in **Cart → Place order** with an isolated checkout. Record authenticated physical acceptance separately.

## M1 — Check current merchant eligibility at product approval (#71)

- The focused router test checks the merchant, store and product lock order and confirms there are no writes on refusal. Isolated HTTP/MySQL covers merchant deactivation, role and channel changes, retention of the pending product and its revision, no public listing or decision audit, and continued rejection and eligible approval.
- On the retained Android APK, verify the existing **Could not save decision** alert from **Admin → Product Moderation → Pending → Approve** with an isolated pending product. Record authenticated physical acceptance separately.

## M1 — Identify unreadable addresses in Live Tracking (#426)

- Isolated HTTP/MySQL verifies a missing Marketplace pickup and a missing B2B destination when the stored text has only invisible characters. The other stop preserves readable Romanian text and internal spacing. A nonparticipant still receives no stops.
- On the retained Android APK, verify the recorded address and the corresponding **Pickup not recorded** or **Destination not recorded** message in **Live Tracking → Delivery stops** for an isolated mission. Record authenticated physical acceptance separately.

## M1 — Require a visible Community Offer title (#364)

- Isolated MySQL covers both submission routes, no new offer, attachment, receipt or audit on refusal, a readable title with diacritics and preserved spacing, and recovery of a previously recorded submission. An older pending offer with an invisible-only title cannot be published, receives no approval receipt or decision audit, and remains eligible for rejection.
- On the retained Android APK, verify **Offer details rejected** in the seller form and **Moderation blocked** on approval of an isolated legacy pending offer. Record authenticated physical acceptance separately.

## M1 — Require visible text in saved addresses (#362)

- Isolated HTTP/MySQL refuses creation and edits with an invisible-only label or street and confirms the book is unchanged. Readable Romanian text retains internal spacing. Legacy entries can be read, recovered by exact retry, corrected and removed.
- On the retained Android APK, verify the existing **Save address** form keeps the draft after refusal and accepts a readable label and street. Record authenticated physical acceptance separately.

## M1 — Require a visible delivery address at Marketplace checkout (#103)

- Focused tests cover rejection before store or product reads on both checkout paths, and recovery of a legacy attempt with the same address. Isolated HTTP/MySQL verifies a field correction with no order, receipt, stock change, audit or notification. A readable multilingual address keeps its original formatting.
- On the retained Android APK, verify the existing **Order could not be placed** alert and retained cart on **Cart → Place order** with an isolated cart and an invisible-only address. Record physical Android evidence separately.

## M1 — Check the current seller zone before approving Community Offers (#364)

- The focused router test covers a blank or different seller zone before photo processing or decision writes. Isolated MySQL verifies that an offer in a previous zone stays pending and receives no public result, approval receipt or decision audit. The same zone with different case and spacing permits approval and exact retry.
- On the retained Android APK, verify the existing **Moderation blocked** alert in **Admin → Marketplace Overview → Review P2P Community Offers** with an isolated pending offer and a seller who has changed operating zones. Record physical Android evidence separately.

## M1 — Recheck seller access before approving Community Offers (#364)

- The focused router test checks the seller lock before the offer lock and verifies that a refusal skips photo processing and decision writes. Isolated MySQL covers seller deactivation, role change and channel change after submission. The offer stays pending, with no public listing, approval receipt or decision audit. The authorized moderator can still reject an offer from an inactive seller.
- On the retained Android APK, use **Admin → Marketplace Overview → Review P2P Community Offers** with an authorized reviewer and an isolated pending offer whose seller lost C1 access. Verify **Moderation blocked**, the pending state and the available rejection action. Record physical Android evidence separately.

## M1 — Verify the saved Community Offer gallery attachments (#364)

- The discovery test verifies the listing and seller association on each returned, bounded gallery path. Isolated MySQL covers an orphaned path, wrong seller, wrong listing and an invalid stored size. A valid attachment stays visible in a mixed gallery and supports the existing acknowledgement flow.
- When no matching attachment remains, public declarations are readable, a new acknowledgement is refused and an existing receipt remains recoverable. On the retained Android APK, compare **View offer details** for isolated offers with a mixed gallery and with no matching photos. Record physical Android evidence separately.

## M1 — Require visible text in Community Offer rejection reasons (#364)

- Isolated MySQL verifies rejection attempts with omitted, whitespace-only and invisible-only reasons. They leave the offer pending with no decision, receipt or audit. A visible multilingual reason is saved with the existing trimming and exact-retry behavior. An identical retry of a legacy decision with an invisible reason still confirms the original decision without another audit.
- On the retained Android APK, verify **Admin → Marketplace Overview → Review P2P Community Offers** with an authorized reviewer and an isolated pending offer. Check **Moderation blocked**, the retained reason input and the pending row. Then correct the reason and verify that the existing rejection produces one decision. Record physical Android evidence separately.

## M1 — Require readable food declarations for Community Offers (#364)

- Isolated MySQL verifies field-specific refusal through both submission paths, with no new offer, photo, receipt or creation audit. A legacy pending offer with an invisible allergen declaration stays pending and creates no approval receipt or decision audit.
- An older approved offer exposes its invalid field as missing, keeps the readable declarations and cannot receive a new buyer acknowledgement. Existing receipt recovery remains available.
- On the retained Android APK, verify **Shop → P2P → Community Offer → Submit for moderation**, **Admin → P2P moderation**, and **Shop → Marketplace → Community offers → View offer details → Food declarations** with isolated fixtures and authorized roles. Record physical Android evidence separately.

## M1 — Recover exact retries for older private parcels (#362)

- Isolated HTTP/MySQL simulates a saved parcel from before visible address text was required. The exact retry and separate receipt lookup return the original reference and status. Reusing the reference with different details returns a conflict. The saved row and its single creation audit stay intact.
- The existing private parcel validation regression covers both creation paths for new parcels. On the retained Android APK, verify the existing **Private parcel initiated** confirmation after an exact retry in an isolated legacy fixture. Record authenticated physical Android evidence separately.

## M1 — Reject visually empty private parcel fields (#362)

- Unit coverage distinguishes invisible-only input from text containing real address characters and Unicode formatting. Isolated HTTP/MySQL sends an invisible value for each required text field through both submission endpoints. Each rejection returns the expected correction and leaves no parcel, receipt or creation audit.
- On the retained Android APK, **Shop → P2P → Private parcel** displays the existing rejection alert with the field-specific message and keeps the draft open. Record physical Android evidence separately.

## M1 — Reject equivalent duplicate labels in Saved addresses (#362)

- Isolated HTTP/MySQL verifies that an equivalent decomposed label is rejected on create and rename, while labels that differ in accents remain distinct. The regression checks that rejected writes preserve the account's existing rows and GPS points, and that lost-response recovery still works.
- On the retained Android APK, use **Profile → Saved addresses** with an authorized test account. The existing duplicate-label feedback applies to equivalent spellings. Record physical Android evidence separately.

## M1 — Keep Community Offer expiry consistent with its stored deadline (#362)

- The unit test covers a fractional-second expiry and confirms that normalization never moves it forward.
- Isolated MySQL confirms that the saved offer and its submission audit record the same normalized instant. Existing database expiry, concurrency and rollback cases remain in the suite.
- A compatible Android build continues to choose a future date and show the saved deadline in **Shop → P2P → Community Offer**. Record physical Android evidence separately.

## M1 — Align food acknowledgement with the public gallery (#364)

- The disclosure unit test covers a legacy gallery with unsupported photo paths. Isolated MySQL confirms that the public details remain readable, the old revision cannot be used to save another receipt, and an earlier buyer receipt is recoverable.
- On the retained Android APK, compare **Food declarations** for approved synthetic food offers with and without a public gallery entry. The confirm action is available on an eligible offer with complete declarations. Record physical Android evidence separately.

## M1 — Validate the fields in public Community Offer food details (#364)

- The discovery contract checks the public response shape. The isolated MySQL regression checks that extra keys on a legacy record stay private, a valid disclosure keeps its revision, and incomplete records preserve valid fields while the acknowledgement remains unavailable.
- The MySQL test also checks that nonfood offers return no food declarations and that the public read leaves the stored declaration as-is.
- On the retained Android APK, compare **Food declarations** for a complete and an incomplete synthetic approved food offer. Record physical Android evidence separately.

## M1 — Check the current merchant before saving product edits (#71)

- Focused router coverage checks the shared account lock before reading or writing a product. In isolated MySQL, both draft measurements and rejected listing corrections are denied after deactivation, role changes or channel changes, with product rows and delivery badges unchanged.
- The HTTP lifecycle covers successful edits by an eligible owner, recalculation of delivery badges, suspended store denial and concurrent review submission. The saved product remains under its existing moderation rules.
- On the retained Android APK, open a draft or rejected item under **Product Details** with the existing authorized merchant QA role. Verify the form stays available on refusal, and verify that saving works after eligibility is restored. Record physical Android evidence separately.

## M1 — Check the current merchant before creating a draft (#71)

- Focused router coverage checks that a stale merchant session is rejected before the store read or draft insert. The existing blank-zone cases still check the store after a valid merchant read.
- The isolated MySQL scenario checks deactivation, role changes and channel changes on the admitted session. Each denial creates zero products and zero delivery badges. The HTTP regression checks that saving still works after restoring access and fixing the store zone.
- On the retained Android APK, use the authorized merchant QA role and an isolated storefront. Keep **Add New Product** open while test access changes, then check the alert and retained form with **Save as Draft** and **Submit for Review**. Restore access and confirm the draft saves. Record physical Android evidence separately.

## M1 — Check the current merchant before replacing or removing a draft photo (#71)

- Focused router coverage checks the account lock before any product or media write. The isolated MySQL scenario checks role, channel and active-state changes for both replacement and removal, verifies that the saved photo remains attached and readable after restoring access, and retests replacement and removal as the eligible merchant.
- On the retained Android APK, use an existing authorized merchant QA role and an isolated draft with a photo. Confirm the refusal from **Product photo**, then verify replacement and removal after restoring access. Record physical Android evidence separately.

## M1 — Recognize the same operating zone when recovering a checkout (#71)

- Focused checkout tests use an existing recorded order and its stored fingerprint. They compare case and spacing variations, a different zone and a diacritic difference. The isolated MySQL HTTP regression recovers the original receipt, distinguishes a changed delivery address and verifies that the retry does not add orders, stock changes, audit events or merchant notices.
- On the retained Android APK, use the existing authorized customer QA role and an isolated checkout fixture. Recover a saved order after a case-only cart zone change, check **Previous order confirmed → View order**, and verify the cart is cleared only when it matches the saved checkout. Record physical Android evidence separately.

## M1 — Check the current merchant before submitting a product for review (#71)

- Focused router tests check the shared account gate and the account-before-store-before-product lock order. Isolated MySQL verifies the draft, audit and moderator notice after changes to the merchant's role, channel or active state, then confirms one submission after access is restored.
- On the retained Android APK, use an existing authorized C1 test merchant and an isolated draft. Check **Submit for Review** after a role change and after restoring eligibility, and record physical acceptance separately.

## M1 — Check the current merchant before withdrawing a product (#71)

- The focused router test checks that the account is read under a shared lock before any product read or write. The isolated MySQL coverage checks role, channel and active-state changes, verifies that the public listing and audit remain intact, then verifies that the restored merchant can withdraw once and retry without a duplicate event.
- On the retained Android APK, use an existing authorized C1 merchant QA role and an isolated Marketplace product. Check the withdrawal result and the availability of the product in Marketplace, and record physical acceptance separately.

## M1 — Check the current account zone at Community Offer submission (#364)

- The focused router regressions check empty and whitespace-only values in both the current account context and the value read under the account lock. The isolated MySQL scenario checks both submission paths, the saved offer/photo/audit counts and recovery of a previously recorded receipt for the same personal account.
- On the retained Android APK, use an existing authorized C1 test role with an isolated Community Offer fixture. Clear the stored zone while a valid draft is open, confirm **Offer submission denied** and the preserved draft, and check a previously recorded receipt. Record physical Android evidence separately.

## M1 — Recover product creation when the store has no recorded zone (#71)

- Catalog availability tests check the targeted error after locking a store with an empty or whitespace-only zone and assert no insert. The isolated MySQL HTTP flow checks both legacy values, the absence of products and badge changes, and a successful draft with three badges after **Store Setup** repairs the zone.
- On the retained Android APK, use an existing authorized merchant QA role and a legacy store fixture. Complete **Add New Product**, try **Save as Draft** and **Submit for Review**, and verify the alert names **Store Setup**. Record draft and badge recovery after the isolated store is repaired. Keep physical evidence separate.

## M1 — Refresh and add products in the same cart zone (#71)

- Run `tests/marketplace-cart-zone.test.ts` against a saved cart with padding, nonbreaking spaces and different case. Verify adding and merging products from the same store and zone, and check that another store or a zone with different diacritics leaves the cart intact. The checkout screen contract checks the normalized refresh request and preserved quantities.
- On the compatible Android version, use a legacy cart in an isolated test zone. Add a second product from the same store, refresh prices and stock, and verify both quantities. Recheck a confirmed unavailable line and an interrupted refresh. Verify **Check previous order** remains available without placing a real order. Record physical acceptance separately.

## M1 — Read the original price in Community Offer details (#362)

- Run `tests/community-offer-pricing.test.ts` with the Marketplace screen contract. The detail screen reads the selected and confirmed offer, uses the same localized amount formatter as the catalogue card and presents the offer type for donations and free transfers.
- On the compatible Android version, open a fixed-price offer using an isolated fixture in **Shop → Marketplace → Community offers → View offer details**. Compare the amount and currency with the card, then verify the price stays hidden during a recheck. Open a donation and a free transfer and verify that each shows its type without a price. Record physical acceptance separately.

## M1 — Check and recover a Community Offer submission (#364, #103)

- In isolated MySQL, check the exact attempt before saving. Submit it concurrently, then check the saved ID and price, verify that the retry uses no additional offer slot, and confirm one photo and one creation audit for the attempt. Confirm that withdrawal changes the status returned by the receipt, the retry cannot reopen it, and anonymous, mismatched and phantom sessions cannot read it.
- On compatible Android, restart after a lost response and open **Shop → P2P → My community offers → Check previous submission**. Verify the recorded status, the unavailable and unconfirmed states, the edited draft and the same-device account boundary. Record physical acceptance separately.

## M1 — Check a saved Marketplace attempt from Cart (#172, #103)

- In isolated HTTP/MySQL, read a known attempt before and after commit and repeat the read after changing the catalogue. Assert absence before commit and the same order ID afterwards, with order, stock, creation audit and merchant notice counts unchanged. Deny anonymous, mismatched and phantom sessions.
- On compatible Android, restart after a lost response and use **Cart → Check previous order → View order** without entering the address. Check the no-confirmation and retry states, the cart and the same-device account boundary.

## M1 — Recover a committed Marketplace checkout (#172, #103)

- In isolated HTTP/MySQL, submit the same attempt concurrently and discard the first response. Read the saved order after a catalogue change. Assert one stock adjustment, creation audit and merchant notice. Try a mismatched account and edited address. A separate attempt must create a distinct order.
- On compatible Android, retry **Cart → Place order** after a lost response. Verify **View order**, a preserved edited cart and a deliberate new checkout separately. Record physical Android acceptance.

## M1 — Open an order from its Android Marketplace status push (#173)

- Verify the dispatch plan carries the intended account and role for customer and merchant status alerts, with actor exclusion and pilot notifications preserved. Test FCM string and Expo numeric fields, missing recipient and stale or malformed payloads.
- Simulate live and cold-start notification responses, replay, logout and account replacement. On an authorized Android device with existing QA roles, verify push receipt and the destination separately for warm and cold launch.

## M1 — Find a merchant's Marketplace orders in delivery (#103)

- In isolated HTTP/MySQL, page through the merchant's accepted, in-execution and fallback orders across tied timestamps. Verify isolation by merchant and viewer ID, rejection for a courier, and separation from the preparation queue and terminal history.
- On compatible Android, open **Store → Order Queue → In delivery**. Check status and details against the recorded order, retry a failed page and return to **Preparation**. Record physical Android acceptance separately.

## M1 — Refresh transport when reopening Marketplace order details (#425)

- On compatible Android, open **My Deliveries → Order details** as the customer and **Order Queue → In delivery → View order** as the merchant, using existing authorized accounts and an isolated order. Return to the list and reopen the same order within the cache freshness window. While the read runs, check **Checking transport assignment…**, with the previous vehicle and tracking link hidden. Confirm the current assignment or **Transport assignment unavailable** after success. Check read failure and retry. Record the exact build and physical result separately.

## M1 — Read Marketplace orders and their vehicle assignment together (#425)

- In isolated HTTP/MySQL, change a synthetic completed order's courier and vehicle together after the order row is read. Verify the in-flight **History** and **Order details** each show the earlier matching assignment. The next read must show the corrected assignment.
- Verify the existing list and details on an authorized phone. Record physical Android acceptance separately.

## M1 — Recover a recorded Community Offer approval (#364)

- In isolated MySQL, read a saved approval twice, compare its timestamp, and verify another reviewer, an expired offer and an undecided offer yield no receipt. Count the domain decision events.
- On compatible Android, interrupt the response to an isolated approval after it commits. Verify the app reloads the queue, reads the reviewer-scoped receipt and shows **Approval recorded** after one approval request. Record physical Android acceptance separately.

## M1 — Confirm a saved address edit on retry (#362)

- In isolated HTTP/MySQL, repeat a matching edit with the same earlier address snapshot. Verify both replies show the saved fields and only one update writes to the address table. Test a street change that clears GPS, a newer GPS point, a competing label and a removed address.
- On an authorized Android device with the snapshot-aware editor, open **Profile → Saved addresses → Edit**. Use an isolated address and verify the same edit can be confirmed after a lost response. Verify that a different newer edit still prompts a refresh.

## M1 — Open store management from the merchant order queue (#71)

- In isolated HTTP/MySQL, verify the existing merchant can read their store with and without the account scope, another account scope is denied, and a successful lookup without a store returns null. Verify a database-unavailable read returns an error.
- On an authorized Android build containing the change, open **Store → Manage store**, check access to **Store Setup**, products and **Customer Reviews**, then return to the order queue. Check retry after a failed read and the first-store entry separately.

## M1 — Clear optional Marketplace store details (#71)

- In isolated HTTP/MySQL, verify a merchant saves trimmed values, omitted fields are preserved and explicit null or whitespace clears the fields. Check the public storefront, approved product state and a previous order’s pickup snapshot.
- On an authorized Android build containing this change, open **Store → Store Setup**, clear **Contact Phone** or **Store Address**, tap **Save Changes** and reopen the form. Record physical Android acceptance separately.

## M1 — Show recorded Marketplace review totals with stable pages (#71)

- In isolated MySQL, verify newest-ID-first paging with tied timestamps and the full store summary on each page. Verify a separate owner's summary and refusal of a mismatched account request.
- On an authorized Android build containing this change, check **Store → Reviews**, the total, distribution, pagination and retry after a read failure. Record physical Android acceptance separately.

## M1 — Confirm a saved Community Offer rejection on retry (#364)

- In isolated MySQL, repeat and overlap rejections for the same offer and reviewer. Verify that only one decision audit exists, the original timestamp survives a retry, and the offer stays out of public discovery.
- Check that a different reviewer, reason or late approval receives a conflict. Record separate physical Android acceptance through **Admin → Marketplace Overview → Review P2P Community Offers**.

## M1 — Read Marketplace product details and badges together (#71)

- In isolated HTTP/MySQL, remove a catalogue mode and change the weight between the detail queries while the saved badge remains eligible. Verify that one response uses the earlier snapshot and that the later read reports the historical badge as ineligible. Check preservation of the saved badge, a recorded ineligible badge for an allowed mode and a legacy listing with no mode list.
- With isolated duplicate badges for one mode, verify the public detail returns one badge per mode. Check a backdated insert, a tie in calculation time, a separate eligible mode and preservation of the stored records.
- Check the weight and delivery badges in **Marketplace → Product details** on an authorized physical Android device separately.
- With a compatible Android bundle, reopen a product with saved eligible badges and check that a pending detail read hides them. Compare a confirmed result with badges, a confirmed result without badges, and an interrupted read that offers **Retry product**.

## M1 — Open the Marketplace store review directory (#71)

- In isolated MySQL, verify the pending filter and stable page order for two stores with the same timestamp, the projected row, and an empty closed list. Check the signed-out, merchant and mismatched-viewer responses.
- Verify **Admin → Marketplace Overview → Review Stores**, status filters and pages on an authorized physical Android build that includes the route.

## M1 — Save a new draft in the committed Marketplace store zone (#71)

- In isolated MySQL, commit a store move while the HTTP draft request waits for the store row. Verify one private draft in the committed zone.
- Submit the previous zone explicitly and verify that the request creates no additional draft.
- Verify **Store → Add New Product → Save as Draft** on an authorized physical Android device separately.

## M1 — Save a Marketplace store relocation with its catalogue (#71)

- Correct a blank legacy store zone using the existing **Save Changes** action. Isolated HTTP/MySQL verifies that the repaired zone reaches the draft and previously approved item, which returns to pending review and is absent from public detail. A repeat save preserves the moderation revision. The focused service cases cover an empty string and whitespace.
- In isolated HTTP/MySQL, fail an approved product write during a zone move and check rollback on the store, draft and approved listing. On retry, verify the new zone, pending review for the formerly approved item, unchanged draft status and one revision increment per listing. Repeating the same zone leaves the revision unchanged.
- Verify **Store → Store Setup → Save Changes** on an authorized physical Android device separately.

## M1 — Serialize first-store submissions from the same merchant (#71)

- In isolated HTTP/MySQL, send two simultaneous creation requests from one merchant. Check that the account owns one pending store, receives a conflict for the other request and can reopen the saved store. Check that a courier is refused.
- Verify **Store → Store Setup** on an authorized physical Android device separately.

## M1 — Require a reason to reject a Community Offer (#364)

- In isolated MySQL, a missing or blank rejection reason keeps the offer pending and adds no decision audit. A valid reason is trimmed and saved with the decision and the same audit text.
- Verify the existing rejection form in **Admin → Marketplace Overview → Review P2P Community Offers** on an authorized physical Android device separately.

## M1 — Explain checkout recovery for several currencies (#362, #103)

- In isolated HTTP/MySQL, send both compatible and stale-price Android requests against two recorded currencies. Both name an item per currency and offer recovery without creating orders, audit entries, stock changes or merchant notices. The single-currency stale-price regression still returns the price-change conflict.
- Verify the notice in **Cart → Place order** on an authorized physical Android device separately.

## M1 — Keep Marketplace decisions in authorized product views (#71)

- In isolated HTTP/MySQL, read an approved listing that retains decision metadata. Public product details and the store catalogue carry the saved price, stock and image without the private decision fields. Owner details and the moderation queue keep those fields.
- Check **Marketplace → Product details → View store** and the authorized product views on Android separately.

## M1 — Confirm an already recorded Marketplace delivery proof (#103)

- In isolated HTTP/MySQL, send matching simultaneous proof submissions from the assigned courier. Verify the same proof ID, a single completion event and audit, and one notice per participant. Verify changed evidence and a different role are refused.
- On authorized Android, verify **Mission Radar → Proof of Delivery → Record proof & complete delivery** confirms delivery after a retry. Record physical verification separately.

## M1 — Confirm an already recorded Marketplace pickup (#103)

- In isolated HTTP/MySQL, send simultaneous requests to start the same accepted order. Verify both acknowledge IN_EXECUTION, with one custody transfer, one transition audit and one notice per participant. A buyer, an expired courier verification and a retry after completion are refused.
- On authorized Android, verify **Mission Radar → Confirm pickup & start delivery** reloads the assigned card after a retry. Record physical verification separately.

## M1 — Confirm voluntary Marketplace acceptance on courier retry (#103)

- In isolated HTTP/MySQL, send concurrent voluntary accepts from the courier on a READY order. Verify both responses confirm the same assignment, with one custody event, one status audit and one notice per participant. Reject a different account and a late acceptance after execution starts.
- On authorized Android, verify the existing **Mission Radar → Accept Voluntarily** refreshes the available and assigned cards after retry. Record physical acceptance separately.

## M1 — Confirm Marketplace validation and preparation on merchant retry (#103)

- In isolated HTTP/MySQL, repeat concurrent merchant requests for VALIDATED and PREPARING. Check that each saved state has one customer notice and one audit event, that customer retries fail, and that PREPARING survives a late VALIDATED request.
- Check **Store → Order Queue → Validate Order** and **Start Preparation** on an authorized physical Android device separately.

## M1 — Confirm a Marketplace READY status on merchant retry (#103)

- Isolated HTTP/MySQL verifies a concurrent same-merchant retry acknowledges the stored READY state without a second change, audit or notice. The customer retry and the merchant retry after courier acceptance still fail.
- Check **Store → Order Queue → Mark as Ready (Colet)** on an authorized physical Android device separately.

## M1 — Confirm a Marketplace cancellation on customer retry (#103)

- Isolated HTTP/MySQL submits simultaneous cancellations as the customer and retries with a different reason. The stored cancellation has its original reason, one state transition and one merchant notice. The admin path keeps its existing response to a repeated cancellation.
- Verify the original and a retried cancellation in **My Deliveries → Order details** on an authorized physical Android device separately.

## M1 — Explain storefront changes at checkout (#71, #103)

- Isolated HTTP/MySQL verifies a suspended or external store prompts the customer to choose another store. A zone mismatch asks the customer to browse for their zone again. Rejected requests write no inventory, order, audit or merchant notice. The checkout regression then uses the restored store.
- Check **Cart → Place order** with an authorized synthetic cart on a physical Android device separately.

## M1 — Explain Marketplace availability changes at checkout (#71, #103)

- In the existing HTTP/MySQL checkout scenario, put an empty string and whitespace in the locked store or product zone. Checkout returns the corresponding **BAD_REQUEST** availability correction, leaves stock and order counts unchanged, and creates no order, audit or merchant notice. Restore the recorded zone and verify that the same synthetic cart can proceed. Record Android physical acceptance separately.
- Isolated HTTP/MySQL verifies a withdrawn or sold-out item receives a removal message. A lower positive quantity yields a correction message. Neither outcome writes inventory, an order, its audit or the merchant notice. The checkout regression then uses the restored fixture.
- Check **Cart → Place order** with an authorized synthetic cart on a physical Android device separately.

## M1 — Require a reason on manual Marketplace product rejection (#71)

- Isolated HTTP/MySQL verifies that blank or omitted rejection reasons preserve the status, revision and audit. A valid reason remains visible in the merchant's product details.
- Check the reason in **Admin → Product Moderation** and **Merchant → Products → Rejected** on an authorized physical Android device separately.

## M1 — Record a Marketplace submission with the review queue change (#71)

- In isolated HTTP/MySQL, remove the store zone, leave a whitespace-only product zone, and set a different product zone. A submission returns the operating-zone correction in each case and preserves the exact draft, review audit count and moderator notice count. Restore the matching zones and reuse the concurrent submission test to verify exactly one review record and notice. The focused service test checks the store lock is acquired before the product lock.
- Isolated HTTP/MySQL verifies a failed audit write preserves the draft and skips the moderator notice. Concurrent current and earlier requests produce one pending product, one submission event and one notification call.
- Check **Merchant → Products → Product Details → Submit for Review** and the moderation queue separately on an authorized physical Android device.

## M1 — Record a Marketplace withdrawal with the listing change (#71)

- Isolated HTTP/MySQL checks cross-store refusal, rollback on audit failure, an owner retry with one event, and separate public and merchant reads after withdrawal.
- Check **Merchant → Products → Product Details → Delete Product** on an authorized physical Android device separately.

## M1 — Require a pending Marketplace product at approval (#71)

- In isolated HTTP/MySQL, clear the stored zone on the store and then the pending product. For an empty string and whitespace, approval returns the operating-zone correction and preserves the pending product, its revision and the decision audit count. Restore both fixture zones and verify the same pending item can be approved exactly once.
- Isolated HTTP/MySQL verifies a draft stays private even when the approval request uses the older input shape. Concurrent approvals after submission record one decision and one audit event.
- Check the pending moderation queue and conflict feedback on an authorized physical Android device separately.

## M1 — Recover saved addresses with invalid historical coordinates (#362)

- Isolated HTTP/MySQL verifies a malformed point is omitted on read, the label and address remain readable, a valid replacement with zero latitude saves, and a stale removal cannot erase it.
- Check the saved address form and parcel address chooser separately on an authorized physical Android device.

## M1 — Validate historical private parcel GPS points (#362)

- Isolated HTTP/MySQL verifies that a string-valued or out-of-range coordinate pair is omitted from personal parcel history and that the other endpoint stays intact, including a valid zero coordinate.
- Check **Shop → P2P → My private parcels → View private addresses** on an authorized physical Android device separately.

## M1 — Require governed categories on public Community Offers (#364)

- Isolated MySQL verifies the public page, total, detail and photo for missing or unsupported stored categories and restores a governed category. HTTP tests verify seller and reviewer photo previews remain available.
- Record separate physical Android acceptance for **Marketplace → Community offers**.

## M1 — Read merchant products and their total consistently (#71)

- Isolated HTTP/MySQL changes a matching draft between the page read and its count. The current draft page keeps the original total and the next read shows the status change. Equal update timestamps use product IDs for stable pagination.
- Verify the filtered total after refreshing **Store → Manage Products** on an authorized physical Android device separately.

## M1 — Verify recorded shipping weights across Marketplace surfaces (#71)

- Isolated HTTP/MySQL checks zero and negative weight at approval, catalogue and detail reads, product photos, authorized previews and restoration. Price and currency requirements also apply to public photos.
- Verify catalogue eligibility and authorized photo previews on a physical Android device separately.

## M1 — Keep public Community Offer pages and counts consistent (#364)

- Isolated MySQL verifies that a withdrawal committed between the page and count reads appears on refresh. The first read retains its own page and total. Detail reads then exclude the withdrawn offer. Existing photo, expiry, fixed-price and food disclosure tests cover their respective boundaries.
- Verify catalogue refresh on an authorized physical Android device separately.

## M1 — Verify recorded Marketplace order totals (#362, #103)

- Isolated HTTP/MySQL checks zero and negative historical totals in customer and merchant order reads and both reports by currency. The completed orders remain countable. Valid totals and currency remain unchanged.
- Verify **History** and **Completed order totals** on an authorized physical Android device separately.

## M1 — Show recorded Marketplace participant names (#103)

- Isolated HTTP/MySQL checks profile names and blank-name fallbacks for customer and merchant order reads and courier cards. Android uses the existing label fields.
- Verify order and mission labels with authorized synthetic test records on a physical Android device separately.

## M1 — Load older customer and merchant Marketplace orders (#103, #172)

- Isolated HTTP/MySQL verifies same-second order IDs across pages, stable continuation when a new completion appears, and exclusion of unrelated and active orders. The existing first-page call still returns up to 100 orders.
- On compatible Android, scroll to **Load older orders** in **History**. Verify that a failed next page keeps the current rows and that **Retry older orders** loads the next page. Confirm customer and merchant account views independently.

## M1 — Verify the recorded Marketplace package weight at checkout (#103)

- Isolated HTTP/MySQL covers zero and negative legacy item weights, duplicate quantities that exceed the stored package range, rejection before writes, and the maximum representable stored package total. Positive line weights below the total field's precision are preserved without recording a zero package measurement.
- Verify checkout feedback and recorded order weight with an authorized account and synthetic inventory on physical Android separately.

## M1 — Check recorded prices when reading published Community Offers (#362, #364)

- Isolated MySQL verifies the zone page, count, offer detail and real photo route for approved rows with missing and zero amounts and blank or unsupported currencies. Restoration returns the exact valid price. The media and food acknowledgement suites verify authorized previews and absence of a new disclosure revision for an invalid priced offer.
- Verify public **Community offers** and authorized gallery previews on physical Android separately.

## M1 — Keep external partner products out of the C1 catalogue (#71, #175)

- Isolated HTTP/MySQL verifies storefront availability, rejection of external-store product creation, submission and approval, preservation of pending state and audit history, and public visibility across catalogue, detail and product photos. Owner and moderator media previews remain available. The same fixture exercises successful C1 moderation and discovery for the internal store.
- Verify **Marketplace** and **View store** with authorized synthetic inventory on physical Android separately.

## M1 — Limit public storefront reads to storefront information (#71)

- Isolated HTTP/MySQL verifies the exact public storefront fields in detail and directory reads, using a synthetic merchant store with private settings populated. Cross-zone and suspended storefronts remain unavailable. Production smoke uses read-only requests without real merchant data.
- Verify storefront branding, address, reputation and product navigation on an authorized physical Android device separately.

## M1 — Keep Marketplace order totals within stored precision (#362, #103)

- Isolated HTTP/MySQL verifies a total one cent above the order column limit returns a cart error without changing stock, order rows, order creation audits or merchant notices. The largest supported total is saved to the cent and is returned with its recorded currency by order details.
- Verify the checkout message with synthetic items and an authorized physical Android device separately.

## M1 — Enforce recorded commercial Marketplace prices (#71, #103)

- Isolated HTTP/MySQL covers legacy merchant edits, approval of pending products, public list and detail visibility, and checkout for stored zero prices and unsupported currencies. The invalid checkout leaves stock, order rows and notifications untouched. Restoring a supported price permits checkout.
- Verify catalogue visibility and checkout feedback for authorized synthetic products on physical Android separately.

## M1 — Keep Marketplace pickup tied to the saved order (#103)

- Isolated HTTP/MySQL checkout covers missing, whitespace-only and recorded shop addresses. Verify a missing pickup persists as null, the existing order API supplies an empty pickup field, the destination is retained and a recorded pickup survives a later storefront edit.
- Open the new synthetic orders for the customer and merchant on an authorized physical Android device and verify **Pickup from** independently.

## M1 — Retry unavailable Marketplace catalogue reads (#71, #103)

- Router tests distinguish database unavailability from a confirmed empty product page and an absent store. The Android screen contract checks targeted retries, independent Community Offer state and the successful-read gate for counts and empty states.
- On a compatible physical Android build, verify a successful empty catalogue, failed and paused reads, retries that recover, and an unavailable storefront separately.

## M1 — Keep Marketplace product pages and counts consistent (#103)

- In isolated HTTP/MySQL, read two eligible products tied by order count. Verify their order across pages and the store-scoped result. When a product sells out before the total is read, the first response retains the count for the page it returned. Verify the next refresh and an offset beyond the final row.
- Verify catalogue refresh on an authorized physical Android separately.

## M1 — Return from an unavailable Marketplace product page (#71)

- The Android screen contract verifies that a successful page response with an offset at or beyond its total replaces the page controls with **Back to first product page**. The first page and unavailable reads retain their own empty and retry states.
- On a compatible physical Android build, open page two of an authorized synthetic category or store. Reduce the eligible listings to one page and refresh. Use the return action and verify the same category or store opens at page one. Repeat for zero eligible listings and a failing catalogue request.

## M1 — Resolve public Marketplace categories consistently (#71)

- Isolated HTTP/MySQL verifies that an approved product with a padded historical category ID appears under the current category label. List results, filtered page totals and product detail agree. A diacritic lookalike and a label with different internal spacing stay out of public discovery. The saved category is unchanged.
- On the existing standalone Android APK, open the authorized synthetic catalogue in **Shop → Marketplace**, select the category and open the product. Check the same listing in **View store**. Record physical Android acceptance separately.

## M1 — Match public Marketplace currency codes to checkout (#362)

- Isolated HTTP/MySQL verifies a mixed-case stored currency appears as the standard code in public results and product detail. The returned price and code produce the same currency on the generated order line. The seller’s price and currency record are preserved and a changed price, changed currency, and mixed-currency cart retain their existing handling.
- On the existing standalone APK, open an authorized test listing from **Shop → Marketplace** and use **Cart → Refresh prices and stock**. Record physical acceptance separately.

## M1 — Keep Community Offer categories consistent with their photos (#364)

- Isolated MySQL verifies the first page, total, offer detail and HTTP photo for an approved offer with a padded historical category ID. Unknown, accented and Unicode case lookalikes stay outside public discovery and photo access. Keep the existing expiry, price and attachment checks.
- On the existing standalone APK, use an authorized test offer in **Shop → Marketplace → Community offers → View offer details**. Check the category and photo together, and record physical acceptance separately.

## M1 — Keep Community Offer type consistent with the recorded price (#362, #364)

- Isolated MySQL verifies the moderation correction for a donation or free transfer with a stored amount. Neither becomes approved or records an approval audit. For an older approved record with that inconsistency, public lists, counts, detail and HTTP photo omit the offer. Confirm that both free offer types remain available without a stored price and that fixed-price validation still applies.
- On the existing standalone APK, verify the moderator message with an authorized synthetic fixture and check valid free offers under **Shop → Marketplace → Community offers**. Record physical acceptance separately.

## M1 — Keep B2B order pages and counts consistent (#103)

- In isolated HTTP/MySQL, read two same-second orders across consecutive pages. Verify the newest ID first. When a status change commits before the total is read, the first response retains the page’s count. On the next refresh only the order still matching the filter remains, and a request beyond the last page retains its total.
- Verify the filtered refresh on an authorized physical Android separately.

## M1 — Check stored fixed prices before P2P approval (#362, #364)

- In isolated MySQL, reject approval for missing and zero amounts, and for blank and unsupported currency codes. Verify the offer stays pending without a public row or approval audit. Approve a fixture with EUR 12.35 and verify Marketplace returns the same decimal and code.
- Verify the blocked decision and the published valid price on authorized physical Android separately.

## M1 — Keep Live Tracking waiting for a measured point (#396)

- The isolated tracking stream test exercises Marketplace and B2B. With a coordinate absent, null or blank, the sample is neither saved nor published, and a reconnecting viewer still waits. A valid position containing numeric zeros is saved and broadcast.
- Check the waiting and position states on an authorized physical Android device separately.

## M1 — Check gallery evidence in the Community Offer approval transaction (#364)

- In isolated MySQL, withdraw the candidate’s attachment before the decision transaction starts. Verify that approval fails, the offer remains pending, no decision audit is written and discovery omits it. The same fixture verifies a successful approval when the attachment is restored.
- Verify the displayed approval error and pending listing from **Admin → Marketplace Overview → Review P2P Community Offers** on an authorized physical Android device separately.

## M1 — Keep B2B transport mode separate from assignment (#425)

- In isolated MySQL over HTTP, exercise both B2B assignment routes, with and without a recorded transport category. Check the stored preference, assignment evidence and unchanged transport mode in the merchant and courier reads. Physical Android acceptance remains open.

## M1 — Confirm the saved display currency for each request (#362)

- In isolated MySQL over HTTP, hold the first currency write open during a second save for the same synthetic customer. Verify both acknowledgements, a fresh read and an unchanged save. Record physical Android acceptance separately.

## M1 — Keep public Community Offer photos within the approved gallery (#364)

- Local HTTP covers an approved published photo, removal of its gallery reference, cache revalidation, access by the seller and moderator, and a mismatched attachment owner. The isolated MySQL moderation test checks the published photo and both restrictions through the actual HTTP route. Physical Android acceptance remains open.

## M1 — Report push transport configuration and test acceptance (#76, #114)

- In isolated MySQL over HTTP, verify System Monitoring follows the running push configuration and that non-admin sessions cannot read the stats or send a test. With synthetic registration and a mocked provider, exercise accepted and rejected requests. Check actual receipt on authorized Android separately.

## M1 — Apply the saved verification push preference (#76, #103)

- In isolated MySQL over HTTP, save the verification push preference, then verify the routine delivery decision with a mocked provider. Cover the default, disabled and re-enabled states and preserve the operational-verification suspension exception. Validate both review router call sites. Record actual push receipt on authorized Android separately.

## M1 — Apply saved in-app notification preferences (#76, #103)

- In isolated MySQL over HTTP, save the mission preference for the existing test courier, produce single and bulk notices, and verify only the opted-in recipients can find the new notices in the inbox. Verify older notices and the security exception remain, and that re-enabling the preference allows a later notice.

## M1 — Open Marketplace order details from Notifications (#103, #76)

- Verify the app resolves the recorded order ID into the existing detail route for the customer or merchant. Check malformed references, notices from other categories and unsupported roles. In isolated MySQL over HTTP, verify the recorded notification references the real synthetic order, its buyer can read the details and a separate account cannot. Record physical Android results and push receipt separately.

## M1 — Load older notifications in the shared inbox (#76, #103)

- In isolated MySQL over HTTP, verify continuation across equal timestamps, a new notification arriving between requests, ordering of an older timestamp with a larger ID, and accurate end-of-list detection. Verify account isolation and legacy offset compatibility. The Android source contract covers both entry points, the older-page action and retry without hiding existing notifications.

## M1 — Reconcile saved notification preferences (#76, #103)

- In isolated MySQL over HTTP, verify distinct concurrent first saves preserve both fields in a single row, requests without a viewer still work, and a different signed-in account cannot read or change the settings. Verify the default promotion preference and unchanged second account. The Android source contract covers confirmed switch values, retry and reconciliation after either save outcome. Record authenticated physical results and actual push receipt separately.

## M1 — Read and mark notifications for the signed-in account (#103, #76)

- In isolated MySQL over HTTP, verify ordering when timestamps tie, legacy and scoped reads, unread counts, single and bulk read actions, and rejection of an account mismatch. Verify that a different account's notification stays unread. The Android source contract covers both inbox entry points, scoped badge reads and retry state. Record authenticated physical results separately.

## M1 — Verify completed B2B deliveries in courier history (#103)

- In isolated MySQL over HTTP, verify the existing no-input history request and the account-scoped request return the same completed rows, the recorded 90-minute duration remains, a reversed interval has no duration and a legacy row with no completion timestamp retains its compatibility sort date. Verify the mismatched account request is rejected and a merchant sees no courier rows. The client contract covers retry, empty state and truthful completion evidence. Record physical Android acceptance separately.

## M1 — Show recorded stops in Marketplace order details (#103)

- In `mission-runtime-truthfulness-contract.test.ts`, verify each stop remains independent for an empty, whitespace or recorded value and both order-detail screens use the shared stop and package-weight formatters. On a compatible Android build, verify the same synthetic order with the registered customer and the merchant. Record authenticated physical Android acceptance separately.

## M1 — Read B2B mission details before a vehicle is assigned (#431)

- In `mission-runtime-truthfulness-contract.test.ts`, verify the shared weight label for positive, zero, negative and non-finite values. Verify that both **Mission Details** paths render the stored stops and package weight, while the path without vehicle authority has no acceptance or launch action. On a compatible Android build, verify positive and missing evidence with the existing assigned test courier and synthetic B2B missions. Record physical Android acceptance separately.

## M1 — Correct a rejected merchant listing (#71)

- In isolated MySQL over HTTP, verify original rejection details persist while editing, owner and active store checks, valid fixed-price correction in the original currency, photo replacement and privacy, unsuccessful recheck feedback, and one pending submission under concurrent retries. Verify no public visibility before a new moderation approval. On compatible Android, start from **Merchant → Products → Rejected**, save corrections, attach a photo and resubmit. Record authenticated physical results separately.

## M1 — Merchant draft photo and moderation preview (#71)

- In isolated MySQL over HTTP, verify merchant ownership and active store checks, unreadable image rejection, normalized WebP orientation and metadata removal, replacement and removal, private previews for the owner and moderator, and public visibility only in the approved active listing’s zone. Verify that cached photos cannot bypass the current listing state. On compatible Android, use **Merchant → Products → Draft → Add product photo**, reload the draft and follow the existing moderation flow with the authorized roles. Record physical Android separately.

## M1 — Edit parcel measurements from merchant draft details (#71)

- In isolated MySQL over HTTP, verify scoped draft edits, explicit removal of dimensions, refreshed delivery badges, rejection for suspended stores and stale draft status, and a concurrent edit and moderation submission. On compatible Android, open a merchant draft and verify decimal input, partial side validation, cancel, save and the refreshed catalogue checks. Record signed-in physical Android separately.

## M1 — Merchant product and delivery badge transaction (#71, #362)

- In isolated MySQL over HTTP, fail the last badge insert and verify the submitted draft is absent from the merchant catalogue. Retry after removing the fault and verify one draft with three badges. Fail the last badge update and verify the product and badges match their original values. Apply weight and size edits concurrently and verify the resulting measurements and all three delivery badges.

## M1 — Merchant catalogue reads and original currency (#71, #362)

- In isolated MySQL over HTTP, verify the existing merchant sees a pending PHP product under the pending filter and an empty approved filter. Reject a mismatched account scope and anonymous access. Verify that another signed-in merchant receives their own result and that the older request format still works. On compatible Android, switch filters, refresh, interrupt and resume the connection, and compare Recent Products with the saved product currency. Record physical Android acceptance separately.

## M1 — Merchant catalogue parcel measurements (#71)

- In isolated MySQL over HTTP, save a 2 kg parcel with three 30 cm sides. Verify the saved measurements and drone catalogue badge. Increase the saved weight by 0.01 g and verify that the drone badge becomes false. Reject zero or negative sides and weights outside the stored range. On compatible Android, enter the measurements, save a draft and reopen it in **Merchant → Products**. Confirm that empty measurements and each package-check outcome are distinguishable. Verify physical Android separately.

## M1 — Submit a saved merchant draft for review (#176, #362)

- In isolated MySQL over HTTP, save a PHP draft in the existing synthetic store. Reject submission for a different account and a suspended store. Resume with the active store and submit twice concurrently. Expect one pending decision, one conflict, one mocked notice and an unchanged amount and currency. Confirm the draft and the pending product are absent from public discovery.
- In Android, go to **Merchant → Products → New Product → Save Draft → View product**, then tap **Submit for Review**. Confirm that the same product shows the saved status. With an interrupted response, verify that the screen checks status before showing the draft action again. Record device and version separately.

## M1 — New merchant product price currency (#362)

- Check an authorized synthetic merchant and store in isolated MySQL. Create a draft in each supported currency and read back the exact amount, currency and draft state. Reject a crypto code, an amount requiring rounding and an amount outside the database range. Verify the earlier RON-labelled request and that another merchant cannot read these drafts. On compatible Android, check the selection and currency-change confirmation in **Merchant → Products → New Product**, then check the saved price in product details. Record the physical device separately.

## M1 — Mission Radar read and retry states (#103)

- Check the READY API with an unavailable database, a successful empty result, and a failure before enriching a successful retry. On compatible Android as an authorized test delivery partner, verify that each Mission Radar feed shows checking, unavailable with **Try again**, and a confirmed empty or populated result. The ready count appears only after a successful read. Verify that retrying one feed leaves the other feed usable. Record physical device evidence separately.

## M1 — C1 analyst completed order totals by recorded currency (#362)

- Use the existing isolated roles and orders. Check separate EUR and RON totals across merchants, exclusion of cancelled orders, and the count of orders without a valid single recorded currency or saved amount. Verify the old operations-summary request still succeeds. On compatible Android, open **Analytics → Completed order totals** as the authorized analyst and record physical acceptance separately.

## M1 — Merchant completed order totals by recorded currency (#362)

- With the existing isolated merchant, compare two currencies in completed Marketplace orders, an older order with no recorded currency, a cancelled order and a different merchant's order. Verify the portfolio reports two separate totals and counts the historical exclusion. The legacy request remains compatible. On compatible Android, open **Merchant Dashboard → Completed order totals** and record physical acceptance separately.

## M1 — Marketplace recorded order currency (#362, #103)

- With existing isolated roles, verify a mixed-currency cart creates no order and changes no stock or notices. Save a single-currency order, update the catalogue currency and check that detail and list APIs still return the saved original currency. A historical order without currency returns an unknown currency. On compatible Android, compare the total on **My Deliveries**, **Order details**, **Store → Order Queue** and **History**, and record physical acceptance separately.

## M1 — Marketplace price review in Cart (#103)

- With the existing isolated customer, send a stale price, then a different currency. Both requests return a conflict and leave orders, stock and merchant notices unchanged. Submit the current displayed price and currency and verify a single order. On a compatible Android build, verify **Prices updated** in **Cart** and a separate tap on **Place order**. Report the installed build and physical device separately.

## M1 — Marketplace checkout while a catalogue edit commits (#103)

- With the existing isolated customer, hold a product price and stock update in a separate MySQL transaction. Start checkout over HTTP, verify it is waiting on the product row, then commit the edit. The saved line and order total use the committed price and the stock reflects the one completed checkout. Repeat the existing concurrent cart and audit rollback checks. Record physical Android acceptance separately.

## M1 — Marketplace stock and order counts for overlapping carts (#103)

- Use the existing isolated customer. Place an order with two lines for the same product and verify one saved line, combined quantity and total price, exact stock consumption and one increment to the product's order count. Keep the existing rollback check. Submit two concurrent carts containing the same products in reverse order and verify that both orders save and both products' stock and counts reconcile. Record physical Android acceptance separately.

## M1 — Marketplace Mission Radar order on refresh (#103)

- Using the existing isolated courier, compare two READY orders with the same creation timestamp and an older order inserted later. The same-second rows keep their order on refresh and remain ahead of the older one. Compare two assigned orders with matching update timestamps, then record a later update and verify that assignment moves to the top. Record physical Android acceptance separately.

## M1 — Marketplace READY response after a notification lookup failure (#103)

- With the existing isolated merchant, customer and courier identities, simulate an unavailable courier lookup during the READY transition. Verify that HTTP returns READY with zero couriers notified, the saved state and single audit agree, and the courier can find the order in Mission Radar. Verify the failure does not create a courier notice. The ordinary READY and checkout-to-receipt scenarios still run. Record push and physical Android acceptance separately.

## M1 — Reopen Marketplace orders from customer History (#103)

- Check the Android navigation contract with completed and cancelled customer rows. **View order** must use the selected order ID and open the existing authenticated details. On the exact installed APK, reopen a completed synthetic order, verify the recorded proof, confirm receipt and reopen the same order to verify its saved confirmation. Separately record the result on an authorized physical Android phone.

## M1 — Confirm Marketplace receipt once per saved proof (#103)

- Use the existing disposable identities in `scripts/qa/registration.mysql.test.ts` to place one order, take it through READY, accept it and complete it with synthetic delivery proof. Submit two customer receipt confirmations concurrently. Require one new confirmation and one already-confirmed response. Check the courier proof and single customer attestation in the order trace and the completed order in customer history.

## M1 — Verify the Marketplace merchant-to-courier handoff (#103)

- Run the existing isolated merchant and courier scenario in `scripts/qa/registration.mysql.test.ts`. Check availability and the courier's in-app notifications during preparation, failed READY and successful READY retry. Require one notice and confirm that voluntary acceptance removes the order from the available list, adds it to the assigned list and records custody. This verifies HTTP and persistence with disposable data. Keep push delivery and physical Android acceptance separate.

## M1 — Open closed Marketplace orders from merchant History (#103)

- In isolated HTTP/MySQL, read completed and cancelled details as the owning merchant and deny an unrelated order. Verify the Android History action routes merchants to merchant details, customers to customer details and preserves the courier Mission History entry.
- On authorized Android, enter **History → View order → Verified History** on completed and cancelled orders, confirm the recorded items and return to History. Record physical verification separately.

## M1 — Show Verified History on merchant order details (#103)

- In isolated HTTP/MySQL, confirm the recorded timeline is returned to the owning merchant in database order and denied for an order owned by another merchant. The client contract checks account-scoped reads, refresh on transition and independent retry states.
- On authorized Android, open **Store → Order Queue → Order details → Verified History** and record the exact build and physical acceptance separately.

## M1 — Show stored Marketplace transitions in Verified History (#103)

- Check the recorded preparation-to-READY, fallback-to-completed and validation-to-cancelled pairs and the placement label. Missing or unknown status values must display **Order status changed**. On a compatible Android build, open **My Deliveries → Order details → Verified History** for an authorized synthetic order, refresh and check the recorded events in server order. Record physical Android acceptance separately.

## M1 — Keep Marketplace Verified History in transition order (#173)

- Use the existing isolated merchant on a single Marketplace order. Record validation and preparation, then fail and retry the READY audit. Put the three persisted transitions in the same second. Read the timeline twice and require READY, PREPARING and VALIDATED in that order. Check that the READY transition still produces one customer notice.

## M1 — Save Marketplace checkout with its audit record (#103)

- Use the existing synthetic customer in isolated MySQL. Force the creation audit to fail and check the checkout error, unchanged final stock and order counter, empty customer order list and absence of a merchant notice. Remove the failure and repeat the same checkout. Check one order, one stock decrement, the matching creation history and one merchant notice.

## M1 — Save Marketplace transitions with their audit record (#102)

- With the existing isolated merchant, force the READY audit to fail. Check the HTTP response, the retained preparation state, the empty order history and the absence of a READY notice. Remove the failure and send two concurrent READY submissions. Confirm one success, one stale transition rejection, one history entry and one customer notice.

## M1 — Scope Marketplace order reads to the current screen (#103)

- With the existing isolated MySQL accounts, place 100 newer orders outside the merchant queue and confirm that the older READY order still appears. Check merchant ownership, the legacy read, and the customer restriction on the merchant queue. Put 100 newer active orders ahead of the customer's finished orders and confirm that history still returns the completed and cancelled orders in the recorded sequence. Check that the Android screens select their matching reads.

## M1 — Keep same-second Marketplace orders in a stable sequence (#103)

- Use the existing synthetic customer in isolated MySQL. Read active deliveries and the list that includes finished orders. Verify newest ID first for the same creation second, chronological priority for an older row inserted later, and that completed and cancelled orders appear only in the inclusive result.

## M1 — Match B2B mission history to the recorded delivery outcome (#103)

- Read the completed history as the existing synthetic courier in isolated MySQL. Check that failed and cancelled rows and a delivery assigned to a different courier stay outside the completed list. Verify the recorded completion date after later updates, the date fallback for an older delivered row, and stable ordering within the same second.

## M1 — Order assigned B2B missions by their latest update (#431)

- Use the existing synthetic courier in the isolated MySQL HTTP test. Compare an assigned mission created earlier but updated more recently with a newer record and a same-second update. Change one mission to **En Route to Pickup** and verify that it appears first on refresh with the recorded status. The existing assignment removal and terminal-status checks still apply.
- Use the same isolated HTTP test to compare a padded stop with a stop containing only whitespace on assigned Marketplace and B2B cards. The padded address is displayed without its outer whitespace. The other stop is returned as an empty string so the existing Android **Active Deliveries** uses its **Unavailable** label. Check B2B mission details read the same values. Record the authenticated physical result separately.

## M1 — Show missing details on Marketplace READY cards (#103)

- Check the READY card with recorded weight and ETA, each unavailable separately, and both unavailable. Verify that blank stops have a pickup or destination label and that existing assignment and acceptance controls use the same flow. Record physical Android acceptance on the compatible standalone APK separately.

## Android delivery — Verify Play bundle prerequisites without a build (#275)

- The workflow contract checks that a trusted `main` change or a manual preflight can only run the prerequisite job. The signed build requires a manual build request, a valid transfer recipient and a fresh quota check before the EAS submission. The live prerequisite job confirms the current Expo Free Android usage, project and existing signer independently of an AAB or physical-device result.

## M1 — Show B2B mission addresses only to the assigned courier (#426)

- In the existing isolated HTTP/MySQL delivery scenario, check the courier's list and mission detail when assigned. Unassign the same delivery and check the empty list and unavailable detail. Restore the assignment and check that both reads again return the stored pickup and destination. Unit coverage also checks details for a delivery assigned to another courier.

## M1 — Stop B2B broadcasts when delivery is no longer in progress (#396)

- Check all recorded B2B delivery statuses on broadcaster authorization. Isolated MySQL verifies the existing heartbeat check before and after the same assigned delivery is marked delivered. The socket test covers notification to viewers and rejection of further telemetry after the connection closes. Read-only owner visibility remains a separate check.

## M1 — Check current customer eligibility when saving a private parcel (#362)

- In the existing HTTP/MySQL receipt scenario, set the current customer's persisted zone to an empty string and to whitespace. Confirm the same original parcel and receipt for the original reference. Both a new reference and a legacy creation request return **FORBIDDEN**. The parcel history and creation audit contain a single original request. The Android denial message leaves the draft visible. Record physical Android acceptance separately.
- Use the already-authorized customer snapshot in the isolated MySQL test, change its stored role before the save, and expect a forbidden result with no parcel or creation audit. Restore the stored customer role and verify the existing submission scenario. Unit coverage checks changes to role, channel, active status and operating zone after the initial authentication read.

## M1 — Save Community Offer withdrawal with its audit record (#364)

- Force the withdrawal audit to fail in isolated MySQL and verify that the approved offer remains in seller history and buyer discovery. Remove the failure and confirm twice concurrently, then retry. Check the closed seller status, removal from buyer discovery and one withdrawal audit. Keep the existing missing, foreign, rejected and legacy owner history regressions.

## M1 — Save Community Offer submission with its audit record (#364)

- Force the submission's audit write to fail in isolated MySQL. Check that the seller sees an error and that neither the listing nor its photos persist. Remove the failure and check concurrent submissions for the final active slot, including the saved media and a single audit with the policy version and acceptance time. The unit test also checks expiry while the audit is saving.

## M1 — Check Logistics Network on the installed Android APK (#468)

- Run the existing owner APK smoke test on Android 11. After the guest and Customer demo checks, open **Visual Demo Mode → Marketplace → Delivery Partner → Logistics**. Require the Logistics Network heading, the unavailable state and the absence of the old request, transfer and maintenance action labels. Use an existing downloadable stand-alone build. The visual demo check uses no server account. Track the physical-device result separately.

## M1 — Recheck the courier assignment during B2B Live Tracking (#426)

- Check the existing B2B courier assignment in isolated MySQL before reassignment, after reassignment, and after cancellation clears it. Verify at the WebSocket boundary that the assigned courier continues to broadcast, the next heartbeat closes the former courier's connection, and the viewer is told that the pilot disconnected. A failed lookup also closes the connection. A closed socket writes no new sample.

## M1 — Keep same-second private parcel requests in order (#362)

- Compare the owner's location-aware and legacy history for two distinct requests with the same creation timestamp and a third older request inserted later. Check that creation time still has priority, that IDs break ties newest first, and that location disclosure still follows the existing session rule.

## M1 — Recheck viewer access during Live Tracking (#396)

- Verify with isolated Marketplace and B2B deliveries that the viewer can watch while assigned and loses access after reassignment. The B2B owner retains access. Verify that both viewing sockets send the existing access error and remove the subscription on the next heartbeat after access changes. Session revocation remains checked first.

## M1 — Show unexpired offers first in the Community Offer moderation queue (#364)

- In isolated MySQL, compare older expired offers with unexpired offers and verify that expiry moves an offer down on the next read. Both groups retain stable oldest-first ordering. An expired offer remains available for review and rejection. The existing public discovery and seller-history ordering tests still apply.
- In the isolated moderation test, delay the approval audit until the offer expires. The moderator receives an expiry conflict, the queue still shows the pending offer, buyer discovery stays empty and the approval audit rolls back. The normal approval and rejection paths still record their decisions and audits together.

## M1 — Keep private parcel submission and its audit together (#362)

- In the isolated HTTP/MySQL test, force the creation audit to fail. The same account sees an error and an empty parcel history. Retry after removing the isolated failure and verify the parcel, the saved GPS point and the single creation audit with its existing minimized details. Continue to verify the existing generic audit omission and cancellation behavior.

## M1 — Recheck the Marketplace vehicle during a live broadcast (#425)

- Verify the current vehicle by order and signed-in pilot on the existing heartbeat. If the assignment disappears, its recorded vehicle type changes, or the lookup fails, close with the existing vehicle-assignment error. Verify that the recipient receives the disconnect event, the stopped socket writes no new sample, and a new viewer waits for the pilot. Verify that a persisted session is still checked first and subscriber heartbeats do not load the pilot vehicle.

## M1 — Confirm private parcel cancellation after a retry (#362)

- In the existing HTTP/MySQL account test, cancel the same isolated request concurrently, retry, and check one cancellation audit and the stored cancelled state with its original point. The unit suite also checks the owner-scoped fallback read, absent parcel, and conflict without a confirmed cancellation.

## M1 — Keep Community Offers in order when timestamps tie (#364)

- The isolated MySQL scenario checks two pages of approved Marketplace offers, seller history and the oldest-first moderation queue. Rows with equal timestamps use the listing ID in the same direction as the date. Earlier rows retain their chronological priority even when inserted later.
- On the current Android APK, compare **Marketplace → Community Offers**, **Shop → P2P → My community offers** and **Admin → Marketplace Overview → Review P2P Community Offers** with same-second synthetic listings. Record physical Android acceptance separately.

## M1 — Check stored item photos before Community Offer approval (#364)

- Compare stored item photos, external-only paths and missing photo rows. Approval checks each buyer-visible reference against its listing and seller. A failed gate writes neither a moderation decision nor a decision audit. Rejection and the compare-and-set approval/expiry guard remain covered. The disposable MySQL test verifies that another listing’s photo and a photo with the wrong owner cannot publish the candidate.

## M1 — Use recorded evidence for legacy Marketplace assigned vehicles (#425)

- In order list and detail responses, verify that optional vehicle fields match the recorded assignment and that the optional fallback field remains null. Compare older rows without authority and valid current or completed drone evidence. Check customer and merchant reads and the existing viewer boundary. Completed evidence requires a courier match. The MySQL fixture compares a completed leg for another courier with a matching leg on the same completed order.

## M1 — Enforce the active Community Offer limit on MySQL (#364)

- Two parallel submissions with two active offers must create exactly one pending offer and one associated photo and audit event. Closed and expired rows do not consume a slot. Closing an active offer allows the retained draft to be sent.
- On compatible Android, use an authorized synthetic seller and check the limit and draft retention from **Shop → P2P → Community offer**. Report physical-device results separately.

## M1 — Community Offer photo access after closure or expiry (#364)

- In the isolated HTTP test, load an approved photo. Both public successes and denials carry `private, no-store`. Recheck with the earlier ETag after the offer closes or expires. The public requester receives HTTP 401 and the authorized seller can still load the photo. The existing cases cover the reviewer and unrelated account.
- On physical Android, use authorized synthetic data to compare an approved Marketplace preview with its availability after closing the offer, then reopen the same photo as the seller from **My community offers**. Record physical results independently.

## M1 — Keep the B2B telemetry vehicle unavailable without assignment (#425)

- Check persisted, live and replayed B2B position samples with absent and reported vehicle types. Each sample keeps its position and reports the vehicle as unavailable. Marketplace continues to use the recorded vehicle from session authorization.
- On the existing Android APK, compare **VEHICLE** with **Delivery stops → Recorded transport** for an authorized synthetic B2B mission. Record physical Android acceptance separately.

## M1 — Prepare new Community Offer photos before saving (#364)

- Check the stored WebP bytes for orientation, photo order, matching lengths and removal of the synthetic EXIF marker. An unreadable additional image must prevent listing, media and domain audit writes. Existing currency and expiry transaction tests now submit a valid synthetic PNG.
- Check that the generic audit retains the action and actor without the photo payload for successful and failed submissions. On the existing Android APK, verify the indexed validation error and the new listing's photo order in moderation using approved synthetic fixtures. Record physical Android acceptance separately.

## M1 — Community Offer photo metadata in delivered previews (#364)

- The isolated HTTP test covers stored JPEG, PNG and WebP, embedded EXIF and XMP, visible rotation, PNG and WebP transparency, length checks and unreadable bytes. Check that the signed-out buyer receives only approved, unexpired photos. Verify pending previews for the seller and reviewer and the unrelated account rejection.
- In the signed-in Android flows, compare a synthetic rotated photo in **My community offers**, moderation and the approved buyer view. Verify primary and additional photo order. Record physical Android acceptance separately.

## M1 — Refresh recorded stops in Live Tracking (#426)

- Check that the refresh control appears only after a successful settled read and remains available when the read returns no stops. Existing failed and paused reads use the retry control. A pending recheck hides recorded details.
- On the compatible Android release, use an authorized synthetic mission in Marketplace and B2B. Open **Live Tracking → Delivery stops**, refresh the card, and record the result separately from telemetry and physical device acceptance.

## M1 — Explain saved address point changes before applying (#362)

- Check same, changed, missing and zero-valued point coordinates. Verify pickup and delivery receive only their own draft point, and replacement and removal messages describe the corresponding actions.
- On the compatible Android release, select accounts' authorized synthetic address data. Check both actions with a point attached to each draft endpoint. Verify the action and its consequence with TalkBack, and record physical acceptance separately.

## M1 — Confirm replacing a private parcel point with device GPS (#362)

- Check the existing point confirmation, the direct capture when there is no point, and the same-session and unchanged-endpoint guards. The foreground capture suite covers denial, cancellation, timeout, and watcher disposal.
- On the exact APK, use a synthetic parcel draft and an authorized Android customer. Compare **Keep attached point** with **Use current location instead**. Cancel, deny permission or navigate away during capture and verify the existing point survives. With a successful test capture, verify that only the selected endpoint changes. Record the phone proof separately.

## M1 — Consistent Marketplace assignments in Mission Radar (#425)

- The courier view and Active Deliveries share checks for a concrete vehicle type and a nonblank asset ID. Test fixtures use **Test vehicle**, and missing or incomplete assignments keep the pending or unavailable label. **Broadcast Position** in Mission Radar requires a visible concrete assignment and the existing in-execution status.
- On the compatible Android release as the authorized courier, compare an assigned synthetic order in **Mission Radar → My Marketplace Deliveries** and **Activ → C1 Marketplace**. Check **Marketplace — READY** with an existing QA fixture and an unassigned order. Record the phone check separately.

## M1 — Review the seller's recorded item condition (#364)

- The display contract uses the existing condition label on refreshed, owner-filtered history cards. Recognized values and the historical unavailable state use the same language as the buyer detail.
- On a compatible Android build with the existing authorized C1 seller, compare a saved condition and a historical unavailable condition. Refresh and verify that the label follows the current owner read. Record physical acceptance separately.

## M1 — Review seller food declarations from private offer history (#364)

- The display contract covers saved declarations, required missing details, optional and recorded dates, and the fresh owner-history gate. It keeps buyer acknowledgement and moderation fields out of the seller control.
- On a compatible Android build with the existing authorized C1 seller, use a synthetic prepared offer with complete declarations and a historical fixture with missing fields. Open and close the saved details in **My community offers**, refresh, and compare a nonfood offer. Record physical acceptance separately.

## M1 — Reuse both private parcel points together (#362)

- The parcel contract checks that pair reuse requires two valid recorded points, each endpoint keeps its own coordinates, and a valid single point is still reusable. It covers replacement, zero coordinates and invalid or missing points.
- In the same authorized Android test account, choose **Use both addresses and saved points** from **My private parcels**. Compare **Keep entered details** and **Apply both addresses and points**. Verify that the parcel stays in the draft and no request is submitted. Repeat with a record that has only one point and record physical acceptance separately.

## M1 — Confirm changes to a private parcel draft point (#362)

- The parcel contract checks an unchanged point, a different point with matching address text, adding a point to an empty field, text-only reuse and both-address reuse. The plan changes only the selected endpoints and requires confirmation for an existing point that would change.
- On a compatible Android build, use an existing authorized C1 customer and synthetic parcel history. Compare **Keep entered details** with **Replace details**, and repeat after opening the location prompt or refreshing history. Check the unaffected endpoint stays intact and record physical acceptance separately.

## M1 — Read assigned Marketplace deliveries and their vehicle together (#425)

- In isolated HTTP/MySQL, commit a synthetic Marketplace status and aircraft change between the order and delivery reads. Confirm the current **Active Deliveries** read retains the original pair and the next read returns the new pair. The customer cannot read assigned courier cards.
- On the same authorized Android APK, verify the existing **Active Deliveries** refresh as a courier. Record physical acceptance separately in #425.

## M1 — Marketplace vehicle on Active Deliveries cards (#425)

- Check an authorized synthetic Marketplace assignment with a known vehicle, a test fixture labeled **Test vehicle**, and a missing assignment labeled **Vehicle assignment unavailable**. Verify that a vehicle type without a vehicle ID remains unavailable and that neither the status nor a legacy delivery mode supplies a fallback. Check both feeds on the exact APK, then record role and device evidence separately.

## M1 — Active Deliveries freshness (#431)

- Use the authorized delivery partner and synthetic assignments. Navigate away and back and return from the background. While both feed responses are pending, verify that previous cards and the combined count are hidden. Release one successful feed and verify that it can render while the other is still checking.
- Check that a failed feed offers its own retry, that a confirmed empty feed does not imply the other is empty, and that **No Active Delivery** appears only after both confirm zero assignments. Verify pull-to-refresh, existing order and mission links and the physical device separately.

## M1 — Community Offer moderation requirements (#364)

- In the existing isolated MySQL moderation flow, a blank legacy zone keeps the approval pending without a decision audit. An older approved row with a blank zone is absent from both public list and detail, and its photo is private. Restoring its actual fixture zone makes it discoverable again. The isolated HTTP photo test checks that seller and moderator preview still works.

- On the seller's offer history, check **Pending review**, the transition to **Approved** or **Rejected**, and the recorded decision time. Return from the background while results are pending and verify that cached status and closure actions disappear until the read succeeds. Check that the retry works and the draft stays intact.
- On an approved offer, the buyer's details show its recorded item condition after a successful scoped read. Verify a known condition, an unavailable historical value and the absence of the condition when the offer is withdrawn.
- Open and close **Read Community Offer rules** on a synthetic draft. Verify that the policy is visible next to the explicit acknowledgement, that opening it does not check the box, and that toggling it after acknowledgement preserves that choice. Verify the expand/collapse announcement on an authorized physical Android.
- Check the seller's missing requirements, including valid expiry, fixed-price currency confirmation and the food declaration lengths. The draft must keep the moderation button disabled while any requirement is outstanding.
- A new draft must show no selected condition. Choose **Other**, change the category and verify the condition is cleared. Select **Prepared** for food and verify the required use-by information. Confirm TalkBack announces each radio choice and its selected state on an authorized device.
- On the compatible Android release, use an existing authorized C1 customer and a synthetic **Community offer** draft. Change the category and condition, confirm that only applicable requirements are displayed, and verify checkbox state with TalkBack. Record physical acceptance separately.

## M1 — Search the private saved address book (#362)

- With the saved-address picker open and a synthetic record selected, refresh an unchanged record and verify it can still be applied. Change the selected record's label, street or GPS point on another authorized session, or remove it, and refresh. The picker asks for a new selection and keeps the existing draft address and point. Confirm a fresh selection, with or without GPS, and check that the other endpoint is unchanged. Record physical Android acceptance separately.

- The parcel contract checks matching by label and street, case and diacritics, multiple words, no matches and original saved values. The client contract checks the personal viewer key and clearing selection after a query change.
- On the exact APK, use the existing authorized C1 customer and synthetic saved address entries. Search the pickup picker, select a match, change the query and confirm that the previous selection cannot be applied. Clear a no-match search and use one saved entry. Verify the delivery field stays intact. Repeat for the delivery picker. Record device and authenticated physical acceptance separately.

---

## M1 — Recorded times in B2B Orders (#425)

- The isolated HTTP MySQL suite checks null pickup and delivery times for a cancelled row and exact stored times for a completed row. It continues to check the legacy list input and scoped merchant account.
- The client contract checks that **Recorded delivery times** uses the saved pickup and delivery fields and labels missing values. Use the existing authorized C1 owner of the external test store on a compatible APK to check the expanded details of a cancelled synthetic row and a completed row. Compare both visible times against the fixture and record the device and outcome.

---

## M1 — Recorded B2B stops in Live Tracking (#426)

- The MySQL HTTP test also checks the scoped merchant list read, the older read contract, a second merchant and a Phantom session. The client contract checks the viewer key and the retry state. On the exact APK, use the authorized owner and a second existing merchant account. Check loss of connectivity, retry, an empty successful list and isolation when changing accounts.
- The isolated HTTP MySQL suite covers the signed-out response, exact viewer binding, assigned courier and store owner, unrelated merchant, Phantom, admin and C2 boundaries, reassignment, missing destination and completed status. The result contains only the two recorded addresses.
- The client contract reuses the Marketplace stop card for the B2B target and checks route focus, personal C1 session, target isolation, refresh and retry. It checks the **Open live tracking** action from the merchant's **B2B Orders**. For physical acceptance, open a synthetic in-progress B2B delivery with the existing authorized courier and the external store owner. Compare both stops before telemetry starts and after a refresh, then confirm the record becomes unavailable after authorized fixture completion.

---

## M1 — Recorded Marketplace transport in Live Tracking (#426)

- `tests/marketplace-order-transport.test.ts` exercises the tracking procedure for valid, missing, stopped and courier-mismatched legs and checks that only stops and mode leave the read.
- `tests/live-tracking-client-contract.test.ts` verifies that the named recorded mode shares the tracking card's fresh-read states and missing-mode behavior.
- On a compatible Android build, open **Live Tracking → Delivery stops** for authorized synthetic Marketplace orders with a current transport mode and with no eligible assignment. Compare the **Recorded transport** section and record physical acceptance separately.

## M1 — Recorded B2B transport in Live Tracking (#426)

- `tests/b2b-delivery-mode.test.ts` exercises the tracking procedure with saved modes and missing data, checks the merchant and courier query filters, and rejects mismatched personal sessions before a database read.
- `tests/live-tracking-client-contract.test.ts` verifies that the B2B mode uses the existing display helper and the tracking card's fresh-read states.
- On a compatible Android build, verify **Recorded transport** in **Live Tracking → Delivery stops** for assigned B2B fixtures with a saved mode and with no mode. Repeat as the authorized merchant and courier. Record physical acceptance separately.

## M1 — Reuse recorded private parcel points (#362)

- The C1/P2P contract checks explicit point reuse, the private owner read, confirmation scope and preservation of the untouched endpoint. Android can copy the saved point only with the address for that endpoint.
- On the exact APK, apply an existing authorized test request's pickup address and point. Confirm that the delivery draft stays intact. Repeat with address text only and verify that the pickup point is removed. Editing the pickup address also clears its point. Record physical Android acceptance separately.

## M1 — Submitted photos in seller offer history (#364)

- `tests/p2p-db-media-storage-contract.test.ts` covers the submitted photo order, download scope, uncached rendering and retry for a failed image.
- On the exact Android APK, expand a synthetic offer's photos in **Shop → P2P → My community offers**. Compare their order with the moderator's view. Retry an unavailable secondary photo and confirm its position stays the same. Return to the app and confirm that the previous photos are cleared while the current history loads.

## M1 — Primary photo in Community Offer moderation (#364)

- Review a synthetic listing with two saved photos as an authorized moderator. Verify the first is labeled **Primary photo** in the queue and full-size preview, while the second retains **Item photo 2**.
- Make the first image unreachable and retry it from the preview. Verify the second image keeps its number and the moderator's approval and rejection controls keep their existing behavior.

## M1 — Private parcel history recheck (#362)

- Return to the app with an isolated customer and verify that **My private parcels** rechecks the signed-in account. Test a delayed response, an unavailable read and a successful retry. Earlier records and their controls stay hidden while the read is unresolved. A saved cancellation is reflected by the fresh list.
- Open a cancellation or address-replacement prompt before the recheck. Verify it clears without sending a mutation and retains typed draft values. Repeat in authenticated physical Android acceptance using the exact installed version.

## M1 — Community Offer primary photo (#364)

- In an isolated seller draft, add multiple synthetic photos and promote a secondary photo. Confirm the request sends the promoted photo first while retaining the other photos in order. Verify removal promotes the next photo and that removing the last photo restores the existing submission requirement.
- On the exact Android APK, verify Gallery, Camera and picker cancellation with an authorized QA customer. Use an authorized synthetic listing to compare the submitted photo order in seller history and the moderation queue.

## M1 — Approved Community Offer details and seller photos (#364)

- In isolated MySQL, clear an approved food offer's operating zone after disclosure. The original zone's detail returns an empty result. A second buyer's stale save receives **NOT_FOUND**, with no receipt or domain audit. The original authorized buyer can still recover their saved receipt. The existing Android client offers **Check offer again**. Record physical Android acceptance separately.
- `tests/c1-checkout-p2p-contract.test.ts` checks the account and zone selection, fresh detail read, hide-on-refresh behavior, expiry, retry and food acknowledgement placement.
- `tests/p2p-db-media-storage-contract.test.ts` checks first-party photo URL filtering, deduplication, the photo count limit and the existing public media access conditions.
- On the exact installed Android build, open **Marketplace → Community offers → View offer details** using authorized approved food and nonfood fixtures. Verify the description and photos, then simulate an unavailable photo and recover with Retry. Verify food declarations and the existing receipt. Reopen a withdrawn or expired fixture and confirm its content is no longer shown. Record the device, account role and outcome.

---

## M1 — Consistent B2B mission list and details (#425)

- `tests/b2b-delivery-mode.test.ts` exercises both tRPC reads with synthetic B2B records. It verifies the recorded status and transport, the unchanged legacy status category, the missing concrete vehicle, and the difference between a preferred and a recorded mode. The same suite verifies that the Android list uses the recorded step and excludes unassigned candidates marked available in the API.
- On a compatible Android build, use authorized synthetic missions and the existing courier role to compare **Active Deliveries → B2B Logistics** with **Mission Details** at assigned, pickup and transit steps. Verify a missing vehicle leaves execution unavailable. Record the exact build and device in #425. The comparison uses read-only screens.

---

## M1 — GPS point on a saved account address (#362)

- The isolated HTTP MySQL suite covers round-trip normalization, input bounds, idempotent retry, conflicting points, legacy edits, explicit removal, owner export, Phantom denial, copying into a synthetic private parcel and account erasure.
- The foreground GPS tests cover denied permission, cancellation, timeout, backgrounding and watcher cleanup. The P2P contract checks that each chooser needs a separate confirmation and does not submit a request. The audit test verifies omission of the raw point.
- On the exact internal APK, use the authorized QA accounts and synthetic address text. Check capture with permission, reopening the saved entry, both reuse options, editing the copied text, removing the saved point and isolation when changing accounts. A synthetic draft can be checked without initiating a real parcel.

---

## M1 — Recorded Marketplace stops in Live Tracking (#426)

- `scripts/qa/registration.mysql.test.ts` uses the existing synthetic session fixtures and isolated MySQL to verify the two-field response, independent missing values, signed-out access, account mismatch, admin and Phantom denial, participant removal and the completed state.
- `tests/live-tracking-client-contract.test.ts` verifies that the address read stays separate from the GPS stream and that the app handles read errors, missing values and foreground refresh.
- For physical acceptance, use an existing authorized QA account and an active synthetic order. Open **Live Tracking** with telemetry off and check both stops. Return after a read failure or after the order ceases to be active. Check another existing QA account and confirm the first order's stops are unavailable. Record the exact APK, device and outcome in #426.

---

## M1 — Saved addresses for private parcels (#362)

- `scripts/qa/registration.mysql.test.ts` covers the isolated MySQL HTTP round-trip, idempotent concurrent adds, duplicate labels, edit/remove, owner and phantom boundaries, subject export and erasure.
- `tests/c1-checkout-p2p-contract.test.ts` and `tests/private-parcel-audit.test.ts` cover explicit selection, preservation of a separately editable parcel draft and exclusion of address inputs from generic audit logs.
- Physical Android acceptance is separate. Use synthetic address entries and the existing QA accounts to exercise **Profil → Saved addresses** and choosing each endpoint in **Shop → P2P → Private parcel**.

---

## M1 — Private parcel device location (#362)

- `tests/private-parcel-location.test.ts` covers denial, fresh position validation, cancellation, timeout, backgrounding and watcher cleanup using simulated device callbacks.
- The [account lifecycle integration](../scripts/qa/registration.mysql.test.ts) tests the new columns and ordinary HTTP registration/authentication, optional coordinate pairs, validation and rounding, ownership, private history and export, phantom filtering and public discovery with isolated MySQL.
- `tests/private-parcel-history.test.ts` and `tests/private-parcel-audit.test.ts` check the account-erasure lock and audit input omission.
- Physical Android acceptance is separate. Use the existing authorized accounts on the exact APK, and record permission denied/granted, position capture and removal, history readback and isolation.

---

## M1 — Account display currency (#362)

- `scripts/qa/registration.mysql.test.ts` covers explicit and omitted registration preferences, save and clear, persistence after new login, invalid currency, session/account mismatch and phantom denial over HTTP with isolated MySQL.
- `tests/fiat-currency.test.ts` covers the Philippine device-region suggestion, including locales with a script and without an explicit region. Suggestions never supply a saved value.
- Physical Android acceptance stays open. Use the existing QA accounts to change, reopen and clear a preference from **Profile → Display currency**, verify account isolation, and verify a synthetic offer keeps the seller’s original amount and currency.

---

## M1 — Tracking freshness and reconnect (#396, #426)

- `tests/live-tracking-client-contract.test.ts` covers the freshness deadline, delayed or repeated samples, session boundaries and retry behavior for the existing order and B2B tracking views.
- `tests/live-tracking-stream.test.ts` exercises the tracking message handlers with a synthetic broadcaster and subscriber. It verifies that a pending sample cannot be replayed and that late persistence cannot restore the live state after a disconnect.
- Physical acceptance remains open. Use an authorized synthetic mission with a controlled stream and verify Live Tracking changes from **LIVE** to **LAST KNOWN**, preserves the recorded timestamp and resumes only with fresh telemetry. Capture the build, role, device and outcome in #396.

---

## M1 — Community Offer expiry (#362)

- `tests/community-offer-expiry.test.ts` covers calendar alignment and leap day, strict future validation, Manila and Dublin DST, and wiring of the calendar and pre-mutation expiry check.
- `tests/community-offer-expiry-persistence.test.ts` exercises the transaction boundary during synthetic photo saves and verifies that a success audit only follows a committed, still-valid offer.
- `tests/community-offer-history.test.ts` verifies the owner-scoped closure, rejected-state conflict, and idempotent retry.
- `tests/p2p-policy.test.ts` covers the existing server expiry rule.
- Owner Android check pending. Open **Marketplace → P2P → Community offer → Offer expiry** to verify disabled past days, date changes and the local expiry display.

---

## Sprint E — B2B Logistic API (Retroactive)

### Tests for: API Key Management

#### Unit Tests (Server)
- [ ] `apiKey.generate` creates a key with SHA-256 hash stored in DB
- [ ] `apiKey.generate` returns the raw key only once (not stored)
- [ ] `apiKey.generate` enforces unique key prefix per store
- [ ] `apiKey.revoke` sets isActive=false and records revokedAt
- [ ] `apiKey.list` returns only keys belonging to the authenticated user's store
- [ ] `apiKey.list` never exposes the full key hash

#### Authorization Tests
- [ ] Only store owners can generate/revoke API keys
- [ ] Non-authenticated users get 401
- [ ] Users cannot access other stores' keys

#### Edge Cases
- [ ] Generating key when store doesn't exist returns error
- [ ] Revoking already-revoked key is idempotent
- [ ] Rate limit field validates range 10-1000

---

### Tests for: B2B Delivery Endpoints

#### Unit Tests (Server)
- [ ] `b2bDelivery.request` creates delivery with status "pending"
- [ ] `b2bDelivery.request` generates unique tracking code
- [ ] `b2bDelivery.getStatus` returns correct delivery by tracking code
- [ ] `b2bDelivery.cancel` only works for pending/assigned deliveries
- [ ] `b2bDelivery.cancel` fails for in_transit/delivered deliveries
- [ ] `b2bDelivery.estimate` calculates price based on distance and weight
- [ ] `b2bDelivery.list` paginates correctly with limit/offset

#### Integration Tests
- [ ] Creating a delivery triggers webhook to registered endpoints
- [ ] Cancelling a delivery triggers "delivery.cancelled" webhook event
- [ ] Status update fires webhook with correct payload and HMAC signature

#### Edge Cases
- [ ] Request with missing pickup address returns validation error
- [ ] Request with weight exceeding max returns appropriate error
- [ ] Concurrent delivery requests don't generate duplicate tracking codes

---

### Tests for: Webhook System

#### Unit Tests (Server)
- [ ] `webhook.register` creates endpoint with HMAC secret
- [ ] `webhook.register` validates URL format
- [ ] `webhook.test` sends test payload and records result
- [ ] `webhook.delete` removes endpoint and associated logs
- [ ] `webhook.logs` returns delivery attempts for the endpoint
- [ ] `webhook.retry` re-sends failed webhook with fresh signature

#### Integration Tests
- [ ] Webhook fires on delivery status change with correct event type
- [ ] HMAC-SHA256 signature in X-DROPi-Signature header is verifiable
- [ ] Failed webhook increments failureCount
- [ ] Webhook auto-deactivates after 10 consecutive failures
- [ ] Retry resets failureCount on success

#### Edge Cases
- [ ] Webhook to unreachable URL times out gracefully (5s)
- [ ] Webhook with invalid secret still logs the attempt
- [ ] Registering duplicate URL for same store returns error

---

### Tests for: REST API Gateway (/api/v1/)

#### Unit Tests (Server)
- [ ] `GET /api/v1/health` returns 200 with status "ok"
- [ ] `POST /api/v1/deliveries` creates delivery with valid API key
- [ ] `GET /api/v1/deliveries/:id` returns delivery details
- [ ] `GET /api/v1/deliveries/:id/track` returns tracking info
- [ ] `POST /api/v1/deliveries/:id/cancel` cancels pending delivery
- [ ] `POST /api/v1/estimate` returns price estimate
- [ ] `GET /api/v1/deliveries` lists deliveries with pagination

#### Authorization Tests
- [ ] Missing X-DROPi-API-Key header returns 401
- [ ] Invalid API key returns 401 with "Invalid API key" message
- [ ] Revoked API key returns 401
- [ ] Expired API key returns 401
- [ ] Rate-limited key returns 429 with retry-after header

#### Request Logging Tests
- [ ] Every API call creates entry in apiRequestLogs
- [ ] Log captures endpoint, method, statusCode, responseTimeMs
- [ ] Log captures request IP and user agent
- [ ] lastUsedAt on apiKey is updated on each call

---

## Sprint E+ — Analytics, Pilot Flow, Webhook Retry (Retroactive)

### Tests for: API Analytics

#### Unit Tests (Server)
- [ ] `apiAnalytics.summary` returns correct total request count
- [ ] `apiAnalytics.summary` calculates error rate (4xx+5xx / total)
- [ ] `apiAnalytics.summary` computes average response time
- [ ] `apiAnalytics.summary` returns daily breakdown for last 30 days
- [ ] `apiAnalytics.summary` identifies top endpoints by call count

#### Edge Cases
- [ ] Analytics with no data returns zeroes, not errors
- [ ] Analytics for store with no API keys returns empty summary

---

### Tests for: Pilot Status Update Flow

#### Unit Tests (Server)
- [ ] `pilotUpdateStatus` validates forward-only transitions
- [ ] `pilotUpdateStatus` rejects backward transitions (delivered→in_transit)
- [ ] `pilotUpdateStatus` triggers webhooks on status change
- [ ] `pilotUpdateStatus` notifies store owner on completion/failure

#### Authorization Tests
- [x] Only delivery_partner role can call pilotUpdateStatus — certified by `operational-safety-certification.test.ts`
- [x] Pilot can only update deliveries assigned to them — certified by `operational-safety-certification.test.ts`

#### Integration Tests
- [ ] Full flow: assigned→pickup_enroute→picked_up→in_transit→delivered
- [ ] Each transition fires correct webhook event
- [ ] Rating recalculation triggers on delivered/failed

---

## Pilot Selection System (Retroactive)

### Tests for: Rating Engine

#### Unit Tests
- [ ] `recalculateRating` computes weighted average correctly (40/25/25/10)
- [ ] `recalculateRating` clamps result between 0.00 and 5.00
- [ ] `recalculateRating` creates history entry with previous/new rating
- [ ] `ensurePilotProfile` creates profile if none exists
- [ ] `ensurePilotProfile` returns existing profile ID if already exists

#### Edge Cases
- [ ] Rating with 0 deliveries uses default values
- [ ] Rating with all perfect scores returns 5.00
- [ ] Rating with all failures returns minimum (not negative)

---

### Tests for: Automatic Selection (C1)

#### Unit Tests
- [ ] `getAutoSelectedPilot` returns highest-scoring available pilot
- [ ] Scoring formula: proximity 30% + rating 30% + completion 25% + rotation 15%
- [ ] Only available pilots (isAvailable=true) are considered
- [ ] Rotation factor penalizes recently-assigned pilots (last 24h)

#### Edge Cases
- [ ] No available pilots returns null/empty
- [ ] All pilots at same location — rating breaks tie
- [ ] Pilot with 0 deliveries gets neutral rotation score

---

### Tests for: Manual Selection (C2/C3)

#### Unit Tests
- [ ] `getEligiblePilotsForCOS` returns only pilots with rating >= 4.00
- [ ] `getEligiblePilotsForCOS` returns only cosEligible=true pilots
- [ ] `assignPilotManual` succeeds for eligible pilot
- [ ] `assignPilotManual` fails for pilot below rating threshold
- [ ] `assignPilotManual` creates audit log entry

#### Authorization Tests
- [ ] Only COS roles (operations_manager, fleet_manager, etc.) can access
- [ ] Marketplace roles (customer, delivery_partner) get 403
- [ ] Audit log records operator role and channel

---

### Tests for: Rating Recalculation Hooks

#### Unit Tests
- [ ] `onB2bDeliveryCompleted` increments totalDeliveries and recalculates
- [ ] `onB2bDeliveryFailed` increments totalFailed and recalculates
- [ ] `onCustomerReviewSubmitted` updates customerRating component
- [ ] `onIncidentReported` updates incidentRate component
- [ ] `periodicRatingRecalculation` processes all active pilots

#### Integration Tests
- [ ] Delivery completion in b2b-router triggers rating hook
- [ ] Rating change triggers COS eligibility re-evaluation
- [ ] Admin adjustment creates proper audit trail

---

### Tests for: Pilot Leaderboard Screen

#### Unit Tests (Server)
- [ ] `getLeaderboard` returns paginated results with correct limit/offset
- [ ] `getLeaderboard` filters by minDeliveries threshold correctly
- [ ] `getLeaderboard` returns rank starting from offset+1
- [ ] `getLeaderboard` returns empty array when no pilots exist
- [ ] `getLeaderboard` only includes active users (isActive=true)

#### Unit Tests (UI)
- [ ] Leaderboard screen renders without crash
- [ ] Zone filter buttons display all 5 zones + "All"
- [ ] Sort selector shows 4 options (Rating, Completion, Deliveries, On-Time)
- [ ] Rank badges show correct colors (gold #1, silver #2, bronze #3)
- [ ] COS eligibility badge appears only for eligible pilots
- [ ] Performance metrics display with correct formatting (%.1f)
- [ ] Empty state shows "No pilots found" message

#### Integration Tests
- [ ] Changing zone filter updates displayed pilots
- [ ] Changing sort order re-sorts the list correctly
- [ ] Pull-to-refresh triggers data refetch
- [ ] Loading state shows spinner during fetch

#### Edge Cases
- [ ] Handles null/undefined rating values gracefully (parseFloat fallback)
- [ ] Handles pilots with 0 deliveries
- [ ] Handles very long pilot names (text truncation)
- [ ] Handles network failure with error state

---

## Sprint 6A — Operational Safety Certification (2026-09-01)

### IMPL-001 — Delivery Partner unverified status (#158)
- [x] Delivery Partner registration persists `isVerified=false`
- [x] Delivery Partner remains active for onboarding while mission capability is gated
- [x] Registration response exposes `verificationRequired=true`
- [x] Delivery Partner dashboard exposes an explicit `Verification Required` state

### IMPL-002 — Mission authorization gates (#159)
- [x] Unverified Delivery Partner cannot set pilot availability
- [x] Verified non-delivery roles cannot set pilot availability
- [x] Verified non-delivery roles cannot write pilot GPS position
- [x] Unverified Delivery Partner cannot call `pilotUpdateStatus`
- [x] Verified non-delivery roles cannot call `pilotUpdateStatus`
- [x] A Delivery Partner cannot mutate a delivery already assigned to another pilot
- [x] Authorization/verification failures occur before mission DB mutation

### IMPL-003 — Operational-role admin approval gate (#160)
- [x] Operational-role registration persists `isActive=false`
- [x] Registration creates a pending role application
- [x] No session token is returned to an approval-pending operational account
- [x] Role-application review remains admin-only
- [x] Approval activates/verifies the account and applies requested role/channel

### IMPL-004 — Admin Approvals UI (#161)
- [x] Admin screen lists pending document verifications
- [x] Admin screen lists pending role applications
- [x] Admin screen calls governed review procedures for approve/reject actions
- [x] Rejection reason is carried through the review UI contract

### Certification automation
- [x] `tests/operational-safety-certification.test.ts` added as the executable regression suite
- [x] `.github/workflows/validate-operational-safety-pr.yml` added as the permanent pull-request gate
- [x] One-time patch workflow removed after successful test-backed commit

---

*Registry updated: 2026-09-01*

### Tests for: Logistics Network without live fleet data (#468)

#### Unit Tests
- [ ] The Logistics Network shows a clear unavailable state covering DronePorts, vehicle depots and transfer hubs.

#### Integration Tests
- [ ] The Logistics tab remains available to the existing roles configured for the route.

#### Edge Cases
- [ ] While the authoritative fleet registry is unavailable, the screen displays no sample station counts, inventory, availability or operational controls.

#### Manual Verification (QA)
- [ ] On Android, sign in with an operations role and open **Logistics**. Verify the unavailable message is readable and there are no station totals or request, transfer or maintenance buttons.

### Tests for: Community Offer original currency (#362)

- `tests/community-offer-pricing.test.ts` covers decimal entry, currency confirmation, exact stored amount formatting and the seller, moderator and Marketplace display contracts.
- `tests/p2p-currency-enforcement.test.ts` verifies that fixed-price calls lacking an eligible currency cannot open a write transaction and that the server acknowledges the same decimal amount and currency passed to persistence.
- [ ] Physical Android acceptance using an authorized synthetic listing and the existing roles. Compare the acknowledged original price, the seller history, the moderation queue and public discovery after eligible approval.

### Tests for: Marketplace order transport display (#425)

- `tests/marketplace-order-transport.test.ts` exercises both order reads with absent, blank and persisted drone evidence, tests the existing access boundary and guards the three order views against reading legacy fabricated values.
- The list and detail contract retains active drone evidence only for a matching courier and leg state, and covers courier reassignment, stopped legs, fallback, cancellation and completed historical evidence.
- The same suite verifies unavailable database reads separately from successful empty and missing results, and checks retry feedback wiring across Marketplace order lists and details.
- Customer order evidence checks cover a database outage, authorized empty results, missing orders, and access restrictions. The customer screen wiring is checked for independent history and evidence retries.
- [ ] Android acceptance with an authorized QA order. In **My Deliveries** and the customer or merchant order detail, an unassigned order shows **Transport assignment unavailable**.
