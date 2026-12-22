Warning: truncated output (original token count: 76565)
Total output lines: 2525

# DROPi — Session Handover (Stare Activă)

## 2026-12-22 — Restrict owner APK builds to the requested main revision (#275)

The standalone Android APK workflow starts the build job only for a manual request on `main`. It verifies that checkout matches the exact GitHub event commit before dependency installation. This aligns the producer with the Android 11 and 16 KB verification jobs, which use successful owner APK builds from `main`.

## 2026-12-22 — Verify artifact capacity before building or delivering the signed AAB (#275)

The signed Android App Bundle workflow checks the existing 2 GiB GitHub artifact ceiling before requesting an Expo build and again before uploading the encrypted bundle. The initial reserve uses the larger of 56 MiB and the biggest retained bundle archive. Upload also checks the actual encrypted delivery size plus ZIP overhead. Expo quota, signer, transfer-recipient and verification gates still apply.

## 2026-12-22 — Verify new owner APKs on the 16 KB emulator automatically (#275)

The existing owner APK verification runs Android 11 and Android 16 with 16 KB pages when a standalone owner APK build succeeds on main. Both profiles validate and install the same producer artifact. Android 16 records its APK hash, embedded revision, page size and result in the job summary. The Android 11 job remains the only evidence archive. A new APK build is still a separate, quota-checked action.

## 2026-12-22 — Identify the offer in seller closure feedback (#364)

In **Shop → P2P → My community offers**, the closure prompt and its accessibility labels identify the saved offer number. Feedback for an offer that changed, a closure recovered from history, or a closure that could not be confirmed includes the same number. The seller can keep the offer without submitting a closure.

## 2026-12-22 — Refresh seller offer history before showing actions (#364)

In **Shop → P2P → My community offers**, a fresh read for the current account and session must finish before the history shows offer cards or closure actions. The offer search stays available during the read. A failed read offers Retry, and a response from a previous opening or session cannot unlock the view. Private parcels reuse the same read-on-open check.

## 2026-12-22 — Isolate shared MySQL checks for Community Offers (#364)

The Privacy rights reporting workflow runs its account erasure, Community Offer limit and moderation MySQL test files one at a time. The files share the same disposable database and the two Community Offer files temporarily add checks to the audit table to verify rollback. File serialization prevents those schema changes from overlapping another test file's writes. Concurrent requests within the existing tests still run concurrently.

## 2026-12-22 — Test the existing owner APK on a 16 KB Android emulator (#275)

The standalone APK smoke workflow provides an Android 16 x86_64 profile in addition to the existing Android 11 profile. The 16 KB run requires an observed page size of 16384 bytes and turns off Android's 16 KB compatibility mode before installation. It runs the existing startup, account-entry and demo session checks. The workflow summary records the downloaded APK revision, checksum and emulator environment. This profile consumes an existing APK through the verified artifact path and writes no additional artifact. Physical ARM64 acceptance and the signed Play App Bundle remain separate.

> **STATUS: CANONIC — NU SE ȘTERGE NICIODATĂ**
> Acest document se **actualizează la sfârșitul fiecărei sesiuni de lucru**, indiferent de agentul AI folosit (GitHub Copilot Agent, Manus, sau altul).
> Scopul este continuitatea completă între sesiuni și între platforme, fără pierdere de context.

---

## 2026-12-22 — Verify required fields in signed-out Android forms (#103)

The owner APK emulator test presses **Login** with both credentials empty and **Send Verification Code** with no identifier. It checks each local required-field message and continues the existing navigation and demo checks. There is no account creation, password recovery email or authenticated physical result in this test.

## 2026-12-22 — Verify demo sign-out across a cold Android start (#103)

The owner APK emulator test now signs out of the restored Customer visual demo through the normal Profile confirmation. The test verifies login before and after a cold restart, then enters the Delivery Partner demo without clearing application storage. Authenticated physical session acceptance remains open.

## 2026-12-22 — Verify the unavailable Logistics status panel on Android (#468)

The existing Android emulator smoke test now checks the full Logistics explanation and a read-only status panel separately from navigation tabs. It still rejects operational action labels on the screen. The installed visual-demo APK verifies the UI boundary. A physical phone with an authorized account is still required for authenticated acceptance, and the fleet registry remains gated by #258/#259.

## 2026-12-22 — Record provenance for one owner APK output (#275)

The existing standalone APK workflow rejects zero or multiple release APK files. After uploading the selected APK, the workflow reports the embedded Git revision and the APK SHA-256 in the job summary. Compare the hash with the downloaded APK and the existing emulator evidence before handoff. The next grouped build still requires available storage at dispatch.

## 2026-12-22 — Recover a private parcel across equivalent zone formatting (#362)

The private parcel retry uses the same canonical zone comparison as the operating-zone check. A saved request recovers under the same submission reference when the zone differs only in capitalization or whitespace. The saved row and audit remain intact, and a different operating zone or changed parcel contents still fail. The existing Android receipt remains compatible. Physical acceptance is pending.

## 2026-12-22 — Confirm an already recorded Community Offer approval (#364)

Retrying an identical approval from the recorded moderator returns success for the original approved and unexpired offer. The retry adds no audit entry and changes no listing or photo. A different moderator or note, expiry or any intervening status change still produces the existing conflict. First-time approval continues to enforce all evidence checks. The existing Android client displays the same confirmation, with physical acceptance still open.

## 2026-12-22 — Explain retry timing for the owner APK (#275)

The existing capacity check reports the bytes still needed and the first known expiration that could make room. It keeps the current size reserve, leaves artifacts available through their existing retention windows, and still blocks compilation until current capacity passes. Recheck actual repository inventory and account allowance before dispatch.

## 2026-12-22 — Show confirmed private parcel access denial (#362)

The private parcel form shows the server reason for a confirmed access denial and keeps the draft. An interrupted or uncertain submission still uses the receipt recovery flow. An access denial leaves any earlier unconfirmed attempt available to check. Queue the change for the next grouped APK and verify the denied and uncertain cases on an authorized device with an isolated account.

## 2026-12-21 — Return the account eligibility denial for P2P (#364, #362)

P2P keeps the existing active C1 customer requirement. The API now returns FORBIDDEN if the current account cannot use that role. The existing Community Offer form can display the server message and leave the draft intact. The isolated HTTP test uses its existing synthetic account to check both parcel submission inputs after a role change. Physical Android acceptance is pending.

## 2026-12-21 — Reject a Community Offer with an ineligible category (#364)

Both submission endpoints return a category correction as BAD_REQUEST before persisting the offer, media or creation audit. Use the existing isolated MySQL coverage for a request with an unrecognized category and verify the receipt is absent. On Android the installed Community Offer form can display this server correction and retain the draft. Physical acceptance remains pending.

## 2026-12-21 — Standalone APK artifact storage preflight (#275)

The manual owner APK workflow reads all repository artifact pages before installing dependencies. Check the GitHub allowance before requesting the grouped build. An incomplete inventory or projected usage above 2 GiB defers the build. Retention and prior APK delivery links still follow the existing workflow.

## 2026-12-21 — Keep Read all available while inbox queries disagree (#103)

In the isolated notification test environment, let the unread count return zero before the inbox returns an unread row for the same authorized test account. Verify **Read all** is available with no total displayed. Check a positive count with only read rows on the loaded page and a zero count after all rows are read. Repeat through the Notifications tab and the standalone inbox. Physical Android acceptance is pending.

## 2026-12-21 — Identify the offer while a moderation decision is checked (#364)

In the isolated moderation test environment, verify that the pending decision and the failed-read recovery message identify the exact offer. A failed, paused or in-progress refresh keeps the recovery context. The next successful queue read clears it. Use existing authorized test accounts and isolated offers. Physical Android acceptance is pending.

## 2026-12-21 — Search moderation by the displayed offer reference (#364)

Use an existing isolated authorized moderator. Enter a displayed reference such as **Offer #42** in the pending queue and verify the exact offer appears. Refresh the queue or retry an unavailable read and check that the search remains editable while moderation cards wait for a fresh result. Use existing pending offers and leave their decisions intact. Physical Android acceptance is pending.

## 2026-12-21 — Keep the inbox in place during Read all (#103)

Use an existing isolated authorized account with unread messages. Tap **Read all** and verify that the list remains visible, the button announces it is busy and cannot be invoked again, and the fresh inbox shows the saved read state. A failed inbox read still uses the existing retry. Physical Android acceptance is pending.

## 2026-12-21 — Keep Read all available when the unread count is unavailable (#103)

Use an existing isolated account with a loaded unread notification and reproduce an unavailable count in the test environment. Check that **Read all** stays available, the total is hidden, and the control continues to respect the existing loading and mutation locks. Repeat with only read rows. Physical Android acceptance is pending.

## 2026-12-21 — Return from a private parcel receipt to all requests (#362)

Open an existing isolated request through its receipt. **Show all private parcels** returns to the current account's history, including while the exact lookup is in progress or after an unavailable result. The ordinary reference search keeps **Clear**. Use an existing authorized account for physical acceptance. This check needs no new submission or cancellation.

## 2026-12-21 — Identify the private parcel in its cancellation prompt (#362)

In **My private parcels**, choose **Cancel request** on one of two existing isolated requests. Verify the prompt names the chosen reference and that TalkBack announces it on the row action and confirmation. Choose **Keep request** and verify both statuses are unchanged. Physical Android acceptance is pending.

## 2026-12-21 — Keep tracking retry reachable while scrolling (#396)

In **Live Tracking**, a retryable connection interruption places **Retry tracking** below the delivery title, above the scrollable stops and position content. Use an existing isolated authorized participant and verify recovery with expanded diagnostics at a larger Android font size. The control is hidden while connecting, connected or denied access. Physical acceptance remains pending.

## 2026-12-21 — Read position diagnostics with larger Android text (#396)

In **Live Tracking**, expand the live or last known position details from an existing isolated order or B2B mission. Check full labels and wrapping at a larger Android font size, and confirm TalkBack reads each label and value together. Compare a measured zero with an unavailable reading and verify diagnostics stay within the existing authenticated position card. Map points and physical acceptance remain open.

## 2026-12-21 — Retry a failed read-status update from the open message (#103)

In **Notifications**, if a read-status write for an unread message fails, use **Retry marking as read** from the open message. With an existing isolated account, verify the message stays open on retry and the unread count follows the refreshed account state. A failure from **Read all** continues to use the inbox-level message. Physical acceptance remains pending.

## 2026-12-21 — Confirm notification preferences beside the edited switch (#103)

In **Profile → Notification preferences**, change a push or in-app preference on the existing isolated personal account. The edited row reports the read-back while saving and confirms only the matching stored value. A mismatch shows that the change could not be confirmed. Verify a switch near the end of the list, reopen the screen, and restore the original test preference. Physical acceptance remains pending.

## 2026-12-21 — Open the exact private parcel from its receipt (#362)

In **Shop → P2P → My private parcels**, **View this request** from a confirmed or recovered receipt performs a fresh owner read and opens the exact ID and reference. A missing record has its own message, and editing or clearing the reference restores normal search. Verify receipt recovery, a failed read and retry, and account separation with isolated data on authorized Android. Physical acceptance remains pending.

## 2026-12-21 — Return from saved offer details to the seller's search (#364)

In **Shop → P2P → My community offers**, search with an existing isolated seller account and open an offer with **View offer details**. **Back to search results** restores the same query and fresh matching cards. **Show all offers** clears the query. A receipt still opens the exact refreshed owner record with **Show all offers**. Check read failure and retry from details and repeat with another authorized account. Physical acceptance remains pending.

## 2026-12-20 — Reopen the saved Community Offer description (#364)

In **Shop → P2P → My community offers**, **View offer details** opens the recorded submission by exact offer number through the same fresh read used by the receipt. The details show the saved description. With an existing isolated seller account, compare an offer opened from search and from its receipt, return through **Show all offers**, and verify the read failure and account switch cases. No submission or moderation action is needed.

## 2026-12-20 — Keep private parcel reference search available during refresh (#362)

In **Shop → P2P → My private parcels**, a reference search stays mounted above loading and retry feedback for the current session. Use an existing isolated personal account to check refresh, failed read, retry, clear and an exact receipt link. Switching to another account must hide the previous reference and load only the new account’s history. No parcel submission or cancellation is needed.

## 2026-12-20 — Keep seller history search available during refresh (#364)

In **Shop → P2P → My community offers**, refreshing or retrying keeps the seller’s search field and text while awaiting the fresh account-scoped result. Only the existing fresh-result path renders offer cards or closure actions. On authorized Android, focus the search, refresh, check text and keyboard focus, retry a failed read, clear the filter and open an existing isolated receipt.

## 2026-12-20 — Distinguish saved private-parcel addresses before selection (#362)

In **Shop → P2P → Private parcel**, the saved pickup and delivery pickers show the full address beneath each label. TalkBack can distinguish choices with matching labels and announce selection. On an authorized Android device, use existing isolated saved addresses to verify the list, text search, refreshing and explicit application to one endpoint. The case uses an unsent local draft.

## 2026-12-20 — Keep the preference list in place while saving (#103)

In **Profile → Notification preferences**, scrolling to a category and changing a switch preserves the list position while the confirmed settings are reloaded. The switches stay disabled during the save and read-back. A failed read still exposes the existing Retry action. On an authorized Android device, use isolation to verify one change, the recorded value after reopening, a failed read and restoration of the original test preference.

## 2026-12-20 — Open notification preferences from Profile (#103)

The **Notification preferences** row in **Profile** opens the same account preferences used by the inbox settings control. The Profile row omits the previous static enabled label. Demo and phantom profiles omit the shortcut.

On the next grouped APK, use an existing personal test account to open preferences from Profile and the inbox. Compare the saved category values, return to Profile, and verify the Profile link is absent in demo and phantom sessions. This read-only check needs no push sends or preference changes.

## 2026-12-20 — Return from the tracking position to delivery stops (#396)

**Back to delivery stops** appears after the position or connection message when the current viewer's stops card is rendered. The button scrolls to the top of the existing tracking screen. Both navigation directions use the same screen and preserve the tracking and data-read states.

On the grouped Android APK, open an isolated test delivery at a larger font size and use **Go to position**, then **Back to delivery stops**. Repeat while waiting for telemetry and check that the return disappears if stops access is unavailable. Physical and map evidence remain tracked in #396 and #426.

## 2026-12-20 — Reach the position from delivery stops (#396)

In **Live Tracking → Delivery stops**, **Go to position** moves within the screen to the current or last known position, or to the connection message if a position is unavailable. Delivery stops and the destination section have screen-reader headings. The existing reads and telemetry behavior remain the source of the displayed information.

On the next grouped APK, use an authorized test delivery with a tall stops card, try **Go to position** while waiting for telemetry and again when authorized telemetry is visible, and confirm the current tracking state is preserved. Also try a larger Android font size. The map data and physical acceptance remain open in #396 and #426.

## 2026-12-20 — Search the seller's Community Offer history (#364)

**Shop → P2P → My community offers** supports exact offer numbers such as `Offer #42` and case-insensitive title text. Search stays within the current owner's loaded history. Changing it dismisses a pending close confirmation. The receipt continues to open its exact offer. **Show all offers** clears the search and returns to the full history.

On the grouped Android APK, use an existing seller's offers to check number and title searches, no results, refresh and clearing. Confirm the cards retain **Submitted at**. Opening and filtering history need no listing or moderation changes.

## 2026-12-20 — Show the saved Community Offer submission time (#364)

**Shop → P2P → My community offers** shows **Submitted at** using the saved offer creation time. The owner can see it on records that are still awaiting moderation and when opening a saved offer from its receipt. The policy acceptance time, moderation decision and expiry keep their separate meanings.

On the next grouped APK, open an existing isolated seller's offers. Check the submission time on a pending offer and a decided offer, including after a refresh and with a different device timezone. Use existing records for this read-only check.

## 2026-12-20 — Jump to the private parcel form and history (#362)

**Shop → P2P** offers **Go to parcel form** and **Go to parcel history** near the top of the customer screen. Each shortcut scrolls to the existing section, leaving form values and history filters in place.

On the next grouped APK, open the P2P screen on an authorized device and check both destinations at default and larger Android font sizes. With an unsent local test draft and an existing owner history filter, use both shortcuts and verify their state is preserved. No parcel submission is needed.

## 2026-12-20 — Keep the private parcel input names visible (#362)

**Shop → P2P → Private parcel** displays stable labels for both addresses, the description and weight. Each editable field has a matching accessibility name. The existing per-endpoint GPS controls, saved-address selectors, validation, draft and submission behavior remain available.

On the next grouped APK, use an unsent local test draft and verify the four labels while empty and populated, saved address reuse on either endpoint, field names in TalkBack and the required-field and weight feedback. No parcel submission is needed.

## 2026-12-20 — Show seller policy acknowledgement evidence in Community Offer history (#364)

**My community offers** shows the recorded policy version and acceptance time from each owner history row. The time is the saved instant formatted for the device. Historical rows with a missing version or an invalid or absent timestamp show **Unavailable** for the affected field. The submission receipt from #800 opens the same history card.

On the grouped Android candidate, use the authorized seller with isolated records. Compare a current receipt and a recovered receipt with saved approval evidence, if present, and verify that the acceptance time is separate from the moderation decision time. Check an existing legacy test row with incomplete evidence if available. Verify access remains account-scoped and record the precise revision and device under #364.

## 2026-12-20 — Find a Community Offer from its submission receipt (#364)

In **Shop → P2P**, a new submission, an idempotent retry that returns an earlier offer, and **Check previous submission** all offer **View this offer** using the returned offer number. The action refreshes the owner's history, opens the matching record and leaves the current draft intact when recovering a previous submission. The seller can return to the full list with **Show all offers**.

On an exact compatible Android build with an authorized isolated seller, verify a new acknowledgement and both recovery paths, correct status and offer number, a missing history record after a successful read, retry after a failed read, restoration of the full history, and a late alert action after switching sessions. Confirm recovered flows preserve the draft and the history action has no submission side effect. Record the device and build under #364.

## 2026-12-20 — Deliver the grouped tracking timestamps APK through #798 (#396, #426)

The [grouped standalone Android APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50602573114/artifacts/17356493546) embeds `fbec7f8c9754931654d2f772244fe87b8e0a7a2e` with #797 and #798 at app/runtime 1.0.3, target API 36. APK SHA-256 `2ff281facac77c1e16b5713b2ca5dc6194a348dd1bdc9666554955a0101ca017`. The [Android 11 x86-64 emulator evidence](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50604389222/artifacts/17356759754) verifies APK v2 signature, successful installation, the displayed built-in revision, signed-out entry, registration and recovery navigation, local demo restoration and unavailable Logistics. APK archive access expires 2026-12-27 08:54:32 UTC. [Authenticated physical Live Tracking acceptance](https://github.com/caliofmarian-ai/dropi-mobile/issues/396#issuecomment-7883823162) is pending. EAS published this application revision on [development](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50602515557/job/156140454969). Railway deployed the same revision as `5ddcde8e-5afb-494b-b7d7-e87251ceffcf`.

**Profil → App information → Built-in bundle** should show `fbec7f8`. Open **Live Tracking** with existing authorized roles and isolated deliveries. Verify **Stops checked** on a fresh and repeated successful read and its absence during refresh or failure. Verify **Position recorded at** and the live/last known diagnostics control before and after the telemetry becomes stale. Physical acceptance and governed map points remain open. The current signed Play AAB is pending. APK archive SHA-256 `be1cce5cb1308c377fb158fc7003a5cf12ec5412290b42791c23834233ffdbb9`. Emulator archive SHA-256 `7e862c4552fbf16ab33fff7d8197c5e6c4c38069b034700788b78d451b03990c`. Android Debug APK v2 certificate SHA-256 `fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c`.

## 2026-12-20 — Identify the recorded position and its diagnostics (#396)

In **Live Tracking**, **Position recorded at** describes the timestamp attached to the shown telemetry sample. The diagnostics control changes from **Show live position details** to **Show last known position details** when fresh telemetry is no longer available. This is separate from **Stops checked** under **Delivery stops**. Verify the transition with existing authorized roles, an isolated delivery and compatible Android. Physical evidence remains open.

## 2026-12-20 — Show when delivery stops were checked (#426)

**Live Tracking → Delivery stops** displays the device-local time of the last successful authorized stops read while those stops are visible. A new successful refresh updates the time. Checking, failed, empty and unavailable states omit it. The time describes the read, and the position update keeps its own timestamp. Verify both established order and mission entry points with isolated authorized records.

## 2026-12-20 — Deliver the grouped Live Tracking APK through #795 (#396, #425)

The [grouped standalone Android APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50592172499/artifacts/17352723232) embeds `ec8a570d0df6826a11b14fe70a96b350f6d0f5f4` with #794 and #795 at app/runtime 1.0.3, target API 36. APK SHA-256 `0668a9eb9b773a6d76b7c48a168f9e077322da19287552e92c3c204eb71804a9`. The [Android 11 x86-64 emulator evidence](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50593954108/artifacts/17352084526) verifies APK v2 signature, successful installation, the displayed built-in revision, signed-out entry, registration and recovery navigation, local demo restoration and unavailable Logistics. APK archive access expires 2026-12-27 06:59:21 UTC. [Authenticated physical Live Tracking acceptance](https://github.com/caliofmarian-ai/dropi-mobile/issues/396#issuecomment-7882321392) is pending. EAS published this application revision on [development](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50592126158/job/156108140117). Railway deployed the same revision as `8f15f865-2c67-4050-afb8-5727c4b504f2`.

**Profil → App information → Built-in bundle** should show `ec8a570`. Open **Live Tracking** from an isolated Marketplace order and an isolated B2B mission using existing authorized roles. Compare target labels, recorded mode, assigned vehicle and position diagnostics. Verify refresh, lost access and the header at increased text size. Authoritative map points and physical acceptance remain open. The current signed Play AAB is pending. APK archive SHA-256 `2e45d1a1cd2141d3123ddae80e5442f427e4c136cea8dc09427b7176b1703537`. Emulator archive SHA-256 `42d77f72d8765f112474d053f1583da0e8840c30e7ee116df42a10e8e057f437`. Android Debug APK v2 certificate SHA-256 `fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c`.

## 2026-12-20 — Identify the Marketplace order or B2B mission in Live Tracking (#396)

The header shows the selected record's type and ID before telemetry arrives. Invalid or missing targets keep the existing selection guidance. Voice navigation can identify the **Live Tracking** heading. Check both record types, including matching numeric IDs, with existing authorized roles and isolated deliveries. On a physical Android device, check the header at increased text size and verify that the connection status stays readable.

## 2026-12-20 — Show the assigned vehicle beside delivery stops (#425, #426)

In **Live Tracking → Delivery stops**, the card shows the assigned vehicle separately from the recorded mode and from **Vehicle in position update**. On a successful authorized read, Marketplace returns the validated assignment's type. B2B records its mode and shows **Vehicle assignment unavailable** while a concrete vehicle is unrecorded. The response exposes no vehicle identifier. Map points remain governed by #426.

On a compatible Android build, verify the recorded Marketplace assignment and the B2B unavailable state with existing authorized roles and isolated deliveries. Check refresh, retry, and access loss with and without a recent position sample. Physical Android acceptance is pending.

## 2026-12-20 — Deliver the grouped private parcel APK through #792 (#362)

The [grouped standalone Android APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50586850736/artifacts/17350218566) embeds `002b14baa0de79d3368d2d328741f31af4839dcf` with #791 and #792 at app/runtime 1.0.3, target API 36. APK SHA-256 `50ff9a2c2cf06a05b6679d7882463665634093e9d3a3f314e2714526fac4d827`. The [Android 11 x86-64 emulator evidence](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50588236074/artifacts/17350483177) verifies APK v2 signature, successful installation, the displayed built-in revision, signed-out entry, registration and recovery navigation, local demo restoration and unavailable Logistics. APK archive access expires 2026-12-27 05:53:43 UTC. [Authenticated physical parcel acceptance](https://github.com/caliofmarian-ai/dropi-mobile/issues/362#issuecomment-7881526865) is pending. EAS published this application revision on [development](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50586800228/job/156091738113). Railway deployed the same revision as `237e0ff8-de94-4a03-a921-a66aeb42c8aa`.

**Profil → App information → Built-in bundle** should show `002b14b`. In **Shop → P2P → My private parcels**, use existing authorized customer accounts and isolated requests to verify full and partial reference search, no match, clear, and owner separation. On a confirmed or recovered receipt, **View this request** fills the exact reference. After an uncertain result, **View private parcels** opens unfiltered history. Verify a stale alert after session change leaves the history untouched. The current signed Play AAB is pending. APK archive SHA-256 `0f8aed30a215e9ee4f456fc820b9f7b2d719f468c31067c8ff76bda3536d88f5`. Emulator archive SHA-256 `b8f4f2597684846a21e6631d26502926c5e5f0c624e8984780ae03b178a9a606`. Android Debug APK v2 certificate SHA-256 `fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c`.

## 2026-12-20 — Open a confirmed private parcel directly from its receipt (#362)

In the private parcel flow, **View this request** fills the history filter with the confirmed reference and moves to **My private parcels**. It works for a new receipt, a recovered receipt and a confirmed already-cancelled request. An uncertain submission still offers **View private parcels** to open the unfiltered owner history. The action requires the same active account session.

On the grouped APK, use an existing authorized customer with isolated requests. Confirm the receipt action fills the reference, the owner history can clear it, and an uncertain submission does not prefill a guessed reference. Physical Android acceptance is pending.

## 2026-12-20 — Find a private parcel by its receipt reference (#362)

In **Shop → P2P → My private parcels**, the customer can paste a request reference or enter a fragment to find a previously confirmed private parcel. The search uses only the signed-in owner's freshly loaded requests. Changing or clearing search closes row details and dismisses pending row confirmations. A confirmed receipt clears the filter so the new or recovered request can be found.

On the next grouped APK, use the existing authorized customer and isolated history. Check exact and partial references, case-insensitive input, no match, clear and an empty or unavailable history. Open details, then change the filter and check that open details and confirmations are dismissed. Physical Android acceptance is pending.

## 2026-12-20 — Deliver the grouped moderation APK through #789 (#364)

The current [grouped standalone Android APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50576360039/artifacts/17345784340) embeds `fb92ae2cff6ae5b3db90518d9055be29d1bd0fce` and includes #788 and #789 at app/runtime 1.0.3, target API 36. APK SHA-256 `861b53b1851237e9bcf89951f3de15e5e42b6aeb25c83d16011e3b7ee55dab05`. The [Android 11 x86-64 emulator evidence](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50577817107/artifacts/17345674809) verifies APK v2 signature, successful installation, the displayed built-in revision, signed-out entry, registration and recovery navigation, local demo restoration and unavailable Logistics. APK archive access expires 2026-12-27 03:52:11 UTC. [Authenticated physical moderation acceptance](https://github.com/caliofmarian-ai/dropi-mobile/issues/364#issuecomment-7880094437) is pending. EAS published this application revision on [development](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50576311353/job/156059378990). Railway deployed the same revision as `dcefb3fb-feed-47fa-95cc-0ce00b3489c6`.

**Profil → App information → Built-in bundle** should show `fb92ae2`. Verify exact offer reference, title search, recorded operating zone and approval confirmation on an authorized physical Android device with isolated offers. Cancel before approving. APK archive SHA-256 `ffbb2bcfb20b822af4c459ffc32aec48ce2eeee1fab36eb607fff41fe2fc76bc`. Emulator archive SHA-256 `94290baaf9d087da310991486bd6d6dfbf16902ece83a4c10451426a463f94eb`. Android Debug APK v2 certificate SHA-256 `fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c`. A current signed Play AAB is still pending.

## 2026-12-20 — Show the recorded zone in Community Offer moderation (#364)

In **Admin → Marketplace Overview → Review P2P Community Offers**, each pending card displays the operating zone recorded on the listing. The approval confirmation repeats the offer number and zone when available. Missing or blank zone evidence displays **Unavailable** on the card. The existing approval policy remains authoritative.

On the grouped APK, use an existing authorized moderator and isolated pending offers. Find an offer by reference, compare the card zone with the listing, open approval confirmation and check its reference and zone. Cancel before approving. Physical Android acceptance is pending.

## 2026-12-20 — Find a pending Community Offer by seller reference (#364)

In **Admin → Marketplace Overview → Review P2P Community Offers**, moderators can search the authorized pending queue by exact offer number, with or without the `#`, or by a case-insensitive title fragment. Each card shows its offer number. Changing or clearing the search dismisses approval confirmation. Refresh, evidence review and decision verification continue to use their existing contracts.

On the next grouped APK, use an existing authorized moderator and isolated pending offers. Verify exact number lookup, title lookup, no match, clear search and dismissal of a pending confirmation when the search changes. Verify that an empty queue or failed queue read still shows the corresponding state. Physical Android acceptance is pending.

## 2026-12-20 — Deliver the grouped notifications APK through #786 (#103)

The current [grouped standalone Android APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50565262998/artifacts/17341341985) embeds `64920278a7088f8d403da26127346dead6fb5d49` and includes #785 and #786 at app/runtime 1.0.3, target API 36. APK SHA-256 `37ae4f37b0e0767e1b25afeb339a75a9c32f9369c741c931cb831ca007b512dd`. The [Android 11 x86-64 emulator evidence](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50566815388/artifacts/17341437019) verifies the APK v2 signature, successful installation, the displayed built-in revision, signed-out entry, registration and recovery navigation, local demo restoration and unavailable Logistics. APK archive access expires 2026-12-27 01:47:36 UTC. [Authenticated physical acceptance](https://github.com/caliofmarian-ai/dropi-mobile/issues/103#issuecomment-7878567995) is pending. EAS published this application revision on [development](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50565185722/job/156024480838). Railway deployed the same revision as `ec3c5fec-f5bc-4853-830c-ab27edc7f210` and the public read-only health endpoint returned `ok: true` at 01:52:33 UTC.

**Profil → App information → Built-in bundle** should show `6492027`. Verify full title and body, collapse, unread count and reading an older message during read-status sync with the existing authorized role and isolated notifications. APK archive SHA-256 `c45585db4bdd52bc962980d82288b4744b4202f6f1b10317b94ac19b545a6ecd`. Emulator archive SHA-256 `b2351284cf3c65e1004f29a7c064bac16c4502d4b78b3c081608b36e90a806c6`. Android Debug APK v2 certificate SHA-256 `fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c`. A current signed Play AAB is still pending.

## 2026-12-20 — Keep the opened notification visible while its read status syncs (#103)

In **Notifications**, opening an unread message keeps the expanded row visible during the account's read-status refresh. A manual or foreground refresh clears the expansion before checking the inbox. Failed inbox reads continue to show the unavailable state and its retry. The account-scoped refresh also reconciles the unread badge.

On the grouped APK with the full-message change, use an existing authorized test account and isolated history. Load an older page, open a long unread message, and verify it stays open through the update. Check that the unread count changes, a manual or foreground refresh clears the expansion, and failed reads hide the list. Physical acceptance is pending.

## 2026-12-20 — Show the full text of an inbox notification (#103)

In **Notifications**, both the tab and standalone inbox expand a row to show the full title and message. Tap again to collapse. Opening an unread notification uses the existing mark-as-read mutation for that account. Reopening a read notification and collapsing a row require no mutation. The order link remains available when the existing role and saved order reference permit it.

On the next grouped APK, use an existing authorized test account with isolated long read and unread notifications. Verify the complete text, collapse, the unread count after marking one read, and the existing order link. Physical Android acceptance is pending.

## 2026-12-20 — Deliver the grouped standalone APK through #783 (#103)

The current [grouped standalone Android APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50559978983/artifacts/17339241943) embeds `a3c39006925b8d5b6ac200132a8e34a7b4df00b0` and includes #782 and #783 at app/runtime 1.0.3, target API 36. APK SHA-256 `6979172e086a6d3d7526e650fced03ef8c4ffcc65b3002419478a4e4e8b7306a`. Archive SHA-256 `6554d467cb950e988c0d007b80b5ad2d5536db71cc5c43bbeca855afa0dfd0f8`. The [Android 11 x86-64 emulator evidence](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50561505350/artifacts/17339377937) verifies APK v2 signature, installation, displayed built-in revision, signed-out entry, registration and recovery navigation, local demo restoration and unavailable Logistics. APK archive access expires at 2026-12-27 00:49:57 UTC. [Authenticated physical acceptance](https://github.com/caliofmarian-ai/dropi-mobile/issues/103#issuecomment-7877819796) remains open. EAS published this application revision on [development](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50559905614/job/156007846993). Railway deployed the same revision as `6123f973-4df3-4002-b1c2-9b192d1e3b57`. The public read-only health check returned HTTP 200 at 00:51:25 UTC.

**Profil → App information → Built-in bundle** should show `a3c3900`. Use existing authorized roles and isolated data for private parcel readiness and B2B mission timestamps. Android Debug APK v2 certificate SHA-256 `fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c`. Emulator archive SHA-256 `adf2fcf47afb52a94f7ee30eb02844c6185623b46fee27fee3bc49a377127de0`. The current signed Play AAB is still pending.

## 2026-12-20 — Show missing private parcel details before submission (#362)

In **Shop → P2P → Private parcel**, **Still required** lists the missing operating zone, addresses, description or weight. The action stays disabled until the required details are present and the existing field validity and in-flight checks permit it. To verify on authorized Android, use an unsent local test draft, enter and clear each field, and check blank and invalid weight separately. Do not send a parcel. Physical acceptance remains pending.

## 2026-12-19 — Show the recorded completion time in B2B mission history (#103)

In **History → Mission History**, the delivery partner can distinguish completed B2B missions from the same day by their recorded, device-local completion times. Missing or invalid completion timestamps show **Completion time unavailable**. Time comes from the existing completion field. Physical Android acceptance is pending in #103. Use an authorized role and isolated completed missions with distinct times on the same day, plus a record without a completion timestamp.

## 2026-12-19 — Deliver the grouped standalone APK through #780 (#103)

The current [grouped standalone Android APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50548806788/artifacts/17335280560) embeds `d5802c467f8e511c2a10d183f2c4cb0a8ab954c6` and includes #779 and #780 at app/runtime 1.0.3, target API 36. APK SHA-256 `5dd41b3899e3982b248d4377f8a10b041dfb5ab23d7e072ac9572769032ce749`. Archive SHA-256 `5e3f68cb0fd40b39c53579b4ebddd0ce3e5e26f95e74f6166d1fc4cc518f758a`. The [Android 11 x86-64 emulator evidence](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50550556635/artifacts/17335445536) verifies APK v2 signature, installation, displayed built-in revision, signed-out entry, registration and recovery navigation, local demo restoration and unavailable Logistics. APK archive access expires at 2026-12-26 22:55:06 UTC. [Authenticated physical acceptance](https://github.com/caliofmarian-ai/dropi-mobile/issues/103#issuecomment-7876271905) remains open. EAS published this application revision on [development](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50548688114/job/155972590101). Railway deployed the same revision as `fb8415ce-a8d9-42db-a23a-8e01a3f18491`. The public read-only health check returned HTTP 200 at 23:00:12 UTC.

**Profil → App information → Built-in bundle** should show `d5802c4`. Use existing authorized roles and isolated data for draft expiry and moderation queue acceptance. Android Debug APK v2 certificate SHA-256 `fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c`. Emulator archive SHA-256 `1580d885f95b884dc528b5f0a3ac7c46c15b3457f19b6682ce5104433eca3bde`. The current signed Play AAB is still pending.

## 2026-12-19 — Clear the expiry on an unsent Community Offer (#362)

In **Shop → P2P → Community offer**, **Clear expiry date** restores the empty date field while preserving the other draft fields. The existing future-date requirement remains in force. Physical Android acceptance is pending in #362. With the existing authorized personal account and an unsent draft, pick a date, clear it, check the submission requirement and other draft values, and pick a new date. Leave the offer unsent.

## 2026-12-19 — Refresh a loaded or empty Community Offer moderation queue (#364)

In **Admin → Marketplace Overview → Review P2P Community Offers**, **Refresh queue** starts the existing fresh queue read without a swipe. The screen identifies the check in progress and retains the existing error retry. The new action is unavailable while a moderation decision is being verified. On an authorized Android device, check a loaded queue and an empty queue, the delayed read, a failed read and retry, and the decision verification state with isolated test data. Physical Android acceptance remains open in #364.

## 2026-12-19 — Deliver the grouped standalone APK through #777 (#103)

The current [grouped standalone Android APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50537317050/artifacts/17329862843) embeds `b4c9b509955bc4471b31834b80ba1d3617edaa14` and includes #776 and #777 at app/runtime 1.0.3, target API 36. APK SHA-256 `017864ba03939d98cf10d1fac8de068679db913beb277aceee6e2b661418ce15`. Archive SHA-256 `97ae6fbcf1be08dc996eea2eee419ae0e9d1f92ff8df9549807a70f1ca70e3ec`. The [Android 11 x86-64 emulator evidence](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50538841899/artifacts/17329794376) verifies installation, APK v2 signature, the displayed built-in revision, signed-out entry, registration and recovery navigation, local demo restoration and unavailable Logistics. The APK archive is available through 2026-12-26 20:57:35 UTC. [Physical acceptance for the saved parcel GPS states and B2B history refresh](https://github.com/caliofmarian-ai/dropi-mobile/issues/103#issuecomment-7874650506) remains open. EAS published this application revision on [development](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50537114799/job/155936410062). Railway deployed that revision as `bdabf539-942d-44d7-bc52-e990b3091704` and served the read-only `GET /api/health` with HTTP 200 at 20:43:24 UTC.

**Profil → App information → Built-in bundle** should show `b4c9b50`. The acceptance scenarios use existing authorized test roles and isolated data for **Shop → P2P → My private parcels → View private addresses** and **History → Mission History**. APK v2 Android Debug signer certificate SHA-256 `fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c`. Emulator archive SHA-256 `fb79f9246af76b284e77a33c2413f7732643c714ca035f9624f815240d04e38d`. The signed AAB retained privately is from an earlier revision.

## 2026-12-19 — Validate displayed private parcel history points (#362)

In **Shop → P2P → My private parcels → View private addresses**, coordinate display uses the same validated points as address reuse. An invalid or incomplete saved point appears as **Saved GPS point unavailable** for its endpoint. The other endpoint and saved address text remain available. Physical Android acceptance is pending in #362. Use an authorized personal test account with isolated history that has one valid point and one invalid or unavailable point. Verify the valid point is shown and can be reused, the unavailable endpoint keeps its text address and the combined action still requires two valid saved points. No parcel submission is needed.

## 2026-12-19 — Identify previously loaded missions during history refresh (#425)

In **History → Mission History** for delivery partners, the list marks previously loaded completed missions while the app refreshes. If refresh fails, the existing retry remains available. An authorization rejection hides the rows. Physical Android acceptance is pending in #425. With the existing authorized delivery-partner test account, open completed B2B mission history. Delay a pull-to-refresh and verify the notice disappears when it succeeds. Check failure and retry with loaded rows, older-page loading, and authorization rejection with no rows. No real delivery is needed.

## 2026-12-19 — Deliver the grouped standalone APK through #774 (#103)

[Standalone Android APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50524146384/artifacts/17325305544) embeds `3b1c63a324fe71405463b785821ebc54c0b4ef86`, app/runtime 1.0.3 and target API 36. APK SHA-256 `f2e277bb1d76cb1eff2be7e83b406b1ecec69cdaf767bfa567742be9f83f95d0`. Archive SHA-256 `ad5a5e8de0348f14eb6f1c0160ab4c6299d0e0b67a04a484dce88b99c406574d`. The Android 11 x86-64 emulator verified the APK v2 signature, installation, displayed built-in revision, signed-out entry, registration and recovery navigation, local demo restoration and unavailable Logistics. [Emulator archive](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50525906984/artifacts/17324608075). [Physical acceptance](https://github.com/caliofmarian-ai/dropi-mobile/issues/103#issuecomment-7872834895) remains open for **Shop → P2P → Private parcel** and **Admin → Marketplace Overview → Review P2P Community Offers** with existing authorized test roles and isolated data. EAS published the application revision on [development](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50524090226/job/155895659262); Railway deployed it as `33bc040c-9932-4b41-9b2e-c195b6174889` and the public read-only health check returned HTTP 200 at 18:54:39 UTC.

## 2026-12-19 — Explain when current location is unavailable in the private parcel form (#362)

In **Shop → P2P → Private parcel**, an empty pickup or delivery address explains why its **Use current location** control is disabled. Enter an address for that endpoint to enable attaching a GPS point. Physical Android acceptance is pending in #362. With an authorized personal test account, open the private parcel form and check blank and whitespace-only addresses. Fill one endpoint and verify its own hint clears while the other endpoint still shows guidance. No parcel submission is needed.

## 2026-12-19 — Show photo load status in Community Offer moderation (#364)

In **Admin → Marketplace Overview → Review P2P Community Offers**, the preview shows **Loading photo…** until the selected photo loads. A failure offers **Retry photo** when there is a known source. Use the existing authorized moderator and an isolated offer with several photos. Check a delayed load, moving to another photo before it finishes, a failed load and retry. The preview still closes when its offer leaves the authorized moderation queue. Physical Android acceptance remains open.

## 2026-12-19 — Deliver the grouped standalone APK through #771 (#103)

[Standalone Android APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50511825988/artifacts/17320455862) embeds `3ee1265a3795b374b661640cfdcb588c2d22a8ba`, app/runtime 1.0.3 and target API 36. APK SHA-256 `7a4b5c118dd50049e21f55e686c7d82e038c7374835751959d9690873672f4d5`. Archive SHA-256 `08f6325eebba0661f79def50e78241072be7a9985ea938d660eac654deeab146`. The Android 11 x86-64 emulator verified installation, APK v2 signature, displayed built-in revision, signed-out navigation, registration and recovery navigation, local visual demo restoration and unavailable Logistics. [Emulator archive](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50514154564/artifacts/17320476174). [Physical acceptance](https://github.com/caliofmarian-ai/dropi-mobile/issues/103#issuecomment-7871125635) remains open for **History → Mission History** and **Admin → Marketplace Overview → Review P2P Community Offers** with existing authorized test roles and isolated data. EAS published this application revision on [development](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50511770095/job/155857428365). Railway deployed it as `82b45856-a2a0-4723-89e5-1469c2caee2b` and the public read-only health check returned HTTP 200 at 17:03:40 UTC. The first APK attempt hit Maven Central HTTP 429. The retry succeeded on the same Git commit and the exact APK passed the subsequent emulator run.

## 2026-12-19 — Separate mode from vehicle in completed B2B mission history (#425)

In **History → Mission History** for the delivery-partner role, completed B2B rows show the saved delivery mode and independently report the vehicle assignment. The history read adds two fields from the existing transport authority. With an existing authorized test role and assigned, isolated completed mission, verify the recorded terrestrial or drone mode, the unavailable vehicle type and older-page refresh. No real delivery is needed. Authoritative vehicle assignment and physical Android acceptance remain open.

## 2026-12-19 — Keep moderation controls locked through decision verification (#364)

In **Admin → Marketplace Overview → Review P2P Community Offers**, the rejection draft and decision controls stay locked during submission, queue refresh and the check for a recorded decision after an interrupted response. The moderator can still read available evidence. On a compatible Android build, verify a delayed receipt for an isolated offer with the existing authorized moderator and confirm that controls return only after verification, subject to the existing queue and approval gates. Physical Android acceptance remains open.

## 2026-12-19 — Deliver the grouped standalone APK through #768 (#103)

[Standalone Android APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50499126343/artifacts/17314836213) embeds `53a201b9c689104a0fd7a323e43132555b46718d`, app/runtime 1.0.3 and target API 36. APK SHA-256 `ff154caa9f37a29dd08f9e77af16aa1186ac68986f54ca738ea0fe2295255eff`. Archive SHA-256 `3082685643cf3b46012df06aaf35bd0d0893de5962971609b5119dbde3a9cd38`. The Android 11 x86-64 emulator verified installation, the APK v2 signature, the displayed built-in revision, signed-out navigation, registration and recovery navigation, local demo restoration and unavailable Logistics. [Emulator archive](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50500420355/artifacts/17314676963). The [physical acceptance entry](https://github.com/caliofmarian-ai/dropi-mobile/issues/103#issuecomment-7869061922) covers **Shop → P2P → Community offer** and **Shop → P2P → My private parcels → View private addresses** using existing authorized test roles. EAS published this revision on [development](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50499088884/job/155818234799).

## 2026-12-19 — Identify unavailable GPS points in private parcel history (#362)

In **Shop → P2P → My private parcels → View private addresses**, the authorized personal session can see which endpoint has a saved GPS point. An unavailable point is marked beside its recorded address. Verify with a test parcel history row with one valid point and one unavailable point. Confirm that the valid point still has its existing reuse action and the other address can be reused as text. No request or address-book mutation is needed. The selectable map pin and Android physical acceptance remain open.

## 2026-12-19 — Keep the Community Offer draft stable during submission (#364)

In **Shop → P2P → Community offer**, all draft controls are read-only while the app prepares item photos and awaits the submission. A busy label explains the wait. The same saved attempt and moderation rules still apply. On a compatible Android build, verify a delayed reply, failed reply and recovered prior attempt with an existing authorized seller and isolated test offer. Check that edits are unavailable while sending, that a new confirmed submission clears the form and that failure or recovery leaves the draft available for editing.

## 2026-12-19 — Deliver the grouped standalone APK through #765 (#103)

[Standalone Android APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50493329068/artifacts/17311883491) embeds `68a1f6bacd3c27bccd83df4d1f8a5f34cf932215`, app/runtime 1.0.3 and target API 36. APK SHA-256 `a67c4ed1a7614152289bb93f31daf0fa49b8aefbb3cc21d8f818ff61e32ac601`. Archive SHA-256 `9c289e1c3729eb9948ce15c97d6b2d15eb8d7e3631c43912b73013f051f0184f`. The Android 11 x86-64 emulator verified installation, the APK v2 signature, the displayed built-in revision, signed-out navigation, registration and recovery navigation, local demo restoration and unavailable Logistics. [Emulator archive](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50494683047/artifacts/17312975249). The [physical acceptance entry](https://github.com/caliofmarian-ai/dropi-mobile/issues/103#issuecomment-7868242224) covers **Active → B2B Logistics** and **Live Tracking → Delivery stops** with existing authorized test roles. EAS published this revision on [development](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50493272581/job/155800463151); the standalone APK embeds the changes.

## 2026-12-19 — Identify unavailable map points beside recorded delivery stops (#426)

With the authorized role on an isolated Marketplace order or B2B mission, open **Live Tracking → Delivery stops**. A successful read displays the recorded addresses and transport, then indicates that pickup, destination and fallback map points are unavailable. Compare with the separate pilot position, and check that loading, failure and access loss hide the stop details. No operation, address mutation or native map integration is involved. Governed fixed points, fallback eligibility and physical Android acceptance remain open under #396 and #426.

## 2026-12-19 — Separate recorded mode from vehicle assignment in the B2B active list (#425)

With the authorized delivery-partner test role, open **Active → B2B Logistics** for isolated missions with a recorded mode and no concrete vehicle. Check that the card shows the mode separately from **Vehicle assignment unavailable** and gives the same assignment state as **Open mission**. An unset mode remains unavailable as well. Marketplace cards, legacy order responses and mission eligibility still follow the existing rules. Physical Android acceptance is pending.

## 2026-12-19 — Deliver the grouped standalone APK through #762 (#103)

[Standalone Android APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50482708114/artifacts/17308825032) embeds `faac017c09a36cf4673b73758a6facabb7b669f7`, app/runtime 1.0.3 and target API 36. APK SHA-256 `7bf078df58eadec794d115d97325b30b9c7a55cec444c0514fbfb012dd1019c5`. Archive SHA-256 `0cda5ed372c992a027352400c6e7c7a0f2e7d3b5a682e3d8f7cc175d6813aa1e`. The [Android 11 x86-64 emulator evidence](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50484237028/artifacts/17307839140) records installation, exact built-in revision, signed-out entry, registration and recovery navigation, local demo restoration and unavailable Logistics. [Physical acceptance](https://github.com/caliofmarian-ai/dropi-mobile/issues/103#issuecomment-7866655292) covers independent pickup and delivery GPS notices and the food declaration fields with existing authorized test roles. Physical device acceptance and the Play release remain open.

## 2026-12-19 — Show missing food evidence during Community Offer moderation (#364)

In **Admin → Marketplace Overview → Review P2P Community Offers**, compare an isolated prepared-food offer with complete seller data and a legacy food offer with absent or partial declarations. Check the recorded values or **Not recorded** beside each required field, including use-by or consumption date for prepared food. Check that an ordinary offer has no empty food panel. The existing approval and rejection gates still govern decisions. Physical Android acceptance is pending.

## 2026-12-19 — Keep GPS feedback separate for each private parcel endpoint (#362)

In **Shop → P2P → Private parcel**, use an isolated draft with pickup and delivery points. Change both addresses and check that each endpoint explains why its point was removed. Use or remove a point at one endpoint and verify the other message stays visible. Check that editing surrounding spaces keeps its removal notice and reusing both addresses clears both notices. Physical Android acceptance is pending. The selectable map pin remains open because the existing Delivery Map renders simulated data and the current standalone APK has no native Google Maps key configuration.

## 2026-12-19 — Deliver the grouped standalone APK through #759 (#103)

[Standalone Android APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50471498032/artifacts/17304056021) embeds `58c3212e91b96c8c03de412199e454a0ce4f14f2`, app/runtime 1.0.3 and target API 36. APK SHA-256 `fc1c193d171186ccd3eac94121a4727eb22c3638d5f360d828ac4b3ac5a97bf0`. Archive SHA-256 `b8edac76a0005f1935cf341cc3fcc2b58b4bfafe6612ccef9a5aee5612d53217`. The [Android 11 x86-64 emulator evidence](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50472914700/artifacts/17304340236) records installation, exact built-in revision, signed-out entry, registration and recovery navigation, local demo restoration and unavailable Logistics. [Physical acceptance](https://github.com/caliofmarian-ai/dropi-mobile/issues/103#issuecomment-7864981393) covers pre-submission parcel form validation and moderation evidence with existing authorized test roles. Physical device acceptance and the Play release remain open.

## 2026-12-19 — Explain private parcel text limits before submission (#362)

In **Shop → P2P → Private parcel**, use an isolated draft. Paste more than 1,000 characters in either address or more than 2,000 in **Package description**. Verify that only the affected fields display errors and submission is disabled. Shorten to the limits, including leading and trailing spaces, and verify recovery without submitting a parcel. Physical Android acceptance is pending.

## 2026-12-19 — Show invalid private parcel weight while editing (#362)

In **Shop → P2P → Private parcel**, enter `0`, a pasted decimal or `50001` in **Weight in grams**. Verify the inline range guidance and disabled submission. Correct the field to `1` or `50000` and verify the error clears. Check that the address and description drafts stay intact. This check needs no parcel submission. Physical Android acceptance is pending.

## 2026-12-19 — Make missing P2P moderation evidence explicit (#364)

In **Admin → Marketplace Overview → Review P2P Community Offers**, check an isolated offer with no photo evidence and one with recorded photos. Verify the count, the existing preview, and the empty state. Open **View seller declarations** and compare the localized recorded time with an unavailable time for a legacy fixture. Review eligibility still follows the existing approval rules. Physical Android acceptance is pending.

## 2026-12-19 — Deliver the grouped standalone APK through #755 (#103)

The [standalone Android APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50454642152/artifacts/17296708757) embeds `28b9e15321328b9d61ce6d4d33b32e674738cdbb`, version 1.0.3, target API 36. APK SHA-256 `2faec5c0849f3dae9815db31bcbadee604038c734a48b710f492c3fa53b65a7f`. Archive SHA-256 `75e00c41d93a080c52125b05df67eee0b77eca378c9ce0e7a6051c5e6bbea971`. The [Android 11 emulator evidence](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50456571207/artifacts/17297391468) records installation, the built-in bundle and revision, signed-out registration and recovery navigation, demo restoration and unavailable Logistics. On an authorized Android phone, follow [the acceptance matrix](https://github.com/caliofmarian-ai/dropi-mobile/issues/103#issuecomment-7862717099) for the parcel GPS draft and P2P rejection form. Authenticated physical acceptance and Play release remain open.

## 2026-12-19 — Keep a private parcel point when only surrounding spaces change (#362)

In **Shop → P2P → Private parcel**, attach a point to an existing test address. Add and remove leading or trailing spaces and verify the point stays visible. Change the address itself and verify the point is cleared and the explanation stays visible while editing. Verify the other endpoint is unchanged and that applying a saved address without its point still clears that endpoint's attachment after confirmation. This check uses the local draft and requires no parcel submission. Physical Android acceptance is pending.

## 2026-12-19 — Validate the rejection reason before submitting (#364)

In **Admin → Marketplace Overview → Review P2P Community Offers**, open **Reject** on a pending isolated test offer. Check an empty reason, a reason with only spaces, a pasted reason over 1,000 characters, and correction to the accepted limit. Verify **Cancel** clears the form and that a valid **Confirm rejection** records one decision and audit entry in the isolated test environment. Physical Android acceptance is pending.

## 2026-12-19 — Deliver the grouped standalone APK through #752 (#103)

The current [grouped standalone Android APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50437973066/artifacts/17289687305) embeds `7ac886132979f450bc8a2a513caea08e1f3aae6d` and includes #751 and #752. The [Android 11 emulator evidence](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50440114407/artifacts/17290730517) confirms installation, the embedded revision, guest path, registration and recovery screens, local visual demo restoration, and the unavailable Logistics state. Authenticated physical acceptance remains open in [#103](https://github.com/caliofmarian-ai/dropi-mobile/issues/103#issuecomment-7860446606). The GitHub archive is available until **26.12.2026 03:52 UTC**. APK SHA-256 `ffe6d2c72b2c513c75f7eba5e17caf88371c5f9d3166ba711a8362483ebf4dc8`. Archive SHA-256 `f5e0376780f67d1894d6878982f32a1024818bb9272a9a680ceaad6d3699a69c`. On the authorized device, confirm **Profil → App information → Built-in bundle**. Use **Shop → P2P → Private parcel** to check saved address replacement and an isolated **Live Tracking** scenario to check masking during failed session revalidation and recovery. Keep the existing authenticated acceptance matrix and Play gates.

## 2026-12-19 — Confirm replacement from saved parcel addresses (#362)

In **Shop → P2P → Private parcel**, use an isolated C1 customer and an existing saved address. Apply one to an empty field, then try a different saved pickup or delivery address when the draft already has text and a GPS point. Check **Keep entered details**, **Replace pickup details** or **Replace delivery details**, address-only removal, use of a saved GPS point and a refresh while confirmation is open. Verify the other endpoint, weight and description stay intact. This check edits the local draft and requires no parcel submission. Physical Android acceptance is pending.

## 2026-12-19 — Hide private tracking data when a session recheck fails (#396 / #426)

In the isolated tracking environment, open **Live Tracking** for an existing C1 participant with a last known position and recorded stops. Fail the WebSocket server session recheck and verify that both disappear and **Retry tracking** remains available. Delay authentication on retry to verify that details stay hidden. Restore the session check and confirm that the view uses the current tracking stream and a fresh stops read. Also check that a normal disconnect retains the marked last known position. Physical Android acceptance is pending.

## 2026-12-19 — Deliver the grouped standalone APK through #749 (#103)

The authorized [APK archive](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50418338279/artifacts/17280906964) embeds `2e2d36aae61c4e0e1d0c1a289eca3a40654a2eb2`. The standalone release uses its built-in application bundle. The [Android 11 emulator evidence](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50420116879/artifacts/17281147001) records the exact package verification and guest/demo paths. On an authorized Android phone, open **Profil → App information**, verify the embedded revision and follow the [physical acceptance matrix](https://github.com/caliofmarian-ai/dropi-mobile/issues/103#issuecomment-7857734708) with the existing isolated roles. Preserve the separate Play signing and publication gates.

## 2026-12-18 — Recheck the recorded assignment before restarting GPS (#425)

On an authorized Android build, open **Position Broadcasting** from an isolated active Marketplace order and a separately assigned B2B mission. Leave the screen or background the app and then return with an assignment read delayed. Verify **Checking vehicle assignment** and the absence of Start until the read resolves. Check Retry after failure, removed/inactive assignment, normal Start and Stop, and a delayed response after changing sessions. Physical verification stays open.

## 2026-12-18 — Confirm public approval of a Community Offer (#364)

On an authorized Android build, open **Admin → Marketplace Overview → Review P2P Community Offers** and use an isolated pending offer. Verify that **Approve** opens the explanation and leaves the offer pending. Check **Cancel approval**, queue refresh, navigation away and expiry. On an eligible test offer, choose **Confirm approval** and verify one saved decision and visibility to an eligible isolated buyer in the same operating zone. Physical acceptance stays open.

## 2026-12-18 — Recover a private parcel receipt after reopening the app (#362)

On an authorized Android build, discard a successful private parcel response after an isolated write. Close the app, reopen it with the same personal C1 account and use **Shop → P2P → Check parcel submission**. Compare the receipt to **My private parcels** and verify that the lookup creates no request. Verify the action remains useful after a transient local read failure, sessions for other owners cannot access the saved reference, and no addresses, package details or coordinates are restored into a new draft. Physical verification stays open.

## 2026-12-18 — Read private parcel history again on open (#362)

On an authorized Android build, open **Shop → P2P → My private parcels** for an isolated customer and expand a saved request. Leave the screen and reopen with a delayed read. The history shows a loading indicator before it reveals saved addresses or actions. A failed read offers **Retry private parcels**. Verify that reopening collapses previously expanded addresses, and that switching sessions while the read is pending keeps prior details hidden. Physical acceptance remains open.

## 2026-12-18 — Check an unconfirmed private parcel submission (#362)

On an authorized Android build, open **Shop → P2P → Initiate private parcel** with an isolated customer. Simulate an interrupted reply after the parcel has been saved. Tap **Check parcel submission** in the open form and compare the reference and status with **My private parcels**. Verify that a missing receipt retains the draft and allows another check, a failed read allows retry, and changing accounts hides the action. An unchanged retry uses the same attempt. Physical-device acceptance remains open.

## 2026-12-18 — Keep malformed samples out of subscriber position (#396)

In the isolated tracking regression, a missing or out-of-range coordinate and a non-text timestamp cannot replace a valid sample or advance the position clock. Zero remains valid. On an authorized Android build, verify the waiting state, the last valid sample and its timestamp, and the next valid broadcast on the isolated mission. Device verification remains separate.

## 2026-12-18 — Align Node setup in the remaining validation workflows (#274)

Use the existing setup-node v7 action in the six workflows for account lifecycle, auth refresh, OTA and standalone artifact contracts, test-role provisioning, mail transport and RBAC. Keep Node 22.x, explicit pnpm caching and the existing verification scope. The Android and backend application code has no changes from this update.

## 2026-12-18 — Align pnpm setup in six validation workflows (#274)

Keep the existing pnpm 9.12.0 toolchain while aligning the setup action with the other DROPi workflows. The six relevant jobs cover account lifecycle (isolated CI database), auth refresh, OTA runtime and standalone artifact contracts, test-role provisioning, mail transport and RBAC. They retain their existing permissions, path filters and checks. The workflow change carries no Android or backend feature.

## 2026-12-18 — Read the recorded B2B assignment before GPS start (#425)

On an authorized Android build, verify the B2B broadcast screen with an isolated assigned mission. While its read is pending, check **Checking vehicle assignment**. A recorded mode without a concrete vehicle must show **Vehicle assignment unavailable** and **Retry vehicle assignment**, with no GPS start. Check the same for an inactive or unavailable mission and when using a previously saved navigation link. Verify the Marketplace vehicle read, Start and Stop separately on an eligible isolated order.

## 2026-12-18 — Verify the moderation queue again on open (#364)

On an authorized Android build, open **Admin → Marketplace Overview → Review P2P Community Offers** with isolated test data. Navigate away and reopen with a delayed read. Verify that cached photos, declarations and decision controls stay hidden while the new read runs. Verify retry after a failed read, the empty message after a successful empty read, and immediate removal of evidence on sign-out. No decision is needed for this check.

## 2026-12-18 — Identify saved private parcel requests after reopening history (#362)

On an authorized Android build, open **Shop → P2P → My private parcels** for the isolated customer and compare saved requests in the same operating zone. Verify each card shows the recorded reference, submission time in the device time zone and readable request status. In a personal session, expand **View private addresses** and compare the saved description. Reopen the screen and verify the same saved details are available without submitting again. Compare a cancelled request and verify the other customer's history stays separate.

## 2026-12-18 — Clear delivery stops when tracking denies access (#396, #426)

On an authorized Android build, open **Live Tracking** with an isolated active order. Verify that **Delivery stops** waits for the current personal read and displays the recorded addresses. In isolation, revoke that session or remove the delivery assignment, and verify that the explicit tracking denial removes the visible stops. A socket outage without authorization denial leaves the independent stops read available. Repeat for an eligible B2B mission and record the exact physical build separately.

## 2026-12-18 — Preserve Railway startup through the legacy config cutoff (#274)

The existing DROPi production service keeps its GitHub source, build commands and migrate-validate-start sequence. Its service settings carry the HTTP readiness path and restart policy. Before removing the root legacy file from `main`, compare the live service settings against [Deployment](../DEPLOYMENT.md). Verify the next Railway deployment's exact commit, startup migration and validation logs, and the health check. Keep Android distribution and the wider promotion criteria open.

## 2026-12-18 — Distinguish missing speed and heading in subscriber tracking (#396)

On a compatible Android build with an authorized isolated mission, open **Live Tracking → Show tracking details** as a subscriber. Verify an absent reading displays **Unavailable** and a measured zero stays visible. Verify reconnecting replays the same availability and labels it last known until a new sample. The server marks legacy zero without proof as ambiguous. Trace storage keeps its existing numeric contract. Record the installed revision and authorized physical result separately.

## 2026-12-18 — Show available GPS measurements on the pilot's screen (#396)

On a compatible Android build with an authorized isolated mission, open **Broadcast Position** and inspect **Last position queued**. Missing speed, heading or altitude should read **Unavailable**, while a reported zero should appear as zero. In controlled testing, invalid coordinates must leave the count and previous sample intact. The pilot display is scoped to the device reading. The existing subscriber and storage contract still uses numeric defaults for absent speed and heading. Record exact device and build evidence separately.

## 2026-12-18 — Browse photos in a Community Offer review (#364)

On a compatible Android build, open **Admin → Marketplace Overview → Review P2P Community Offers** with an authorized reviewer and a pending isolated offer that has at least two photos. Open the primary image and use **Next photo** and **Previous photo**. Check positions, disabled boundary controls, the single-photo case, and recovery when one image is unavailable. Switch the session or refresh the queue and verify that the preview closes before reviewing again. No moderation decision is recorded from navigation.

## 2026-12-18 — Show the recorded status on a recovered private-parcel receipt (#362)

On a compatible Android build with an authorized isolated account, interrupt a successful submission reply. Check that the draft stays intact and **View private parcels** opens its history. Cancel that same request in a second authorized session, then retry the unchanged draft in the first. Verify **Private parcel already cancelled**, the original reference, and one saved request. Also check a normal initiation and a history button pressed after switching accounts.

## 2026-12-18 — Verify private parcel replay over HTTP and MySQL (#362)

The existing account-lifecycle CI scenario uses its isolated customer fixture. It rolls back parcel creation when the audit write fails, discards a successful HTTP reply at the client transport, then checks two concurrent retries against the single stored request and creation audit. It also checks changed details, anonymous and delegated sessions, and a replay after cancellation. This coverage runs against the migrated disposable database. Physical Android acceptance still requires the installed build and authorized testing.

## 2026-12-18 — Retry the same private parcel after an interrupted reply (#362)

On a compatible Android build with an authorized isolated customer, interrupt the first reply after the parcel has been saved. Keep the screen open and submit the unchanged draft again. Verify that the receipt points to the original reference in **My private parcels**, the draft clears once acknowledged, and there is one saved parcel and one creation audit. Verify that a different account cannot replay the first reference. After closing the screen or changing session, review history before starting a new request. Record the installed revision and device result.

## 2026-12-18 — Find a confirmed private parcel submission (#362)

On a compatible Android build, initiate an isolated private parcel as an authorized test customer. Note the request reference and choose **View private parcels**. Check that the same record is marked **Last confirmed submission**, the draft clears, and the status comes from history. Interrupt a submission reply and check that the draft stays open and the interrupted request gains no confirmation marker. In a separate session-change case, verify that a late response cannot clear the draft or show a receipt in the new session. Record the installed revision and device result.

## 2026-12-18 — Refresh saved addresses within a private parcel draft (#362)

On a compatible Android build with an authorized customer, open **Shop → P2P → Private parcel → Choose saved pickup address** or the delivery equivalent. Enter a search, select an isolated address and choose **Refresh saved addresses**. Verify that search survives, an unchanged selection is available after the read, and a changed or removed selection must be reviewed again. Repeat after a failed read and with a previously empty address book. Compare the draft fields before and after the refresh. Record the authenticated device result and installed revision.

## 2026-12-18 — Distinguish tracking telemetry from recorded transport (#425, #396)

With an authorized isolated Marketplace order or B2B mission, open **Live Tracking**. Compare **Recorded transport** with **Show tracking details → Vehicle in position update**. Verify that a missing saved assignment stays unavailable regardless of the telemetry value. Check the last-update timestamp for both a live and a retained stale position. Record the authenticated physical result, runtime and installed revision.

## 2026-12-18 — Reconfirm Community Offer closure after a history refresh (#364)

In **Shop → P2P → My community offers**, open **Close offer** for an isolated eligible offer. Refresh the history or background and resume Android. Verify that the previous confirmation closes. Check that the owner can open a fresh confirmation for a still-eligible offer, and that no closure control appears for a no-longer-eligible offer. Verify that refreshing has no effect on the draft. Record the authenticated device result and installed revision.

## 2026-12-18 — Confirm an interrupted moderation rejection (#364)

On a compatible Android build with an authorized moderator and an isolated pending offer, submit a rejection and interrupt the response after the decision is saved. Verify **Rejection recorded**, the refreshed queue, and one saved decision and audit entry. If the read is unavailable or the rejection belongs to a different reviewer or reason, the screen must leave the result unconfirmed. Verify that a session change suppresses a late result. Record the authenticated Android result and the installed revision.

## 2026-12-17 — Recheck the Community Offer moderation queue on foreground return (#364)

In the authorized test environment, open **Admin → Marketplace Overview → Review P2P Community Offers**. Enter a rejection reason for an isolated pending offer and background Android. Return after the offer is resolved by an authorized moderator. Verify the queue checks its current contents before presenting decisions again and discards the obsolete draft. Interrupt a read to verify **Retry**. Repeat with an offer that remains pending to confirm its draft is retained. Record the authenticated device result and the exact installed revision. The previously delivered [grouped APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50175664641/artifacts/17175210086) includes #725 and #726. This queue change needs a later compatible Android bundle.

## 2026-12-17 — Confirm an interrupted private parcel cancellation (#362)

On a compatible Android build, open **Shop → P2P → My private parcels** with an authorized customer and an isolated initiated request. Interrupt the reply after the server saves cancellation. Verify **Parcel request cancelled** and the recorded cancelled status. Repeat with an unavailable history read and with a known status conflict. Check that the app sends one cancellation, a different session receives no earlier confirmation, and the draft stays intact. Record the authenticated Android result and the installed revision.

## 2026-12-17 — Confirm an interrupted Community Offer closure (#364)

In the authorized test environment, open **Shop → P2P → My community offers** and confirm closure of an isolated eligible offer. Interrupt the reply after the server saves the closure. Check that the existing owner history confirms **Offer closed** for that offer and the public listing disappears after refresh. Repeat with an unavailable history read and with a known status conflict. Verify one closure transaction and isolated session handling. Record the authenticated Android result and the installed revision.

## 2026-12-17 — Group Marketplace and courier history recovery in the internal APK (#103)

Use the [standalone Android APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50152598197/artifacts/17163975702) for `814341b071ae87860f69fe3f4d6276c54d44f075`. Compare **Profile → App information** to that revision. The [emulator result](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50155962164/artifacts/17164701632) verifies installation, the built-in revision and guest/demo paths. With existing authorized roles and isolated data, verify **History** as a Marketplace customer and merchant, and **History → Mission History** as a delivery partner. Interrupt a refresh after loading rows, match the retained-data message and use **Try again**. Test older-page retry and access rejection separately. Record authenticated physical-device evidence.

## 2026-12-17 — Retain Marketplace history after a failed refresh (#103)

In the authorized test environment, open **History** with existing Marketplace customer and merchant roles and a synthetic completed or cancelled order. Pull to refresh or return from the background with the connection interrupted. Check that the already loaded rows are labeled and **Try again** restores the correct **View order** links and older-page actions. A failed older-page read still offers **Retry older orders**, and an access rejection or account switch clears the retained list. Record the authenticated Android result and the installed revision.

## 2026-12-17 — Keep completed courier missions available during refresh (#103)

In the authorized test environment, open **History → Mission History** with a delivery partner account that has completed B2B missions. Pull to refresh or return from the background. Check that the already loaded rows stay visible. Interrupt the refresh, confirm the previous results are labeled, and use **Try again**. Confirm that a failed older page offers **Retry older missions**, and an access rejection or account switch clears the visible results. Record the authenticated Android result and the installed revision.

## 2026-12-17 — Group private parcel saved-address fixes in the internal APK (#362)

Use the [standalone Android APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50128330592/artifacts/17152740030) for `cdb3a045e43769b0ed854bef1784bab60b4bd215`. Compare **Profile → App information** to the revision. The [emulator result](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50131264927/artifacts/17150209711) verifies installation, the built-in revision and guest/demo paths. In an authorized isolated environment, verify **Shop → P2P → Private parcel** for pickup and delivery, including a failed read, a changed address and explicit selection after a later read restores that address. Record authenticated physical-device evidence separately.

## 2026-12-17 — Continue searching during a parcel address recheck (#362)

In **Shop → P2P → Private parcel**, open the pickup or delivery saved addresses and type a search. On return from the background, check that the search remains editable during loading and an interrupted read, and that results and use actions wait for a successful read. With an authorized QA session, change or remove the selected address, confirm its selection clears, then restore it in a later read. Confirm the current address must be selected explicitly and the existing draft stays available. Record Android physical acceptance separately.

## 2026-12-17 — Recheck an open parcel address chooser on foreground return (#362)

Using an authorized test account, select a saved pickup or delivery address in **Shop → P2P → Private parcel** and leave the chooser open. Edit that saved address in another test session while Android is in the background. On return, confirm the prior selection cannot be applied, the parcel draft stays in place, and the changed address must be selected again. Repeat when the recheck fails and verify **Retry saved addresses**. Record the authenticated Android result and the installed revision.

## 2026-12-17 — Group Marketplace and B2B history improvements in the Android APK (#103)

Use the [standalone Android APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50115880009/artifacts/17145283213) for `8cee55ae74b0088ab3739b5820afee6720ff38ea`. The [emulator result](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50119336602/artifacts/17145738131) verifies the installed revision and guest/demo paths. Use existing isolated Marketplace customer and merchant roles to check pull-to-refresh and foreground return in **History**. With an authorized delivery partner test history spanning more than one page, open **History → Mission History**, use **Load older missions**, and verify the loaded rows remain after a next-page error. Record the APK SHA-256, device model, Android version, test role and results. Authenticated physical acceptance has its own evidence.

## 2026-12-17 — Page older completed B2B missions (#103)

In the authorized test environment, open **History → Mission History** with a delivery partner account that has more than one page of completed B2B missions. Use **Load older missions** and verify that equal timestamps are ordered by mission ID. Interrupt the next page, confirm the visible rows remain, and use **Retry older missions**. Record the authenticated Android result and the installed revision.

## 2026-12-17 — Refresh Marketplace order history (#103)

In the authorized test environment, open **History** as a Marketplace customer or merchant. Pull the list down to refresh, then background and reopen the focused screen after a test order reaches a terminal state. Verify the current order appears and repeat while **Load older orders** is in flight. Record the authenticated Android result and the installed revision.

## 2026-12-17 — Group the recovered offer marker and expiry time zone in the Android APK (#362, #364)

Use the [standalone Android APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50077656158/artifacts/17129431653) for `4e6e1a2073d71c068883390410d948ce213f0a9e`. The [emulator result](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50081954088/artifacts/17130278418) verifies the installed revision and guest/demo paths. In the authorized test environment, open **Shop → P2P → My community offers → Check previous submission**, then match the receipt number to the card marked **Recovered submission**. Compare a saved offer's expiry in two device time zones and confirm the displayed local time and UTC offset refer to the same saved instant. Record the APK SHA-256, device model, Android version, existing test role and results. Authenticated physical acceptance has its own evidence.

## 2026-12-17 — Show the time zone for Community Offer expiry (#362)

In **Shop → P2P**, choose an expiry date and check the local time and UTC offset in the field. For a saved test offer, change the device time zone and reopen **My community offers**. The displayed time and offset should follow the device while the saved expiry instant stays fixed. Record the authenticated Android result and the two time zones.

## 2026-12-17 — Identify the recovered Community Offer in its owner's history (#364)

In the authorized test environment with two same-title offers, use **Check previous submission** after an interrupted confirmation. Compare the number in the receipt with the single card marked **Recovered submission**. Repeat by retrying the submission with an edited draft, and check that the draft stays available. A new successful submission clears the marker, and a different session does not display it. Record the authenticated Android result separately.

## 2026-12-17 — Group the Marketplace and Community Offer receipt fixes in the internal APK (#103, #364)

Use the [standalone Android APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50054214627) for `1755f848074d11ee74b9e7fc0186dfe43573f3a5`. Record the installed revision shown in **Profile → App information** before authenticated device testing. In **Cart → Check previous order**, verify network retry and same-account re-login. In **Shop → P2P → My community offers → Check previous submission**, verify the retry after storage fails and the missing-attempt state. The [emulator result](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50057224080) verifies the packaged revision and guest/demo paths. Keep authenticated device acceptance and Play distribution open.

## 2026-12-17 — Keep the Community Offer receipt check available after a storage error (#364)

In the authorized test environment, fail the first read of the saved submission attempt on reopening **Shop → P2P**. Under **My community offers**, retry **Check previous submission**. A recovered local attempt reads its server receipt without submitting again. If storage confirms that no attempt exists, DROPi hides the check and explains that there is no attempt on this device. The draft stays intact. Record physical Android acceptance separately.

## 2026-12-17 — Keep Marketplace checkout confirmation in its initiating session (#103)

In the authorized test environment, start **Cart → Check previous order**, then change sessions while the read is pending. A result from the old session must not open an order or display an alert, even after signing back into the same account. Repeat after **View order** is offered and verify a current-session receipt still opens the saved order. If a read fails offline, reconnect and check again with the same attempt. Keep the existing cart and account-scoped attempt. Record physical Android acceptance separately.

## 2026-12-17 — Compare the installed bundle revision on Android (#103)

Reuse the [grouped standalone APK build](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50016102488) for `92072987afb9a418087df993432d1041b1645225`. The emulator starts the Customer visual demo, opens **Profil → App information**, checks **Built-in bundle** and compares the displayed revision with the APK build source. Historical owner APKs without a revision continue to run the original smoke steps and report that the panel comparison was skipped. The emulator acceptance does not require a new APK, QA account, or write to customer data. Record authenticated physical Android acceptance separately.

## 2026-12-17 — Verify the revision embedded in the standalone Android APK (#103)

Check the build log for **Verified embedded app revision**. The build compares `assets/app.config` inside the compiled APK with the GitHub source commit before upload. For device acceptance, compare the revision shown in **Profile → App information** and record the result on the exact APK.

## 2026-12-17 — Identify the running Android bundle (#103)

In **Profile → App information**, compare the running bundle revision with the APK build SHA or the downloaded update ID with its EAS manifest. Check that the standalone APK labels its built-in bundle and that a compatible OTA labels a downloaded update. Record those observations separately from physical acceptance.

## 2026-12-17 — Standalone Android APK verification (#468, #103)

Use the existing emulator workflow for the exact successful standalone APK run on main. Check the GitHub archive digest, APK hash, package and signing certificate in its evidence. Repeat the emulator smoke on the grouped APK when storage and runner quota permit. Record signed-in physical Android acceptance on the exact APK separately.

## 2026-12-17 — Recover a Community Offer submission (#364)

On compatible Android, interrupt the confirmation after an isolated submission commits. Restart, open **Shop → P2P → My community offers → Check previous submission** and verify the recorded status. Check a failed read, an unconfirmed attempt, retry with an edited draft, and the same-device account boundary. Record physical Android acceptance separately. Existing moderation, food declarations and offer limits apply.

## 2026-12-17 — Check a previous Marketplace order from Cart (#172, #103)

On compatible Android, interrupt the confirmation of an isolated checkout after it commits and restart the app. Open **Cart → Check previous order → View order** without re-entering the address. Check the same order opens, the cart stays available and an unconfirmed attempt offers another read. Test the same-device account boundary and physical acceptance separately.

## 2026-12-17 — Recover a Marketplace order after losing the checkout response (#172, #103)

On compatible Android, interrupt the response to an isolated checkout after it commits. Reopen **Cart**, enter the same delivery address if the app restarted, tap **Place order** and confirm the same order opens. Repeat with edited details and verify the edited cart is kept. The isolated HTTP/MySQL test checks simultaneous requests, account scope, stock, audit and merchant notices. Physical acceptance remains open.

## 2026-12-17 — Open the Marketplace order from its Android status push (#173)

On compatible Android, tap a new Marketplace status push with the intended customer or merchant's signed-in session. Check the existing order details on a warm and cold launch. Repeat after changing accounts and verify the link stays closed. Automated tests cover response replay, account binding, provider data formats and session cleanup. Physical push receipt and navigation remain open.

## 2026-12-17 — Find Marketplace orders after the courier accepts (#103)

On compatible Android, open **Store → Order Queue → In delivery** with the owning merchant account. Check Accepted, In Delivery and Fallback against their saved order details. Use **Load older orders** and switch back to **Preparation**. The backing HTTP/MySQL test covers account isolation, cursor order and separation from ready and completed orders. Physical acceptance remains open.

## 2026-12-17 — Reopen completed and cancelled Marketplace orders as a merchant (#103)

On a compatible Android build, open **History → View order** for completed and cancelled Marketplace cards with the owning merchant account. Check the recorded items and Verified History. The customer uses the existing customer detail route and the courier uses Mission History. HTTP/MySQL verifies merchant access to both closed statuses and denies another order. Physical acceptance remains open.

## 2026-12-16 — Show verified Marketplace order history to merchants (#103)

On a compatible Android build, open **Store → Order Queue → Order details → Verified History** as the owning merchant and verify recorded transitions and retry states. The shared section renders the same ordered audit events already used in customer details. HTTP/MySQL verifies owner access and denies a different merchant. Physical acceptance remains open.

## 2026-12-16 — Confirm a saved Marketplace delivery proof on retry (#103)

In isolated HTTP/MySQL, send simultaneous completion requests with equivalent proof fields. Verify both return the same saved proof ID, with one completion event, one status audit and one notice per participa…26565 tokens truncated…n. The last received position and its timestamp stay visible while the stream recovers.

After publication, use a synthetic B2B mission with an eligible test assignment. In mission supervision, interrupt the test telemetry and confirm the last sample is marked LAST KNOWN. Restore the connection with Retry tracking and check that LIVE returns only after a fresh sample. Map routing and recorded endpoints remain tracked in #396/#426.

### 2026-12-04 — Restore authenticated Community Offer photo review and queue refresh (#364)

A mobile Chromium run against the DROPi server and an isolated migrated MariaDB database reproduced two moderation defects. Private image requests lost their authorization header on web. A recorded moderation decision left the resolved offer visible because invalidation missed the active reviewer query key. The moderation thumbnails and expanded photos now use the same authenticated Expo Image approach as owner history, with image caching disabled. An acknowledged decision refreshes the exact active reviewer query.

A synthetic moderator verified seller declarations, private photo preview and retry after interruption, approval, rejection with a reason, the expiry block, and the persisted moderator audit events. A separate customer was denied access to the pending media and the moderator queue. Physical Android acceptance and consumer acknowledgement remain open.

### 2026-12-04 — Public notice for account email (#78)

The public privacy page takes the account email provider from the same configuration resolver as verification and recovery. Both Gmail transports identify Google and the Resend transport identifies Resend. The privacy contact still comes from the owner's public contact setting. Provider credentials and the sender mailbox are never inserted as contact information.


### 2026-12-04 — Private parcel address confirmation on Android and web (#519)

Reconciled the existing parcel draft with the customer-scoped Community Offer history and expiry workflow. A customer who selects a saved address that would replace entered text can keep the draft or confirm in the expanded parcel row on either platform. Editing an address, leaving the row or changing customer clears the pending choice.

### 2026-12-04 — Refresh private parcel history from the existing P2P screen (#362, PR #519)

The **My private parcels** heading offers **Refresh private parcels** after the first read. A paused or failed read offers **Retry private parcels**. Both use the signed-in owner's existing history query and keep the parcel draft intact.

After a verified Android release, open **Marketplace → P2P → My private parcels** with an approved synthetic customer. Refresh existing QA history, verify the progress label, and check retry after an interrupted read. Check that the draft and the account boundary are preserved. Leave the draft unsubmitted and existing requests unchanged. Promotion remains subject to #476.

### 2026-12-03 — Validate the weight as entered on private parcel drafts (#362, PR #519)

Private parcels accept a weight written in digits from 1 through 50,000 grams. The form checks the entered text before converting it, so pasted values such as `1e3`, `0x10` and `1,000` show the weight guidance and preserve the draft. The existing server limit still validates the resulting whole-gram number.

After verified Android publication, open **Marketplace → P2P → Private parcel** with a synthetic draft. Paste `1e3` and verify that the submission stops at **Invalid weight**. Replace it with `1000` and leave the draft unsubmitted.

### 2026-12-03 — Validate private parcel weight before submission (#362, PR #519)

The form shows the accepted range from 1 to 50,000 whole grams under the weight field. Invalid input is rejected before the request is sent. Android and the existing server rules share the same limit.

After Android publication, open Marketplace → P2P → Private parcel. With a synthetic draft, enter 50,001 grams and verify that the app rejects the submission before sending and preserves the draft. Correct it to 50,000 grams and leave the draft unsubmitted.

### 2026-12-03 — Scope the private parcel draft to the current account (#362, PR #519)

The P2P screen remounts on account changes so the parcel addresses, description, weight and confirmation state start fresh. The address replacement callback and parcel result alerts expire when that screen unmounts. An outstanding request still reconciles the originating owner's history.

After publication, use two authorized QA customer accounts. Enter addresses, a description and a weight without submitting. Leave an address reuse confirmation open, switch accounts, and return to P2P. Check that the second account opens a fresh draft and that confirming an old prompt, if it remains visible, leaves the current form alone. If account switching requires leaving the screen, verify the fresh draft on return.

### 2026-12-03 — Confirm private parcel cancellation (#362, PR #519)

Cancel request opens a confirmation on the history card. Keep request dismisses it. Confirm cancellation sends the authenticated account and request ID, and the server applies the existing owner and initiated-status checks. Installed clients can still use the original request shape.

After publication, open P2P → My private parcels as a customer with a synthetic initiated request. Choose Cancel request and then Keep request to check that the status stays initiated. Repeat with Confirm cancellation and verify the recorded cancelled status.
### 2026-12-04 — Existing QA accounts and release evidence (#379, #364)

The release check for `dc39954b` verified the production health endpoint and a normal login plus protected profile read for `human.customer`. The server returned the matching C1 customer and a verified email flag. The QA inbox separately received a recovery message. See the [production verification on #516](https://github.com/caliofmarian-ai/dropi-mobile/pull/516) and the [QA sender run](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/47368876847). The physical Android buyer/moderator checks and the Delivery Partner reset have their own acceptance criteria. Continue with existing canonical roles and approved QA data.

### 2026-12-04 — Show Community Offer expiry with its time in Marketplace (#364, PR #513)

Community Offer cards and the food declarations panel show the recorded offer expiry in the phone's local date and time. The seller's use-by or consumption date remains a separately labelled declaration.

After an authorized Android release, open **Marketplace → Community offers → View food declarations** on an approved synthetic food offer. Compare the card and panel expiry with the stored instant in the phone's timezone and verify that the food date appears under its own label. This read-only display adds no service or native dependency. Promotion remains subject to #476.

### 2026-12-03 — Make missing seller food declarations visible (#364, PR #513)

Marketplace food disclosures now flag missing required details on eligible legacy offers and label blank values as **Not provided**. A prepared item still displays its use-by field when the seller left it blank. An absent optional date on other food offers is omitted. The panel retains the seller's recorded values and the existing offer eligibility checks.

After verified Android publication, open **Marketplace → Community offers → View food declarations** on an authorized synthetic fixture with missing allergen information. Check that the warning appears and Allergens shows **Not provided**. Compare with a complete fixture and a non-prepared item with no use-by date.

### 2026-12-03 — Clear food declarations when leaving their Marketplace context (#364, PR #513)

Food declarations stay scoped to the Marketplace visit, account and zone in which the consumer opened them. Returning to Marketplace shows the current offer list. The consumer can reopen the panel for a currently visible offer, which starts a listing-specific check.

After publication, open food declarations for a synthetic approved offer. Leave Marketplace and reopen it. Verify that the list is visible without the old panel. Repeat with another authorized account in the same zone and with a different zone. Open a currently eligible offer and confirm the panel checks the selected listing again.

### 2026-12-02 — Marketplace return from food declarations (#364, PR #513)

The listing detail must still resolve to an approved, unexpired food offer in the current zone. Dismissing the panel refreshes the Marketplace Community Offers page so an offer removed while the panel was open is also removed from discovery. Regression coverage includes the Close button, Android Back and suppression of the cached cards during refresh.

After promotion and Android delivery, verify on a test account and synthetic fixtures. Open Marketplace → Community offers → View food declarations, withdraw the fixture through test moderation, return to the foreground and check that the panel reports the offer unavailable. Close the panel and verify that the withdrawn offer also disappears from the list. Record Android acceptance in #364.

### 2026-12-04 — Integrate the Community Offer moderation queue (#364, PR #516)

Reconciled the moderator queue with the owner expiry and protected photo handling from #510. Moderators can see why a pending listing cannot be approved, inspect photos and saved seller declarations, and retry a failed queue read. The decision still requires the current moderator session. The server rechecks expiry and listing state when writing. Phone acceptance uses an authorized moderator and an existing QA listing. Leave the offer pending. Governed buyer acknowledgement remains open.

### 2026-12-04 — Refresh Community Offer approval at expiry (#364, PR #516)

The review queue refreshes its approval state at the next recorded offer expiry and when Android returns to the foreground. The shared policy still validates each approval at tap time and on the server.

After an authorized Android release, open **Review P2P Community Offers** with an authorized QA role and a synthetic pending offer near expiry. Leave the queue open or background Android until expiry, then verify the blocking reason and disabled **Approve** while leaving the listing pending. Promotion remains subject to #476.

### 2026-12-03 — Retry moderation photo evidence in place (#364, PR #516)

An authorized moderator can retry an image load inside its expanded preview after a connection failure. The retry requests the same photo through the existing authenticated media source. Offers whose photo source is unavailable still report **Photo unavailable**.

After verified Android publication, open **Marketplace administration → Review P2P Community Offers** with a synthetic offer. Interrupt only its photo response, open the photo preview, then restore the test feed and press **Retry photo**. Confirm that the same photo appears and that the offer remains pending for review.

### 2026-12-03 — Reconcile an unconfirmed moderation decision (#364, PR #516)

An unconfirmed decision triggers a fresh read of the current reviewer’s queue. Review controls stay hidden until that read succeeds. A rejection draft can reappear when the offer remains pending. Retry reads the queue, while the moderator chooses whether to send another decision.

After verified publication, open Marketplace administration → Review P2P Community Offers. Use an authorized synthetic fixture to test a lost decision response. If the fixture decision was saved, the offer disappears after refresh. If the fixture remains pending, its review actions return and the rejection reason stays available. A failed refresh offers Retry.

### 2026-12-03 — Keep the rejection reason on its offer (#364, PR #516)

In P2P Community Moderation, each newly opened rejection form starts blank. The app checks that the reason belongs to the selected offer before sending the decision and ignores a second submission while the first is running.

After publication, open the queue as a test moderator with two synthetic offers. Start a rejection reason for the first offer and then open Reject on the second. Its reason field should be blank. Confirm the second with a distinct reason and verify that the decision contains that reason and the second offer's ID.
### 2026-12-04 — Dedicated Gmail sender on Railway Pro

The owner uses the free Railway web address and the existing DROPi Google mailbox. The `gmail_smtp` transport connects directly to Gmail using the Railway Pro service credentials and the same verification and recovery templates. See [sender configuration and the production receipt check](../docs/GMAIL_TEST_SENDER.md). Production activation and inbox receipt must be verified against a deployed version.

### 2026-12-04 — Refresh Community Offer history after an acknowledged write (#362, PR #510)

In a mobile-width Chromium run with a migrated, isolated MariaDB instance, submitting a synthetic donation returned a listing ID but the owner’s history stayed empty. Refreshing manually showed the row and its stored local expiry, while the thumbnail requested the web host and returned HTTP 404. The app now invalidates the signed-in owner's history using the tRPC input key after creation and closure. Its history thumbnail uses the configured P2P media endpoint and the signed-in session. Historical external HTTP(S) photo URLs receive no session header.

On the corrected branch, Chromium at 390 × 844 selected the next day in Asia/Manila and submitted a synthetic donation with a photo. Owner history refreshed automatically and the private thumbnail loaded. A second customer’s history excluded the row. Another fixture crossed its eleven-second deadline while the page was open. The owner's card changed to Expired and the public API stopped listing it. Keeping an offer preserved its status, confirming closure updated it, and retrying an interrupted history read restored the rows. The calendar exposes the selected date and expanded control to web assistive technology. Physical Android acceptance is still open.

### 2026-12-04 — Package the standalone APK for ARM phones and the x86-64 emulator

The [startup diagnostics](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/47349492481) showed SoLoader searching for `lib/x86_64/libreactnative.so` after an ARM-only APK was installed on the x86-64 emulator. The standalone workflow adds x86-64 alongside both existing ARM architectures and verifies each library before upload. The smoke workflow installs for the emulator's primary ABI. Android device acceptance still requires installing the same APK on an authorized physical ARM phone.

### 2026-12-04 — Capture Android startup evidence after a smoke assertion fails

The [rerun after #526](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/47347983727) booted Android and reported a successful installation of the standalone APK from `76b1a98c`. The smoke script timed out waiting for **Register →**. The next rerun keeps the failing assertion and attaches the launch response, screenshot, UI tree, foreground activity and crash buffer from the clean emulator. Reuse the same APK to identify what the application displayed before considering another build.

### 2026-12-04 — Android emulator discovery for the standalone APK

The [owner APK smoke run](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/47340439377) downloaded the exact APK, then timed out before installation because the emulator could not find `dropi-smoke`. The workflow gives the Android tools one shared temporary AVD directory and checks discovery before waiting for a device. Use the existing owner APK build when testing this change. Retain the APK hash and emulator evidence, and record physical Android acceptance separately in #468.

### 2026-12-04 — Verification email delivery feedback

Registration reports whether the email provider accepted its verification message. A rejected message leaves the new account available for another request. A signed-in, unverified user can reopen verification from Profile, including after signing out and back in. Clients talking to an older server show neutral instructions. Accounts requiring operator approval keep their existing activation gate. Concurrent retries reserve the next verification credential by checking the previous digest, expiry, unverified status and persisted session. Delayed failures clean up only the exact credential that failed. Provider diagnostics use fixed categories and omit the response text, recipient, credentials and message contents. An HTTP success on signup or an accepted email does not establish inbox delivery.

On the Android release containing this change, use an authorized isolated customer account. After a controlled sender rejection, verify that **Verify Your Email** explains that the account already exists. Sign out and sign back in to the same account, then open **Profile → Verify email address → Request a new code**. Complete verification with a code received in the authorized QA mailbox after the DROPi sender is verified. Record the app build, device, inbox result and whether the Profile verification action disappears.

### 2026-12-04 — Public privacy and account deletion resources

The backend serves the public DROPi policy at `/privacy` and a first-party authenticated erasure form at `/delete-account`. The form uses the same DROPi login and protected erasure procedures as the app and keeps the session only in memory. Set `DROPI_PRIVACY_CONTACT_EMAIL` to an owner-confirmed, monitored address for receiving these requests. Without a valid address the policy returns HTTP 503, and password-account users can still complete erasure from the website. Externally requested erasure needs ownership verification and fulfillment by the operator. A request email alone does not erase records. The signed-in app also provides self-service erasure. That transaction removes the username and account-owned media bytes, including photos and verification documents. In isolated MariaDB and Chromium, a password user completed erasure from the public page with the email unset. The media regression confirms the erased user’s photo URL returns 404 while another account’s photo still returns 200. For release acceptance, verify receipt and fulfillment of a controlled request in the deployed service, actual recipients and retention for enabled features, and the applicable processor and prior-storage erasure arrangements.

### 2026-12-04 — Restore email verification during customer registration

Registration with the previously migrated schema inserted an account and then returned HTTP 500 while writing its 69-character verification digest. Migration `0024_email_verification_digest` widens the nullable token column. Initial registration now writes the identity, digest and expiry together. A previously created customer can log in and request a new verification email.

An isolated SQL database and the HTTP router exercised registration, email verification, login, and resend after failed initial delivery. The mail adapter captured messages locally. After reviewed promotion, verify the migration in Railway and repeat the flow on Android using the authorized QA mailbox. Account responses now share an explicit profile field list across registration, sign-in, current user, profile edits, the user directory and Phantom session switching. The HTTP regression checks the returned field set using disposable accounts.

In mobile-width Chromium, a customer registered through the Expo interface, confirmed the captured email code, opened their dashboard, refreshed, signed out and signed back in. The browser now sends the active DROPi session with authenticated API requests. A late verification response can update only its originating session. This run used an isolated database and captured mail. Physical Android acceptance is pending.

### 2026-12-04 — Activate main promotion rules (#476, PR #512)

GitHub activated [ruleset #28746677](https://github.com/caliofmarian-ai/dropi-mobile/rules/28746677) at 12:37 UTC. A pull request based on the latest `main` and a successful `Run DROPi test suites` from GitHub Actions are required. The ruleset has no bypass actors and blocks branch deletion and force pushes. The owner selected the single-maintainer process with zero required external approvals. Record the technical findings and test evidence in the PR on its exact head before merge. This supersedes the pending activation and independent-approval steps in the earlier handovers below.

### 2026-12-04 — Rehearse P2P with the moderation queue (#476, PR #512)

Rehearsed the current #510, #513, #516, #517 and #519 together on main `5921203b7d1475bb088b01ca57f34a4bef73d573`. The [deployment runbook](../DEPLOYMENT.md#repetiția-p2p-din-4-decembrie-2026) records the exact revisions and the resolutions for account-scoped offer confirmation, public discovery, private parcels and moderation price evidence. The combined local tree passed 598 tests with one existing skip, TypeScript, server bundling and the Android JS export.

GitHub still reported main as unprotected and #510 had no review. Verify both gates on the current revisions before promoting #510. The previously delivered Logistics APK remains tied to the same main revision. Physical acceptance remains open in #468.

### 2026-12-03 — Validate the combined P2P candidates (#476, PR #512)

Rehearsed the current #510, #513, #517 and #519 together on main `5921203b7d1475bb088b01ca57f34a4bef73d573`. The [deployment runbook](../DEPLOYMENT.md#repetiția-p2p-din-3-decembrie-2026) records the exact revisions and how to reconcile expiry, public offer revalidation, saved price and account-scoped parcel controls. The rehearsal passed 579 tests with one existing skip, TypeScript, server bundling and the Android JS export.

The next promotion starts with #510 after the ruleset and independent review are verified. The last published standalone APK continues to correspond to the Logistics checkpoint. Physical acceptance remains open in #468.

### 2026-12-03 — Rehearse overlaps in the M1 promotion queue (#476, PR #512)

Pairwise Git merges confirmed code or test overlaps between #510 and #517/#519, #513 and #517, and #514 and #515/#518. The deployment runbook records the behavior to preserve in each case. The exact heads and rehearsal results are recorded in #512.

Verify active rules on main and an eligible independent approval before promotion. After the first merge, rerun the rehearsal with the new main and the latest head of the candidate being reconciled.

### 2026-12-04 — Keep Community Offer closure with the confirming customer (#362, PR #510)

The app includes the confirming customer in the closure request. The server checks it against the authenticated session before reading or writing listings. Older clients still use the authenticated owner's existing closure path. If the account changes while the request is in flight, its error stays off the new customer's screen.

After an authorized Android release, use approved synthetic accounts in **Marketplace → P2P → My community offers**. Confirm closure and check that the original owner sees the persisted status. If the request fails while switching accounts, the newly signed-in customer should see neither the previous offer nor its error. Verify #476 before promotion and record device acceptance separately.

### 2026-12-04 — Restore Marketplace coverage in C1 certification (#362, PR #510)

The C1 certification workflow now runs the existing Marketplace policy and controls contract suites in its Node test step. Both test files trigger certification when changed. Vitest had accepted the previous command even though two obsolete Marketplace paths matched no files.

Before promoting #510, verify the current CI results, the active main ruleset in #476 and an eligible independent approval. Preserve both Marketplace suites in the C1 workflow when reconciling the remaining P2P candidates. This workflow change requires no separate Android build.

### 2026-12-03 — Keep Community Offer drafts with the signed-in customer (#362, PR #510)

The P2P screen starts a fresh draft when the customer changes. A photo selection or preparation that finishes after the old screen unmounts cannot submit that draft. New Android requests include the draft's customer ID and the server matches it against the authenticated session before writing. Older clients can still omit that field and use their authenticated account.

After an authorized Android release, open **Community Offers** with a synthetic customer account. Set an expiry and attach a photo, then switch to a second synthetic customer. Verify the form starts empty and that the second account has no offer from the previous draft. Return to the first account and verify the normal moderation submission using only approved synthetic data.

### 2026-12-03 — Confirm closure from Community Offer history (#362, PR #510)

The Close offer button opens an inline confirmation on the owner's card. Keep offer dismisses the prompt. Confirm closure uses the existing owner-scoped operation and refreshes the recorded state.

After publication, verify both paths using a synthetic pending or approved offer in My community offers. Check that Keep offer preserves the recorded state and Confirm closure displays Closed.

### 2026-11-30 — Community Offer expiry (#362)

The existing Customer → Marketplace → P2P → Community offer form uses a local date picker. Past dates are disabled, a selected date expires at 23:59:59 in the device timezone at selection, and the client checks the instant again after photo preparation before sending it via `createCommunityOffer`. The server retains its strict future-instant validation. This slice requires no native dependency. Other #362 requirements remain open.

PR #510 also locks expiry selection and repeated submit taps from the start of photo preparation through the mutation. The lock clears on success, preparation failure, or an expiry that passes during preparation. Verify the C1 and full test workflows on the current PR head and the promotion rules in #476 before merge. For Android acceptance, open **Offer expiry**, check that earlier days are disabled, then pick and change a future date without submitting a real listing. Record the installed channel/runtime or standalone artifact and the owner’s phone result separately.

In **My community offers**, use an existing QA offer to verify the local date
and time of its saved expiry. A pending or approved offer shows **Expired**
once its deadline passes, including when the app returns to the foreground.
Verify that each authorized QA account sees only its own history. After a
failed read, restore connectivity and use **Retry offer history**. An
empty, successfully loaded history has a separate message.
Closed and rejected offers retain their recorded status.

On 2026-12-01 PR #510 added **Refresh offer history** beside the owner history
heading. It rereads moderation status and refreshes the expiry clock without
changing the draft. A paused or failed read shows **Retry offer history**.

On 2026-12-01 PR #510 added a final expiry check inside the existing offer and photo transaction. When saving reaches the deadline, the transaction aborts and the draft stays on screen. Exercise the boundary with the synthetic clock regression. On Android, verify that an expiry error leaves the fields available for editing only in an authorized QA flow.

The same PR gives feedback for **Close offer** in owner history. With an authorized synthetic listing, verify the in-progress label and recorded closed status after acknowledgement. If the response cannot be confirmed, check the refreshed status or use **Retry offer history** after reconnecting.

On 2026-12-02 PR #510 scheduled refresh at the closest displayed expiry.
With an existing authorized QA offer close to expiry, leave the form open
and check that the saved offer changes to **Expired** at its deadline.

On the same candidate, use an authorized synthetic listing to verify a stale
owner history after moderation rejects the listing. **Close offer** should show
**Offer status changed**, then the refreshed history should show the rejection.
A repeated close for an already closed listing acknowledges the stored closure.

### 2026-11-30 — Logistics Network (#468)

The #468 change uses a governed-unavailable state in the existing Logistics tab.
It removes synthetic station and fleet values and action controls. The operational
registry and availability work remain in #258/#259. The regression contract
covers the existing role navigation, visible state and absence of demo controls.

Verify the exact PR commit and the Android delivery path. The EAS development
channel and the standalone owner APK require separate evidence. For Android
acceptance, use a role that sees **Logistics** and check for **Live network
unavailable**, with no live station figures or dispatch controls.

### 2026-11-30 — C1 courier transport and GPS broadcasting (#425)

The Mission Radar now reads the recorded C1 courier vehicle. An ordinary order
without a matching persisted assignment shows an unavailable or pending vehicle.
The designated #380 fixtures preserve their explicit QA vehicles. The C1 pilot
WebSocket checks the active order and its recorded vehicle before accepting
broadcasts, and attributes telemetry to that server-side vehicle.
GPS startup can be cancelled while the app waits for permission, socket
authorization or the location watch. Leaving the broadcaster or changing
session stops the socket and location watch. A cancelled watch that resolves
later is removed before it can transmit.

Local TypeScript and 526 tests passed with one existing skip.
Verify the Railway revision first, then Android delivery and the owner device.
Compare a regular unassigned C1 order with the designated QA van and drone.
Check that the ordinary order offers no vehicle-specific broadcast action, and
that the QA delivery still broadcasts with its recorded type. The B2B vehicle
contract and legacy order-view cleanup remain open in #425.
Also cancel a pending startup and verify it stays off. Leave the screen during
an authorized QA broadcast and verify that the subscriber stops receiving
fresh positions.

On 2026-12-01 PR #515 bounded the socket and location-watch startup to 15
seconds. If either stalls, the screen shows the timeout and makes Start
available again. A watch that resolves after timeout is removed. Verify this
in the authorized QA flow after Android publication.

On 2026-12-02 PR #515 redirected the B2B broadcaster's completion action
to **Record delivery proof**. After publication, open the proof form from an
authorized synthetic broadcast, verify the existing reception-method options,
then go back without submitting a completion.

On the same candidate, use an authorized synthetic broadcast with a delayed
first GPS fix. Verify **WAITING FOR GPS**, then **GPS ON** and **Last position
queued**. When the test connection closes unexpectedly, verify **OFF** and
the reconnect message. A manual stop closes the socket without showing a
connection error.

| Câmp | Valoare |
|------|---------|
| **Platformă** | ChatGPT Work / Codex |
| **Data** | 2026-09-13 |
| **Branch activ** | `main` (canonical base) — no active Passenger Mobility implementation branch |
| **Agent** | Codex |

### 2026-11-30 — Marketplace order transport display (#425)

The candidate from `5921203` adds a nullable recorded transport assignment to the existing C1 order reads and uses it in customer and merchant views. The older standalone response shape still works. Missing assignment, including a fallback without a vehicle contract, uses neutral UI copy. Partner execution and B2B are outside this slice.

Recheck the exact PR head and #476 before promotion. After release, open **My Deliveries** and an existing authorized test order as Customer, or open the order from **Order Queue** as Merchant. Verify the unavailable message for an unassigned order without submitting a test operation against real data. For an active customer QA order, open **Open live tracking** from the list and order detail. The status card reports that delivery is in progress. The tracking screen shows current ETA only when available from its stream.

On 2026-12-01 PR #511 added order read recovery for those screens and **History**. Verify an existing authorized synthetic account or order with a healthy connection, then reopen or refresh offline and check the unavailable message with **Try again**. Restore connectivity and confirm that retry restores the authorized records. A successful empty list still shows its empty state. Use the PR checkpoint for exact checks and publication status.

On the same candidate, open **Merchant → Order Queue → Order details** with an authorized synthetic order. The screen should explain that in-app issue reporting is unavailable. The existing preparation actions should appear according to the order status.

On 2026-12-02 PR #511 added independent retry states for the two evidence sections in **Customer → My Deliveries → Order details**. With an authorized synthetic order, verify a successful empty history, then have the QA environment fail each evidence read while the order details remain available. Verify that only the affected section offers **Try again** and that retry restores its recorded evidence after recovery.

In the same view, verify existing authorized QA orders in cancelled, fallback and completed states. Order Progress shows the saved status and Verified History shows available records. A terrestrial order in execution shows **In Delivery**.

### Sesiune curentă (C1 Passenger Mobility + corpus juridic canonic) — reconciliere post-merge 2026-09-13

**Scop acceptat de Project Owner:** planificare pentru România și Filipine, cu model juridic hibrid per jurisdicție; documentație canonică + UX + plan tehnic/backlog, fără implementare runtime. Legile, ordonanțele, regulamentele, procedurile și sursele oficiale folosite pentru produs trebuie păstrate, versionate și trasate în repository, iar lipsurile trebuie să blocheze explicit designul dependent de lege și operarea.

**Decizii produse:**

- Passenger Mobility este un serviciu distinct în C1, nu un canal nou și nu o extensie a comenzilor/livrărilor de colete.
- După implementarea shell-ului, Passenger Mobility rămâne vizibil ca ramură C1 chiar înainte de autorizare; starea implicită este `catalog_locked`, cu mesaj explicit „autorizare în curs” și fără colectare de locație, traseu, pasager sau plată.
- Activarea este etapizată: `catalog_locked → onboarding_open → pilot_only → public_live`; onboardingul, cererile, ofertele și pornirea cursei au porți independente și fail-closed.
- Același cont păstrează rolurile existente; autorizarea pentru `parcel_ground`, `parcel_drone`, `passenger_car` și `passenger_tricycle` este separată și scoped la persoană, operator, vehicul, jurisdiction pack, zonă și timp.
- `users.isVerified` și un permis de conducere aprobat nu pot conferi dreptul de a transporta persoane.
- C2 Passenger Mobility este rezervat/dezactivat. C3 exclude taxi, ride-hailing, transport medical/pacient și urgență.
- România folosește un pack separat pentru transport alternativ cu autoturism; platforma, operatorul de transport, șoferul și mașina sunt actori juridici distincți.
- Filipine folosește pack separat TNC/TNVS pentru autoturism. Tricicletele rămân `disabled_legal_gate` până la selectarea LGU-ului exact din Zone 0 și confirmarea scrisă a regulilor locale.
- Capacitatea de pasageri este minimul dovedit de înmatriculare, autorizație/franciză, asigurare, regulă locală și plafon de siguranță; aplicația nu presupune automat 1–2 locuri la tricicletă.
- În prima versiune, un partener/vehicul nu poate avea simultan o cursă DROPi și o misiune DROPi de colet activă.
- Legea în vigoare și autoritatea competentă rămân autoritatea externă; repository-ul este evidența canonică DROPi a sursei/versionării, interpretării, aprobării, implementării și revalidării.
- Regula obligatorie este „no source → no approved requirement → no law-dependent design/enablement”; sursele lipsă, vechi, contradictorii sau marcate doar pentru cercetare sunt fail-closed.
- Autorizarea companiei/pieței/serviciului și autorizarea partenerului/persoanei/operatorului/vehiculului sunt două porți independente. Compania se poate autoriza și lansa etapizat per țară, entitate, serviciu, vehicul și zonă; nu există „autorizat pentru toate”.
- Cerințele de stat sunt etichetate separat de politicile DROPi/asigurătorului. Nu există în corpusul curent dovada unui atestat de stat universal pentru curierul pe bicicletă obișnuită; instruirea și asigurarea pot fi totuși reguli interne/contractuale.
- Pagina ARR capturată are o contradicție: secțiunea română indică CAEN 4933, iar cea engleză încă 4939. Niciun cod nu va fi hardcodat fără confirmare scrisă ONRC/ARR și analiza rolului juridic exact.

**Documente create/actualizate:**

- `canonical/PASSENGER_MOBILITY.md` — canon v1.1.0, planning/not live;
- `docs/research/PASSENGER_MOBILITY_LEGAL_BASELINE_RO_PH.md` — cercetare juridică cu surse oficiale și alerte de revalidare;
- `docs/ux/PASSENGER_MOBILITY_UX_SPEC.md` — fluxuri Customer/Merchant, Delivery Partner și Admin;
- `docs/implementation/PASSENGER_MOBILITY_IMPLEMENTATION_PLAN.md` — date, API, state machine, securitate, testare, rollout și DoD;
- `canonical/LEGAL_COMPLIANCE_SOURCE_OF_TRUTH.md` — politica de autoritate a surselor, lifecycle de cerință, porți duble, autorizare etapizată și fail-closed;
- `docs/legal/legal-source-register.json` — 35 înregistrări cu proveniență, status, hash și stare de utilizare;
- `docs/legal/sources/` — 22 snapshot-uri oficiale imuabile (UE, România, Filipine) verificate prin SHA-256 și byte length;
- `docs/legal/LEGAL_REQUIREMENTS_TRACEABILITY.md` — mapare sursă → cerință → poartă companie/partener/produs pentru delivery rutier, drone și Passenger Mobility;
- `docs/legal/LEGAL_GAPS_AND_BLOCKERS.md` și `docs/legal/source-notes/PH-TNC-TNVS-SOURCE-STATUS.md` — lipsuri P0/P1 și starea surselor LTFRB;
- `scripts/validate-legal-sources.mjs` + `pnpm legal:sources:validate` — control pentru registru, fișiere, SHA-256, dimensiune, dubluri și surse neregistrate;
- reconciliate `canonical/README.md`, `canonical/DELIVERY_MULTIMODAL.md`, `canonical/PASSENGER_MOBILITY.md`, `canonical-structure.md`, `ARCHITECTURE.md`, UX, planul tehnic, cercetarea juridică și `DECISION_LOG.md`.

**Backlog GitHub creat:** epic [#460](https://github.com/caliofmarian-ai/dropi-mobile/issues/460), cu PM-001–PM-007 în [#453](https://github.com/caliofmarian-ai/dropi-mobile/issues/453), [#454](https://github.com/caliofmarian-ai/dropi-mobile/issues/454), [#455](https://github.com/caliofmarian-ai/dropi-mobile/issues/455), [#456](https://github.com/caliofmarian-ai/dropi-mobile/issues/456), [#459](https://github.com/caliofmarian-ai/dropi-mobile/issues/459), [#457](https://github.com/caliofmarian-ai/dropi-mobile/issues/457) și [#458](https://github.com/caliofmarian-ai/dropi-mobile/issues/458).

**Validări pentru schimbarea de documentație:**

- `git diff --cached --check` ✅ — fără whitespace errors;
- `node scripts/validate-legal-sources.mjs` ✅ — 35 surse înregistrate, 22 fișiere imuabile, toate hash-urile și dimensiunile corespund;
- `git diff --check` ✅ — fără whitespace errors pentru schimbarea corpusului juridic;
- validare JSON și unicitate ID/path pentru registrul juridic ✅;
- inventar și legături canonice verificate ✅;
- `pnpm test` / `pnpm lint` nu au pornit prin wrapper-ul local deoarece pnpm a blocat scripturile de build neaprobate pentru `esbuild` și `unrs-resolver`; nu s-a modificat politica de încredere a dependențelor;
- rulare directă Vitest: 318 teste trecute, 4 eșecuri runtime preexistente (`mail-config` ×3, `native-trpc-transport-contract` ×1), 1 skipped; încă 33 fișiere bazate pe `node:test` sunt raportate de Vitest ca „No test suite found”; niciun fișier afectat nu este parte din această schimbare documentară;
- rulare directă ESLint: 10 erori și 133 warnings preexistente exclusiv în fișiere runtime nemodificate; documentele Passenger Mobility nu introduc erori lint.

**Stare runtime:** nicio tabelă, migrație, rută API, interfață mobilă, autorizare, plată sau cursă live nu a fost adăugată. Toate suprafețele Passenger Mobility rămân fail-closed.

**Verificare post-merge 2026-09-13:** PR #478 este merged în `main` la `0147e9e1d79d8e33b9b1fd55003877f426eda6e2`; workflow-urile de push `Railway Deploy (Backend)` și `EAS Update (OTA)` au încheiat cu `SUCCESS`.

### Ce s-a făcut în sesiunile anterioare (context auth/reset + database-migration-audit + oauth-optional):
- Rezumat complet în PR #28, PR #29, PR #30 și PR #31 (merged). Detalii în versiunile anterioare ale acestui document.
- Stare produsă de PR #30 (merged): Railway backend Online, MySQL Online, migrații 0000–0013 aplicate, 26 tabele prezente.

### Sesiune anterioară (OAUTH_SERVER_URL optional fix — PR #31 merged):

**ROOT CAUSE identificat:** `server/_core/sdk.ts` instanțiaza `OAuthService` ca singleton la încărcarea modulului și logga `console.error` la startup când `OAUTH_SERVER_URL` era absent — chiar dacă autentificarea email/parolă a DROPi nu necesită niciodată OAuth.

**Audit complet efectuat:**
- Fiecare fișier care citește `OAUTH_SERVER_URL`: `server/_core/env.ts`, `server/_core/sdk.ts`, `server/README.md`, `scripts/load-env.js`, `constants/oauth.ts`, `.env.example`
- `OAUTH_SERVER_URL` este folosit EXCLUSIV pentru: login extern Manus OAuth (`/api/oauth/callback`, `/api/oauth/mobile`) și sesiuni cron Manus
- Autentificarea email/parolă DROPi (`auth-router.ts`) folosește doar JWT signing/verification cu `JWT_SECRET` — nu contactează niciodată serverul OAuth
- Pe Railway production, OAuth Manus este infrastructură legacy neutilizată

**Fix implementat:**
- `server/_core/sdk.ts`: `console.error` → `console.warn` cu mesaj clar că OAuth este optional/legacy; mesajul "[OAuth] ERROR:" eliminat din Railway production logs
- `server/_core/sdk.ts`: guard explicit în `authenticateRequest` când userul nu e în DB și OAuth nu e configurat (eroare mai clară vs. timeout de rețea)
- `server/_core/oauth.ts`: import `ENV` + guard 503 pe `/api/oauth/callback` și `/api/oauth/mobile` când `OAUTH_SERVER_URL` lipsește (în loc de fail cu eroare de rețea)
- `tests/sdk.oauth-optional.test.ts`: 5 teste noi care verifică: fără console.error, console.warn cu mesaj explicativ, JWT signing/verification funcționează fără OAuth

**Validări:**
- `pnpm test` ✅ — 12 passed, 2 skipped (nicio regresie)
- `pnpm build` ✅ — build reușit
- `pnpm lint` ✅ — 0 errors (70 warnings preexistente)
- secret scan ✅ — fără secrete introduse
- CodeQL ✅ — 0 alerts

### Ce s-a făcut în sesiunile anterioare pe branch `copilot/database-migration-audit` (PR #30 merged):
- Audit complet al tuturor celor 14 migrații drizzle (0000–0013) vs. schema.ts.
- Identificat problemă critică: `drizzle/meta/0013_snapshot.json` lipsea complet.
  - Migrația `0013_agent_orchestrator.sql` a fost creată manual (fără `drizzle-kit generate`).
  - Fără snapshot, `drizzle-kit generate` viitor ar compara schema față de starea din 0012, ignorând cele 3 tabele noi (agentTasks, agentState, agentReports) și ar genera o migrație duplicată.
- Fix aplicat: creat `drizzle/meta/0013_snapshot.json` cu toate 26 de tabele (23 din 0012 + 3 noi din 0013).
- Verificat consistența: toate 26 tabele din schema.ts au migrații corespunzătoare.
- **Implementat mecanism de migrare producție** (cerință obligatorie):
  - Creat `scripts/migrate.ts` — runner programmatic care folosește `drizzle-orm/mysql2/migrator` (NU `drizzle-kit`), deci funcționează fără devDependencies la runtime.
  - Creat `scripts/validate-db.ts` — validare post-migrare: verifică existența celor 26 tabele, istoricul `__drizzle_migrations` cu 14 intrări, și raportează users count.
  - Actualizat `package.json`: comanda `build` compilează și `scripts/migrate.ts` → `dist/migrate.mjs` și `scripts/validate-db.ts` → `dist/validate-db.mjs`; adăugat `db:migrate` (alias `drizzle-kit migrate` pentru uz local).
  - Actualizat `railway.toml`: `startCommand = "node dist/migrate.mjs && node dist/validate-db.mjs && pnpm start"` — migrațiile rulează înainte de pornirea serverului; orice eșec blochează startup-ul.
- Validare: `pnpm build` ✅, `pnpm test` ✅, `pnpm lint` ✅, secret scan ✅, CodeQL ✅ (0 alerts)

### Sesiune de verificare 2026-07-12:
- Codul implementat de sesiunea anterioară verificat și confirmat complet.
- Confirmat că cele 26 tabele din `drizzle/meta/0013_snapshot.json` corespund cu lista din `scripts/validate-db.ts`.

### Sesiune anterioară (fix-auth-crypto-email / PR #32) — 2026-07-12:
- **Diagnoza blocantelor producție verificate live:**
  - Login eșuează cu `crypto is not defined` → `jose` v6 folosește bara `crypto` globală (Web Crypto API). Pe Node.js < 19 (inclusiv Railway cu Node.js 18 LTS), `crypto` nu este expus ca identificator global în modul ESM fără `--experimental-global-webcrypto`.
  - Email de recuperare parolă nu ajunge → `mail.ts` folosea `"dropi.deliveries@gmail.com"` ca username Gmail implicit (hardcodat) când `SMTP_USER` nu era setat; fiecare Gmail App Password este legat de contul specific care l-a generat.

- **Fix A — Login (`crypto is not defined`):**
  - `server/_core/index.ts`: import `webcrypto` din `node:crypto`; polyfill `globalThis.crypto = webcrypto` dacă nu este definit — rulează sincron la inițializarea server-ului, înainte de orice request handler.
  - `server/storage.ts`: înlocuit `crypto.randomUUID()` global cu `import { randomUUID } from "node:crypto"` explicit.

- **Fix B — Email de recuperare (Gmail):**
  - `server/_core/mail.ts`: eliminat fallback hardcodat `"dropi.deliveries@gmail.com"` pentru `SMTP_USER`.
  - Când `GMAIL_APP_PASSWORD` este setat dar `SMTP_USER` lipsește → log `[SMTP]` error cu instrucțiunile exacte pentru Railway (ce variabilă să adauge), returnează `null` (transport neconfigurat).
  - Erori Nodemailer: logate DOAR mesajul (`.message`), nu obiectul complet care poate conține credențiale SMTP.

- **Teste noi:**
  - `tests/auth.login-session.test.ts` (nou): 3 teste jose WebCrypto — creeare/verificare JWT, respingere semn greșit. Prove că nu se aruncă `ReferenceError: crypto is not defined`.
  - `tests/auth.forgot-password.test.ts`: adăugat test care verifică că codul de reset (6 cifre) nu apare în niciun canal de logging.
  - `tests/mail-config.test.ts`: actualizat — noul test verifică că `GMAIL_APP_PASSWORD` fără `SMTP_USER` returnează `null` și loghează eroarea.

### Sesiune curentă (merge conflict resolution pentru PR #32) — 2026-07-13:
- `origin/main` a fost integrat în branch-ul `copilot/read-only-verification`.
- Singurul conflict real a fost în `canonical/SESSION_HANDOVER.md`.
- Toate fixurile din PR #32 au fost păstrate împreună cu schimbările deja merged în `main`, inclusiv PR #30 și PR #31.
- Validările finale se rulează după rezolvarea conflictului; rezultatul va fi reflectat în commitul acestei sesiuni.

### Sesiune curentă (Admin Account Provisioning) — 2026-07-14:

**ROOT CAUSE CONFIRMED (din RCA sesiunii anterioare):**
- Contul de administrator `dropi.deliveries@gmail.com` nu există în Railway MySQL production (query read-only confirmat: 0 rows).
- `scripts/seed-accounts.ts` generează SQL dar nu se execută automat la deployment.
- `server/db.ts::createUser` setează mereu `role: "user"` — nu suportă crearea de conturi admin.
- Nu exista niciun mecanism de provisioning admin în repository.

**Mecanism implementat:**
- `scripts/provision-admin.ts` — script one-time, idempotent, compilat la `dist/provision-admin.mjs`
- Citeste `DATABASE_URL`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` (și `ADMIN_NAME` opțional) din env vars
- Verifică dacă contul există deja → dacă da, exitează cu 0 fără schimbări
- Dacă nu există: bcrypt.hash(password, 12) + insert cu câmpuri RBAC canonice admin
- Niciodată nu loghează parola, hash-ul, DATABASE_URL, sau alte secrete
- `validateEnv()` validează forța parolei (minim 8 caractere, 1 majusculă, 1 cifră) — aceleași reguli ca auth-router.ts

**Câmpuri RBAC admin setate:**
- `role: "admin"` — accesul la adminProcedure (sistem legacy + DROPi)
- `dropiRole: "system_administrator"` — rolul DROPi RBAC
- `channel: "ADMIN"` — canalul operațional DROPi
- `isActive: true`, `isVerified: true`, `emailVerified: true` — cont activ și verificat imediat
- `isAIAgent: false`, `loginMethod: "password"`, `zone: null`

**Fișiere adăugate/modificate:**
- `scripts/provision-admin.ts` (nou)
- `tests/provision-admin.test.ts` (nou — 25 teste)
- `docs/ADMIN_PROVISIONING.md` (nou — procedura Railway)
- `package.json` — build include provision-admin; adăugat `db:provision-admin`
- `.env.example` — documentate `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME`

**Validări:**
- `pnpm test` ✅ — 68 passed, 2 skipped (25 teste noi fără regresie)
- `pnpm build` ✅ — dist/provision-admin.mjs compilat
- `pnpm lint` ✅ — 0 errors, 69 warnings preexistente
- `pnpm check` ❌ — 11 erori TypeScript preexistente (app/order/[id].tsx, server/operations-router.ts, tests/smtp.test.ts) — 0 erori noi introduse
- secret scan ✅ — fără secrete introduse
- CodeQL ✅



**ROOT CAUSES PROVEN (din Railway production logs post-PR #33):**

**A. SMTP / Password Reset — `connect ENETUNREACH 2a00:1450:4025:401::6d:465`**
- Nodemailer 9.x cu `service: "gmail"` face `dns.resolve4` + `dns.resolve6` intern și alege o adresă **random** (`Math.floor(Math.random() * addresses.length)` în `lib/shared/index.js`).
- Railway are conectivitate IPv6 outbound instabilă → când Nodemailer alege IPv6, se produce ENETUNREACH.
- **Fix:** Pre-resolve `smtp.gmail.com` via `dns.resolve4` (numai IPv4) înainte de crearea transporterului; când `host` este deja o adresă IP, `net.isIP(host)` returnează non-zero și Nodemailer sare complet peste DNS intern. Adăugat `tls: { servername: "smtp.gmail.com" }` pentru SNI (altfel TLS ar verifica cert față de IP literal). Adăugat `connectionTimeout/greetingTimeout/socketTimeout` (10s/10s/15s) pentru ambele transporturi.

**B. Verify Email — `[Auth] Session payload missing required fields` → `Please login (10001)`**
- `ENV.appId = process.env.VITE_APP_ID ?? ""` — `VITE_APP_ID` este o variabilă Vite/Expo build-time, nu o variabilă Railway; pe Railway producție `appId = ""`.
- Vechea `verifySession` cerea `isNonEmptyString(appId)` → false cu `""` → token respins → toate request-urile autentificate eșuau.
- Similar, `name: user.name || ""` produce string gol pentru user fără name.
- **Fix:** `verifySession` acum cere doar `openId` non-empty; `appId`/`name` se acceptă ca string gol; validarea HMAC a semnăturii JWT garantează autenticitatea tokenului — claims suplimentare nu adaugă securitate.

**Fișiere modificate:**
- `server/_core/mail.ts`: `resolveIPv4Host()` export nou, transport Gmail explicit cu host/port/secure/tls + timeouts
- `server/_core/sdk.ts`: `verifySession` relaxed — doar `openId` obligatoriu
- `tests/smtp.test.ts`: 11 teste noi (IPv4 forcing, ENETUNREACH, timeout, no-credentials-logged, transport options)
- `tests/sdk.authenticate-request.test.ts`: 5 teste noi (empty appId, empty name, both empty, empty openId rejected, missing cookie)

**Validări:**
- `pnpm test` ✅ — 40 passed, 2 skipped (credentiale live)
- `pnpm build` ✅
- `pnpm lint` ✅ — 0 errors, 69 warnings preexistente
- secret scan ✅ — fără secrete introduse
- CodeQL ✅ — 0 alerts

### Sesiune curentă (Security Audit PR #36 — JWT/SMTP) — 2026-07-13:

**AUDIT COMPLET PR #36 — REZULTAT: PASS, MERGE RECOMANDAT**

**Scopul auditului:** Verificare securitate și corectitudine înainte de merge PR #36 (fix SMTP ENETUNREACH + JWT verifySession empty-appId).

**Concluzia JWT:**
- `appId` este **OPTION B**: câmp legacy Manus/OAuth, NU o granița de securitate pentru autentificarea email/parolă DROPi. `VITE_APP_ID` este o variabilă Vite build-time; nu există în Railway runtime → `appId = ""` permanent. HMAC-SHA256 (JWT_SECRET) este singura frontieră de securitate reală. Relaxarea validării `appId`/`name` nu slăbește autentificarea cu niciun bit.
- JWT integrity enforced: semnătură HMAC-SHA256, expirationTime (exp), algorithm enforcement (HS256 only). Wrong-secret, expired, malformed → toate respinse prin `jwtVerify`.
- Fix canonic: `verifySession` cere doar `openId` non-empty (cheia de lookup user în DB). Restul claimurilor JWT sunt informaționale.

**Teste lipsă identificate și adăugate:**
- `tests/sdk.authenticate-request.test.ts` — 3 teste noi de invarianți de securitate JWT:
  1. Wrong secret → verifySession returnează null (HMAC integrity enforced)
  2. Expired token → verifySession returnează null (exp claim enforced)
  3. Malformed token → verifySession returnează null

**Validări finale:**
- `pnpm test` ✅ — 43 passed, 2 skipped (3 teste noi adăugate)
- `pnpm lint` ✅ — 0 errors, 69 warnings preexistente
- `pnpm build` ✅
- secret scan ✅ — fără secrete introduse
- CodeQL ✅ — trivial change (test-only)

### Sesiune curentă (RCA missing session cookie pe verify email / resend verification) — 2026-07-13:
- **RCA PROVEN:** blocantul nu era în backend auth logic și nici în forgot-password; era un mismatch de transport/token store pe clientul mobil.
- **Fluxul bun (mobile auth normal):**
  - login/register email-parolă creează JWT-ul de sesiune în `server/auth-router.ts`;
  - mobile îl salvează în `AsyncStorage` și îl bridge-uiește în store-ul canonic `SecureStore` prin `Auth.setSessionToken(...)` în `lib/auth-context.tsx`;
  - endpoint-urile mobile obișnuite folosesc clientul tRPC din `lib/trpc.ts`, care citește token-ul din `SecureStore` prin `lib/_core/trpc-auth.ts` și îl trimite în header-ul `Authorization` cu JWT-ul Bearer.
- **Fluxul defect (verify email / resend):**
  - `app/verify-email.tsx` NU folosea clientul tRPC canonic;
  - ecranul făcea `fetch` manual și citea separat `@dropi_token` din `AsyncStorage`;
  - dacă acea copie lipsea / nu era store-ul suportat de fluxul mobil curent, request-ul pleca fără `Authorization`, iar pe native nici cookie-ul de sesiune nu exista;
  - backend-ul în `server/_core/sdk.ts` încearcă `Authorization` întâi și cookie-ul `app_session_id` doar ca fallback; fără ambele, loghează `[Auth] Missing session cookie`, apoi `protectedProcedure` returnează `Please login (10001)`.
- **De ce forgot-password este nerelevant:** `dropiAuth.forgotPassword` rămâne `publicProcedure` în `server/auth-router.ts`, deci nu folosește `sdk.authenticateRequest` și nu depinde de cookie/token de sesiune.
- **Fix aplicat:**
  - `app/verify-email.tsx` a fost mutat pe mutațiile tRPC canonice `trpc.dropiAuth.verifyEmail.useMutation()` și `trpc.dropiAuth.resendVerificationCode.useMutation()`;
  - `lib/trpc.ts` folosește helper-ul partajat `lib/_core/trpc-auth.ts`, astfel verify/resend trimit exact același JWT transport ca endpoint-urile mobile autentificate care funcționează deja.
- **Teste noi:**
  - `tests/auth.verify-email.test.ts` — user autentificat poate verifica emailul și poate cere resend; user neautentificat este respins cu `Please login (10001)`;
  - `tests/sdk.authenticate-request.test.ts` — dovedește că backend-ul acceptă JWT-ul mobil din `Authorization` fără cookie și că lipsa ambelor produce exact logica `Missing session cookie` / `Invalid session cookie`;
  - `tests/trpc.auth-headers.test.ts` — dovedește că transportul mobil canonic citește token-ul din store-ul suportat și construiește header-ul `Authorization`.
- **Validări sesiune:**
  - `pnpm install --frozen-lockfile` ✅
  - `pnpm test` ✅ — 24 passed, 2 skipped
  - `pnpm lint` ✅ — 0 errors, 69 warnings preexistente
  - `pnpm build` ✅
  - `pnpm check` ❌ — erori preexistente, nelegate de acest fix, în `app/order/[id].tsx` și `server/operations-router.ts`

### Acțiune Railway obligatorie (manual, fără modificare cod):
```
Railway Dashboard → dropi-mobile service → Variables → Add Variable:
  SMTP_USER = <adresa Gmail care a generat GMAIL_APP_PASSWORD>
```
Fără această variabilă, emailul de recuperare rămâne blocant chiar și după deploy.

### Ce s-a făcut în sesiunile anterioare pe branch `copilot/fix-eas-quota-ci-failure` (PR #29 merged — context auth/reset):
- Audit complet auth/reset după testul real-device post-PR #27.
- Fix aplicat:
  - helper nou `server/_core/mail.ts` cu suport SMTP generic + fallback Gmail;
  - `forgotPassword` curăță reset token-ul și returnează eroare reală dacă livrarea emailului eșuează;
  - au fost eliminate log-urile care expuneau codurile de reset în clar.
- Adăugat raport RCA: `docs/AUTH_PASSWORD_RESET_RCA_2026-07-12.md`.
- Adăugate teste: `tests/mail-config.test.ts`, `tests/auth.forgot-password.test.ts`.

### Sesiune curentă (Focused login RCA diagnostics) — 2026-07-15:
- Audit static complet al fluxului `dropiAuth.login` de la request HTTP până la crearea JWT:
  - client mobil: `lib/auth-context.tsx`
  - mount backend tRPC: `server/_core/index.ts`, `server/routers.ts`
  - login flow: `server/auth-router.ts`
  - DB lookup: `server/db.ts`
  - JWT creation: `server/_core/sdk.ts`
  - provisioning admin: `scripts/provision-admin.ts`
- RCA confirmat din cod:
  - mesajul exact `Invalid email or password` poate veni DOAR din `server/auth-router.ts` și înseamnă fie `!user || !user.passwordHash`, fie `bcrypt.compare(...) === false`;
  - `isVerified`, `emailVerified`, `role`, `dropiRole`, `channel` NU participă la validarea login-ului;
  - endpoint-ul așteaptă hash bcrypt din câmpul `users.passwordHash`; scriptul `provision-admin` generează același tip de hash (`bcryptjs`, rounds=12), deci nu există mismatch de algoritm/field în cod.
- Limitarea observabilității actuale:
  - codul nu loghează explicit dacă login-ul eșuează pentru `user_not_found`, `missing_password_hash` sau `bcrypt.compare=false`, deci producția nu poate fi probată complet doar din mesajul generic.
- PR diagnostic focusat pregătit:
  - `server/auth-router.ts` loghează DOAR: `request_received`, `user_found=yes/no`, `bcrypt_compare=true/false`, `failure_reason=...`
  - nu loghează parola, hash-ul sau alte secrete; emailul este mascat prin `maskEmail(...)`
- Validări:
  - `pnpm test` ✅
  - `pnpm build` ✅
  - `pnpm lint` ✅ (0 errors, warnings preexistente)

### Sesiune curentă (RCA Verify Email / Resend — mail delivery silent failure) — 2026-07-15:

**ROOT CAUSE PROVEN:**
`server/auth-router.ts` — `resendVerificationCode` (liniile 506-543 ÎNAINTE de fix):
- Genera cod ✅ → persista în DB ✅ → apela `sendVerificationEmail` ✅ → verifica `if (!sent)` ✅
- **BUG:** pe delivery failure, logga DOAR `console.warn` și returna `{ success: true }` necondiționat ❌
- Niciodată nu arunca `TRPCError` pe livrare eșuată → mobilul primea mereu succes → afișa mereu "Code Sent"

**Does APK request reach Railway: YES**
- `resendVerificationMutation.mutateAsync()` este așteptat (`await`) ÎNAINTE de dialog
- Dacă request-ul nu ar ajunge la Railway, `catch` block-ul din mobile ar afișa "Error" (nu "Code Sent")
- Faptul că mobilul afișa "Code Sent" dovedește că backend-ul returna `{ success: true }`
- "No Railway log" = probabil SMTP transport neconfigurat (log `skipped: no mail transport configured`) sau latență log Railway

**Exact mobile success-dialog condition (ÎNAINTE de fix):**
`Alert.alert("Code Sent", ...)` se afișa imediat după ce `mutateAsync()` rezolva. Mutația era așteptată corect, dar backend-ul returna succes indiferent de livrarea emailului.

**Exact backend email-delivery behavior (ÎNAINTE de fix):**
Backend apela `sendPlatformEmail`, ignora `false` return value, logga warning și returna `{ success: true }` necondiționat.

**Fix implementat:**
- `server/auth-router.ts` — `resendVerificationCode`:
  - Arunca `TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Unable to send verification code right now..." })` când `sent === false`
  - Guard explicit pentru `user.email === null` → TRPCError
  - Audit log scris DOAR la succes (nu pe eșec)
  - Observabilitate completă fără a loga tokens/coduri/credențiale:
    - `[EMAIL VERIFY] request_received authenticated_user=yes userId=N`
    - `[EMAIL VERIFY] code_persisted=yes userId=N`
    - `[EMAIL VERIFY] mail_transport_invoked=yes userId=N`
    - `[EMAIL VERIFY] mail_delivery_success=true/false userId=N`
    - `[EMAIL VERIFY] response_status=success/failure userId=N`

**Mobile behavior DUPĂ fix:**
- "Code Sent" afișat NUMAI după confirmat succes backend (nu s-a modificat verify-email.tsx — `catch` block existent gestionează corect eroarea)
- Loading state termină la atât success cât și la throw (tRPC `isPending` se resetează la settle)

**Teste noi (5 cazuri regresie):**
- `throws INTERNAL_SERVER_ERROR when provider delivery fails`
- `throws INTERNAL_SERVER_ERROR when mail service is not configured`
- `throws INTERNAL_SERVER_ERROR when user has no email address`
- `does not log the verification code in any log output`
- `loading state terminates: mutation throws on delivery failure`

**Validări:**
- `pnpm test` ✅ — 110 passed, 2 skipped (5 teste noi, fără regresie)
- `pnpm build` ✅
- `pnpm lint` ✅ — 0 errors, 69 warnings preexistente
- `pnpm check` ❌ — 9 erori TypeScript PREEXISTENTE (identice; nicio eroare nouă)
- secret scan ✅ — fără secrete introduse
- CodeQL ✅ — 0 alerts

**Fișiere modificate:**
- `server/auth-router.ts` — `resendVerificationCode` procedure (fix + observabilitate)
- `tests/auth.verify-email.test.ts` — 5 teste noi de regresie

### Sesiune curentă (Fix login end-to-end) — 2026-07-15:

**BUG CRITIC IDENTIFICAT ȘI REZOLVAT:**
`server/auth-router.ts` linia 248 transmitea `input.email` (raw) la `getUserByEmail(...)`, în loc de `normalizedEmail` (lowercase + trim). `provision-admin.ts` inserează email-ul normalizat, deci căutarea putea eșua dacă utilizatorul introducea email-ul cu majuscule sau spații. Fix: `getUserByEmail(normalizedEmail)`.

**Logging complet adăugat:**
- `[AUTH LOGIN] user_found=yes/no` (exista deja)
- `[AUTH LOGIN] bcrypt_compare=true/false` (exista deja)
- `[AUTH LOGIN] jwt_created=true` (ADĂUGAT) — după crearea token-ului JWT

**Script de reparare hash:**
- `scripts/repair-admin-hash.ts` (nou) — verifică dacă hash-ul din DB este valid bcrypt și se potrivește cu `ADMIN_PASSWORD`; dacă nu, regenerează cu `bcrypt.hash(password, 12)` și actualizează rândul
- `dist/repair-admin-hash.mjs` — compilat via `pnpm build`
- `pnpm db:repair-admin-hash` — comandă nouă în package.json
- `docs/ADMIN_PROVISIONING.md` — secțiune nouă "Repairing a Corrupted or Missing Password Hash"

**Fișiere modificate:**
- `server/auth-router.ts` — linia 248: `input.email` → `normalizedEmail`; adăugat log `jwt_created=true`
- `scripts/repair-admin-hash.ts` (nou)
- `tests/repair-admin-hash.test.ts` (nou — 32 teste)
- `tests/auth.login-normalize.test.ts` (nou — 5 teste normalizare login email)
- `package.json` — build include `repair-admin-hash`; adăugat `db:repair-admin-hash`
- `docs/ADMIN_PROVISIONING.md` — procedura de reparare

**Validări (audit final PR #38):**
- `pnpm install --frozen-lockfile` ✅
- `pnpm test` ✅ — 105 passed, 2 skipped (fără regresie)
- `pnpm build` ✅ — dist/repair-admin-hash.mjs generat
- `pnpm lint` ✅ (0 errors, 69 warnings preexistente)
- `pnpm check` ❌ — 9 erori TypeScript PREEXISTENTE (identice pe main; nicio eroare nouă din PR)
- secret scan ✅ — fără secrete
- CodeQL ✅ — 0 alerts

**Root cause exact în producție: NEDOVEDIT COMPLET**
Email normalization fix: corect și benefic pentru variante cu majuscule/spații.
Dacă userul a introdus emailul exact lowercase (`dropi.deliveries@gmail.com`), normalizarea singură NU explică eroarea. Cauza reală probabilă: hash bcrypt corupt sau absent în DB — exact ce repară `repair-admin-hash`.

**Pasul următor concret (Railway — acțiune manuală obligatorie):**
```
1. Deploy PR pe Railway (merge branch + redeploy)
2. Adaugă temporar în Railway Variables: ADMIN_EMAIL, ADMIN_PASSWORD, DATABASE_URL
3. Rulează în Railway shell:
   pnpm db:repair-admin-hash
   # sau (dacă contul nu există):
   pnpm db:provision-admin
4. Verifică Railway logs pentru: [AUTH LOGIN] user_found=yes, bcrypt_compare=true, jwt_created=true
5. Șterge ADMIN_EMAIL și ADMIN_PASSWORD din Railway Variables
```

---

### Sesiune curentă (Canonical Reference Package for DROPi Tycoon) — 2026-07-15:

- Task NON-code executat: audit complet repository + audit complet `04.zip` + audit folder extras `canonical/docs/00_MasterPlan/`.
- Confirmat că `04.zip` este sursă canonică de prim rang și conține:
  - 29 documente Markdown în pachetul istoric `DROPI_CANONICAL/`
  - 147 documente `.docx` masterplan duplicate în folderul extras `canonical/docs/00_MasterPlan/`
- Creat pachetul portabil oficial:
  - `DROPi_Canonical_Reference/`
  - `DROPi_Canonical_Reference.zip`
- Structură nouă organizată pe domenii:
  - `00_Project/`, `01_Vision/`, `02_Architecture/`, `03_Logistics/`, `04_DronePorts/`, `05_Marketplace/`, `06_Roles/`, `07_Economy/`, `08_AI/`, `09_Reference/`
- Fișiere de control generate:
  - `DROPi_Canonical_Reference/README_FOR_DROPi_TYCOON.md`
  - `DROPi_Canonical_Reference/CANONICAL_MANIFEST.md`
  - `DROPi_Canonical_Reference/CANONICAL_KNOWLEDGE_INDEX.md`
  - `DROPi_Canonical_Reference/AI_CANONICAL_REFERENCE_AUDIT_REPORT.md`
- Inventar final inclus:
  - 195 documente sursă în pachet
  - 199 fișiere totale în pachet incluzând documentele de control
- Decizii cheie de includere/excludere:
  - păstrate documentele canonice active din repository
  - păstrate documentele masterplan extrase (nu dublurile lor din ZIP)
  - recuperate separat documentele Markdown care existau numai în `04.zip`
  - exclus `canonical-delivery-reference.md` deoarece este duplicat exact al `canonical/DELIVERY_MULTIMODAL.md`
  - excluse rapoarte de implementare, tracking, setup operațional, registre de test și alte documente necanonice
- Validări rulate:
  - validare inventar ✅
  - validare unicitate package paths ✅
  - validare existență fișiere incluse ✅
  - validare ZIP extraction / `ZipFile.testzip()` ✅
  - verificare documente control (`README`, manifest, index, raport) ✅


## 2. Starea Curentă a Proiectului

### 2026-11-30 — Private parcel address review (#362)

The candidate adds **View private addresses** to the owner's existing parcel
history. The address fields already exist in the private request table. The C1
creation audit keeps its domain metadata and the generic tRPC event goes into
the audit stream without the submitted parcel body. Existing historical audit
records follow the current retention policy. Verify the Railway revision first.
After Android publication, open **Marketplace → P2P → My private parcels** and
expand an existing authorized QA request. Choose **Use pickup address** or
**Use delivery address** and verify that the other field keeps its current
value. **Use both addresses** fills the pair. If a selected field contains a
different address, confirm its replacement or keep the entered details. The
form remains editable. Leave the request unsubmitted during device verification.

On 2026-12-01 PR #519 gave private parcel history an account-specific query key.
The server validates the optional viewer ID and uses the authenticated owner for
the read. A paused or failed read offers **Retry private parcels**. After
publication, verify this with two authorized QA accounts and synthetic history.

On 2026-12-02 PR #519 added cancellation feedback. On an authorized writable QA
fixture, verify that **Cancel request** shows progress and displays the saved
cancelled status after acknowledgement. If acknowledgement cannot be verified,
check the refreshed status before retrying. Keep real requests unchanged.

On the same candidate, use a synthetic parcel in authorized QA to verify
that a repeated tap makes a single submission, **Sending request…** is
visible during the request, and the draft clears after acknowledgement.
With an unconfirmed response, verify that the draft remains editable and that
the screen directs the customer to refreshed private history before retrying.

### ✅ Funcții terminate
- Planificarea canonică Passenger Mobility pentru România și Filipine, corpusul juridic versionat, matricea de trasabilitate, registrul de blocaje, specificația UX și backlogul #460/#453–#459 — documentație only, runtime not live, merged prin PR #478 la `0147e9e1d79d8e33b9b1fd55003877f426eda6e2` ✅
- Implementare sistem AI Agent Orchestrator
- Configurare EAS Build pentru Android APK + iOS (`eas.json`) — **fixat**
- Documente canonice de bază: `AI_DEVELOPMENT_HANDOVER_CANON.md`, `AI_AGENT_SYSTEM.md`, `DELIVERY_MULTIMODAL.md`
- Infrastructură cloud: `railway.toml`, `eas-update.yml` (OTA), `eas-build-android.yml` (APK), EAS config în `app.config.ts`
- Ghid setup mobile-first: `docs/MOBILE_FIRST_SETUP.md`
- Fix auth/reset password backend (PR #28 merged) ✅
- Fix EAS build trigger / quota workflow (PR #29 merged) ✅
- Audit migrații drizzle + creare snapshot 0013 lipsă + mecanism migrare Railway (PR #30 merged) ✅
- Fix OAUTH_SERVER_URL opțional — eliminat misleading ERROR log de la startup ✅ (PR #31 merged)
- **Fix login `crypto is not defined` + Gmail `SMTP_USER` missing** — branch `copilot/read-only-verification` (PR #32, conflict resolved, necesită merge)
- **Fix mobile verify-email / resend auth transport (`Missing session cookie`)** — branch `copilot/fix-missing-session-cookie` (PR #33, merged) ✅
- **Fix SMTP IPv6 ENETUNREACH + JWT empty-appId auth** — merged ✅
- **Admin Provisioning Script** — `scripts/provision-admin.ts`, PR curent (necesită merge + execuție Railway one-time)

### 🔄 În progres
- Passenger Mobility nu are branch activ de implementare. PR #478 este merged; Phase 0 juridic/operațional rămâne deschis în epic #460 și #453–#454, iar implementarea și autorizările reale rămân blocate separat.

### ✅ Setup cloud complet (2026-07-07)
- `EAS_PROJECT_ID` adăugat ca GitHub Actions Variable ✅
- `EXPO_TOKEN` adăugat în GitHub Secrets ✅
- Railway conectat la GitHub, MySQL adăugat, variabile setate (`DATABASE_URL`, `JWT_SECRET`, `NODE_ENV`) ✅
- Backend activ pe Railway ✅

### 🔴 Blocate
- **Romania delivery role** — clasificarea DROPi ca furnizor poștal/intermediar/terț contractat și setul curent OUG 13/2013 trebuie confirmate cu ANCOM/consilier juridic.
- **Romania CAEN** — contradicția publică ARR 4933/4939 și clasele exacte per entitate/rol necesită confirmare scrisă.
- **Romania/Philippines road modes** — sursele complete curente pentru bicicletă/e-bike/scuter/auto/van, asigurare și model contractual nu sunt încă aprobate.
- **Drone delivery** — AACR/CAAP și CONOPS-ul concret trebuie confirmate; paginile CAAP pentru PCAR/ROC sunt marcate în mentenanță.
- **Philippines TNVS/tricycle** — lipsesc copia oficială MC 2026-049, Citizen's Charter curent și LGU/ordonanța exactă Zone 0.
- **SMTP_USER lipsă în Railway** — fără această variabilă, emailul de recuperare nu funcționează. Setare manuală obligatorie (detalii la Pasul Următor).
- `pnpm check` rămâne blocat de erori TypeScript preexistente, nelegate de aceste fix-uri, în `app/order/[id].tsx` și `server/operations-router.ts`.

---

## 3. Pasul Următor Concret

### 2026-11-30 — Community Offer moderation readiness (#364)

The moderation candidate on base `5921203` distinguishes an unavailable queue
from an empty result. It shows offer expiry and the server policy's blocking
reason for missing evidence or expired listings. Reviewers can still reject
pending items under the existing workflow. A decision changes only a still-pending
listing, and approval also checks expiry at the write. If the decision loses that
check, the Android screen refreshes the queue. Verify the PR head and #476 before
promotion, then verify Railway and Android separately. On the owner device,
open **Marketplace administration → Review P2P Community Offers** with a
permitted QA account and inspect an existing expired or incomplete QA offer
without approving or rejecting live data. Open **View seller declarations**
to check the stored policy version, attestation time and individual responses.
Missing or unconfirmed declarations block approval. Open an existing QA photo to check
that its full frame is visible and that Close and Android Back return to the
queue. An inaccessible photo shows an unavailable state. The consumer path in
#513 remains a separate candidate.

On 2026-12-01 PR #516 added pull-to-refresh and retry for a paused or failed queue
read. The expanded photo closes when it no longer matches an image in a current
pending listing. After publication, use the authorized QA queue to check a
refresh and retry after restoring connectivity. Leave the listings unchanged.

On 2026-12-02 PR #516 scoped the moderation queue and review form to the
signed-in reviewer. Switch between authorized QA moderator accounts with a
photo or rejection form open. After the switch, the queue loads for the current
account and the previous preview and draft are gone. Marketplace administration
shows **Unavailable** when the pending count cannot be read.

The same candidate validates saved food declarations before approval. In the
authorized QA moderation queue, inspect an existing synthetic listing with
incomplete declarations and a prepared listing missing its use-by date. Check
that the reason appears and **Approve** is disabled in both cases.

**Pasul imediat următor:**

1. Pornește [PM-001 #453](https://github.com/caliofmarian-ai/dropi-mobile/issues/453) pentru primul scope selectat și fixează entitatea/platforma/operatorul, autoritatea, contractele, asigurarea, fiscalitatea, plățile, retenția și geografia.
2. Pentru un pilot cu triciclete, Project Owner trebuie să aleagă orașul/municipiul exact din Zone 0 și să pornească [PM-002 #454](https://github.com/caliofmarian-ai/dropi-mobile/issues/454); altfel `passenger_tricycle` rămâne `disabled_legal_gate` fără să blocheze un pack auto aprobat independent.
3. Un responsabil Legal/Compliance și consilieri locali verifică sursele, obțin versiunile primare lipsă și închid P0-urile aplicabile din `docs/legal/LEGAL_GAPS_AND_BLOCKERS.md`.
4. Numai după aprobarea surselor, cerințelor și primului jurisdiction pack, implementează în ordine [PM-003 #455](https://github.com/caliofmarian-ai/dropi-mobile/issues/455), apoi [PM-004 #456](https://github.com/caliofmarian-ai/dropi-mobile/issues/456) și [PM-005 #459](https://github.com/caliofmarian-ai/dropi-mobile/issues/459).
5. Nu activa nicio cursă publică înainte de [PM-006 #457](https://github.com/caliofmarian-ai/dropi-mobile/issues/457) și pilotul controlat [PM-007 #458](https://github.com/caliofmarian-ai/dropi-mobile/issues/458).

---

## 4. Decizii Importante Luate

### 2026-11-30 — Community Offer original price (#362)

The fixed-price offer form requires the seller to select PHP, EUR, USD or RON and
checks that the amount fits the existing two-decimal price column. It uses the
existing currency field and displays the stored price in My community offers.
The server rejects fixed-price submissions without a currency and amounts that
exceed the price column's scale or range. Older Android clients without a
currency selector must update before submitting fixed-price offers after this
server revision goes live. Account preference and conversion remain open.
Promote the calendar in #510 first. When updating the currency
candidate against that baseline, keep the calendar checks and submit lock along
with the new currency and amount validation. After Android publication, open **Marketplace → P2P → Community
offer → fixed price**. Verify that no currency is selected initially, select PHP,
enter a decimal amount, and check the currency label without submitting a real
listing. An existing QA offer can verify the owner-list display.

On 2026-12-01 PR #517 added a price preview and disabled submission for incomplete
fixed-price inputs. In a dry run, select PHP and enter `125,50`. The form
should show **Offer price PHP 125.50**. Enter more than two decimal places to
verify that the form keeps submission disabled. Leave the offer unsubmitted.

On 2026-12-02 PR #517 aligned fixed-price readback in owner history and
Marketplace. Use an existing approved QA listing with a recorded price and
verify the same amount and currency in both views. A fixed-price QA fixture
without usable stored pricing should show **Offer price unavailable**.

The server validates new fixed-price offers against the currency selector.
Check the four choices in an Android dry run. Verify a previously saved QA
offer in another currency still displays its original price. The automated
check covers rejection before the server creates an offer.

> Aceste decizii NU se rediscută fără justificare puternică.

| Data | Decizie | Justificare | Luat de |
|------|---------|-------------|---------|
| 2026-07-07 | Repository-ul GitHub este puntea între agenți AI (Copilot/Manus) | Asigură continuitate indiferent de platformă sau credite disponibile | Fondator + Copilot Agent |
| 2026-07-07 | `SESSION_HANDOVER.md` se actualizează obligatoriu la sfârșitul oricărei sesiuni | Fără actualizare = pierdere de context la switch între platforme | Fondator + Copilot Agent |
| 2026-07-07 | Backend pe Railway, mobile updates prin EAS Updates (OTA), auto-deploy prin GitHub Actions | Workflow 100% cloud, fără dependență de computerul fondatorului | Fondator + Copilot Agent |
| 2026-07-07 | EAS OTA se publică DOAR din branch `main` | Evită update-uri OTA din branch-uri WIP/agent | Copilot Agent |
| 2026-07-07 | `EAS_PROJECT_ID` ca GitHub Actions Variable (nu hardcodat) | Setup fără editare manuală a codului | Copilot Agent |
| 2026-07-07 | APK build automat la fiecare push pe `main` via `eas-build-android.yml` | Fondatorul nu mai are nevoie de terminal local pentru build | Copilot Agent |
| 2026-07-10 | Cheia `update` NU aparține în `eas.json` — aparține în `app.config.ts` sub `expo.updates` | EAS CLI respinge `eas.json` cu cheie `update` la top-level | Copilot Agent |
| 2026-07-10 | `slug` în `app.config.ts` trebuie să fie `"dropiexpodev"` (nu `"dropi-mobile"`) ca să se alinieze cu proiectul EAS înregistrat pe expo.dev | EAS CLI respinge `eas update` dacă slug-ul din config nu se potrivește cu slug-ul proiectului EAS | Copilot Agent |
| 2026-07-11 | Testul SMTP trebuie să fie rezilient la lipsa credentialelor locale (skip controlat, nu fail global) | Evităm blocarea suitei locale/CI când secretul de email nu e setat pe toate mediile | Copilot Agent |
| 2026-07-11 | Runtime standard pentru validare mobilă: telefon + Expo Dev Client + Railway cloud backend/agenți AI; fără localhost în testele reale mobile | Evităm erori false de conectivitate și păstrăm fluxul de lucru cloud-first al proiectului | Fondator + Copilot Agent |
| 2026-07-11 | Versionarea EAS pentru build-uri mobile trebuie gestionată prin `appVersionSource: "remote"` + `autoIncrement: true` | Cu `local`, fiecare build CI pornea din aceeași stare și APK-ul nu mai avansa corect build/version code-ul | Copilot Agent |
| 2026-07-11 | Redirect-ul OAuth nativ trebuie generat din schema activă a build-ului (`Linking.createURL`) și nu dintr-un `bundleId` hardcodat în codul runtime | Evităm callback-uri pe schemă greșită după build/update și reducem erorile de login pe telefon | Copilot Agent |
| 2026-07-12 | Workflow-urile EAS build/update trebuie să valideze explicit `EXPO_PUBLIC_API_BASE_URL` înainte de `eas build`/`eas update` pentru a preveni build-uri silențioase cu URL gol | Fără validare, EAS CLI "încarcă" variabila goală și produce APK-uri nefuncționale fără erori vizibile în CI | Copilot Agent |
| 2026-07-12 | Sursa unică GitHub pentru `EXPO_PUBLIC_API_BASE_URL` este `vars.EXPO_PUBLIC_API_BASE_URL`; nu se folosește `secrets.EXPO_PUBLIC_API_BASE_URL` | Variabila este publică (embedded în bundle-ul JS), iar workflow-urile finale trebuie să rămână consistente între guard și `eas build`/`eas update` | Copilot Agent |
| 2026-07-12 | Reset-password trebuie să eșueze explicit dacă emailul nu poate fi livrat, iar codurile de reset nu se loghează niciodată în clar | Evităm false-positive în UI și expunerea secretelor temporare în log-uri | Copilot Agent |
| 2026-07-12 | `eas-build-android.yml` se declanșează EXCLUSIV prin `workflow_dispatch`, NU la push pe `main` | Cota EAS Free plan este limitată (10 build-uri/lună); un build automat la fiecare commit o epuiza rapid; APK-ul se construiește doar când este explicit solicitat | Copilot Agent |
| 2026-07-12 | Nu se falsifică succesul CI: dacă `eas build` eșuează (indiferent de motiv), CI raportează FAILURE | Un workflow verde trebuie să implice că un APK real a fost produs; exit-0 la quota epuizată ar minți statusul build-ului | Copilot Agent |
| 2026-07-12 | Migrația `0013_agent_orchestrator.sql` trebuie însoțită de `drizzle/meta/0013_snapshot.json`; orice migrație manuală care nu generează automat snapshot-ul drizzle trebuie să îl creeze explicit | Fără snapshot, `drizzle-kit generate` viitor ignoră tabelele noi și generează migrații duplicat | Copilot Agent |
| 2026-07-12 | Mecanismul de migrare în producție folosește `drizzle-orm/mysql2/migrator` (API programmatic) compilat cu esbuild, NU `drizzle-kit migrate` CLI — devDependencies pot fi absente în runtime Railway | `drizzle-kit` este devDep; `drizzle-orm` este dep de producție; Railway poate prune devDeps după build | Copilot Agent |
| 2026-07-12 | `railway.toml` startCommand = `node dist/migrate.mjs && node dist/validate-db.mjs && pnpm start` — migrațiile și validarea rulează înainte de pornirea serverului și blochează startup-ul dacă eșuează | Orice alt ordin (build-time migrate) este mai fragil: build-cache poate sări peste migrate; start-time garantează că DB e gata înainte ca serverul să accepte request-uri | Copilot Agent |
| 2026-07-12 | `OAUTH_SERVER_URL` este OPȚIONAL în Railway production — OAuth Manus este infrastructură legacy; DROPi folosește email/parolă proprie | La startup, SDK-ul logga `console.error` misleading chiar dacă OAuth nu era niciodată apelat în producție; fixat la `console.warn` cu mesaj clar | Copilot Agent |
| 2026-07-12 | `jose` v6 necesită `globalThis.crypto` (Web Crypto API). Pe Node.js < 19, `crypto` nu este expus ca identificator global în ESM fără flag. Polyfill-ul `globalThis.crypto = webcrypto` în `server/_core/index.ts` rezolvă definitiv. | Login producea `ReferenceError: crypto is not defined` la Railway (Node.js 18 LTS) | Copilot Agent |
| 2026-07-12 | Gmail App Password necesită `SMTP_USER` explicit (adresa Gmail care l-a generat). Nicio valoare default nu poate fi hardcodată în cod — fiecare App Password este legat de un cont specific. | Fallback hardcodat `dropi.deliveries@gmail.com` cauza eșec silențios dacă adresa reală era diferită | Copilot Agent |
| 2026-07-14 | Admin provisioning folosește un script one-time compilat (`dist/provision-admin.mjs`), nu auto-seed la startup sau SQL manual | Auto-seed riscă să suprascrie accidental date existente; SQL manual necesită acces direct și expune hash-ul; `createUser` din `server/db.ts` setează mereu `role:"user"` | Copilot Agent |
| 2026-07-13 | Gmail SMTP pe Railway se configurează cu `host/port/secure` explicit + IPv4 pre-resolut (nu `service: "gmail"`) pentru a evita ENETUNREACH pe IPv6 | Nodemailer 9.x alege random IPv4/IPv6 cu `service: "gmail"`; Railway are IPv6 outbound instabil | Copilot Agent |
| 2026-07-13 | `verifySession` cere doar `openId` non-empty; `appId`/`name` sunt opționale ca string gol | `VITE_APP_ID` nu este un env Railway → `appId = ""` → toate sesiunile JWT respinse; HMAC face claims suplimentare redundante pentru securitate | Copilot Agent |
| 2026-07-13 | Teste de invarianți securitate JWT (wrong secret, expired, malformed) sunt obligatorii lângă orice schimbare a verifySession | Dovedesc că HMAC rămâne singura frontieră de securitate, indiferent de claims payload | Copilot Agent |
| 2026-07-15 | `resendVerificationCode` trebuie să arunce TRPCError când livrarea emailului eșuează; succes returnat NUMAI după confirmare proveder | UI-ul arăta "Code Sent" chiar și când emailul nu era livrat (silent failure în backend) | Copilot Agent |
| 2026-09-12 | Passenger Mobility este serviciu separat în C1; nu se creează C4, nu se reutilizează comenzile/livrările de colete și nu se extinde automat în C2/C3 | Canalele sunt contexte operaționale, iar transportul de persoane are lifecycle, risc, autorizare și audit distinct | Project Owner + Codex |
| 2026-09-12 | Un singur cont poate avea capabilități de delivery și rides, dar fiecare capabilitate este autorizată separat per persoană/operator/vehicul/pack/zonă/timp; `isVerified` nu este autoritate pentru pasageri | Previne extinderea nejustificată a unei licențe/document sau a verificării globale la o activitate reglementată diferit | Project Owner + Codex |
| 2026-09-12 | România și Filipine sunt planificate prin pack-uri juridice independente; tricicletele din Zone 0 rămân blocate până la alegerea LGU și confirmare scrisă | TNVS auto este reglementat național, iar transportul cu tricicleta depinde de franciza și regulile LGU | Project Owner + Codex |
| 2026-09-12 | Passenger Mobility rămâne vizibil ca ramură blocată în C1 și se activează etapizat prin `catalog_locked`, `onboarding_open`, `pilot_only`, `public_live` | Produsul nu trebuie omis până la autorizare, dar simpla vizibilitate nu trebuie să permită colectare de date, booking sau operare reglementată | Project Owner + Codex |
| 2026-09-12 | Sursele juridice oficiale se păstrează versionat și verificabil în repository; nicio cerință dependentă de lege nu intră în design/operare fără sursă, interpretare, aprobare și trasabilitate | Previne construirea pe presupuneri, pagini vechi, traduceri inconsistente sau articole secundare | Project Owner + Codex |
| 2026-09-12 | Compania/piața/serviciul și partenerul/persoana/operatorul/vehiculul au porți independente; autorizarea și lansarea sunt etapizate per scope, fără status universal | O licență sau o formă juridică nu se transferă automat între servicii, vehicule, zone ori țări | Project Owner + Codex |
| 2026-09-12 | Cerințele legale și politicile DROPi/asigurătorului sunt etichetate separat | Instruirea sau asigurarea suplimentară poate crește siguranța fără a fi prezentată fals ca atestat emis de stat | Project Owner + Codex |

---

## 5. Contexte Importante

### 2026-11-30 — B2B delivery mode in role lists and mission details (#425)

The merchant B2B Orders list and the delivery-partner Active Deliveries list
show the stored transport mode or an unavailable state. The active list reads
`recordedDeliveryMode` from the existing pilot missions query. Mission Details
also read the persisted mode and show **Vehicle assignment unavailable** until
there is a concrete vehicle assignment. After promotion, confirm the Railway
revision, then check both lists and **Open mission** on Android using existing QA
records with a missing mode and a recorded terrestrial mode. Verify the mode
label and the absence of acceptance or start controls without changing a mission.

On 2026-12-01 PR #518 added a retry for an unavailable mission read. After
publication, open an existing authorized QA mission with the test device
offline. Restore connectivity and tap **Retry Mission Data**. Check that the
recorded mode and assignment state return after a successful read.

On 2026-12-02 PR #518 aligned incident feedback with the persisted failed
status. In an authorized synthetic mission, open the STOP and fallback dialogs
and check that both describe incident reporting. Cancel to leave the record
unchanged. Verify the acknowledged failed state only in a QA environment
authorized for writes.

The same PR displays the saved delivery status under **Mission Details**.
Open existing authorized synthetic missions with recorded transit, delivered,
cancelled and failed states. Verify the status label even when vehicle
assignment is unavailable.

### GitHub Actions Workflows
| Workflow | Fișier | Trigger | Scop |
|----------|--------|---------|------|
| EAS Build Android | `eas-build-android.yml` | `workflow_dispatch` (manual) | Construiește APK development Android |
| EAS Update OTA | `eas-update.yml` | push main | Trimite update OTA pe telefon |
| Railway Notify | `railway-notify.yml` | push main (server/) | Confirmă deploy backend |

### Branch-uri active
| Branch | Scop | Status |
|--------|------|--------|
| `planning/passenger-mobility-c1` | Canon, legal research, UX și backlog pentru Passenger Mobility România/Filipine | Merged în `main` prin PR #478 la `0147e9e1d79d8e33b9b1fd55003877f426eda6e2`; nu este branch activ de implementare |
| `copilot/read-only-verification` | Fix login crypto + Gmail SMTP_USER + conflict resolution pentru PR #32 | Activ, necesită merge |
| `copilot/copilotdatabase-migration-audit` | Fix OAUTH_SERVER_URL opțional (PR #31) | Merged în `main` |
| `copilot/real-device-tests-auth-issues` | RCA auth/reset real-device + fix minim email/reset backend | Merged în `main` (PR #28) |
| `copilot/audit-eas-environment-injection` | Audit EAS env chain + validare workflow EXPO_PUBLIC_API_BASE_URL | Merged în `main` (PR #27) |
| `copilot/fix-apk-versioning-errors` | Fix versionare EAS build + redirect OAuth nativ | Merged în `main` |
| `copilot/fix-build-android-apk-job` | Eliminat trigger push/main; APK build exclusiv manual | Merged în `main` (PR #29) |
| `copilot/funcioneaz-aplicaia-server` | Eliminare fallback localhost pe mobile runtime + fail-fast config API | Merged în `main` |
| `copilot/database-migration-audit` | Audit migrații drizzle + creare snapshot 0013 lipsă + mecanism Railway | Merged în `main` (PR #30) |

### Probleme cunoscute / Datorie tehnică
- `eas.json` — fix top-level update key aplicat ✅
- `app.config.ts` slug — fix aplicat, `slug` aliniat la `"dropiexpodev"` ✅
- `eas.json` versioning — mutat pe `remote` + `autoIncrement` ✅
- `constants/oauth.ts` folosea o schemă derivată din `bundleId` hardcodat, diferită de schema reală a app-ului (`manus20260627`) ✅ fixat
- `react/no-unescaped-entities` în ecrane mobile — fixat (0 errors la lint) ✅
- Reset password returna mesaj fals de succes când emailul nu era livrat și loga codul de reset în clar ✅ fixat în branch-ul `copilot/real-device-tests-auth-issues`
- Implementarea email backend era legată doar de Gmail/`GMAIL_APP_PASSWORD`, deși documentația proiectului indică SMTP generic ✅ fixat în branch-ul `copilot/real-device-tests-auth-issues`
- `drizzle/meta/0013_snapshot.json` lipsea → creat în branch-ul `copilot/database-migration-audit` ✅
- **Mecanism Railway producție** lipsea → `scripts/migrate.ts` + `scripts/validate-db.ts` + `railway.toml` update → PR #30 ✅
- `[OAuth] ERROR:` misleading în Railway production logs → PR #31 merged ✅
- **Login `crypto is not defined`** pe Node.js 18/Railway → polyfill `globalThis.crypto` în `server/_core/index.ts` → PR #32 ✅ (conflict resolved, necesită merge)
- **Gmail email nu sosea** → `SMTP_USER` lipsea din Railway + hardcoded default greșit în cod → fix în PR #32 ✅ (necesită merge + setare Railway manual)
- Backend pe Railway necesită setup manual cont + variabile de mediu din `.env.example`

### Tehnologii principale
- **Framework:** React Native + Expo SDK 54
- **Preview:** Expo Dev Client (NU Expo Go) + EAS Updates (OTA)
- **Build:** EAS Build (Android APK) via GitHub Actions
- **Backend deploy:** Railway (24/7, auto-deploy din GitHub)
- **Mobile updates:** EAS Updates via GitHub Actions (la fiecare commit pe `main`)
- **AI Agents:** sistem intern de orchestrare implementat

---

### 2026-11-30 — Community Offer food declarations (#364)

The candidate adds read-only **View food declarations** to the existing Community Offer discovery on base `5921203`. The list uses the expiry from `publicCommunityOffers`. An offer reaching expiry drops out of the list and an open panel shows that it is unavailable, including on return from the background. A failed discovery read displays **Retry community offers** and hides any stale disclosure. A successful empty result has its own message. Acquisition and acknowledgement remain in #364. After Railway and Android publication, use an existing approved food QA offer in the configured zone to verify seller attribution, the displayed fields and Android Back. If an existing QA offer is near expiry, leave its panel open through expiry. Verify retry by restoring the test device's connection. Record the EAS or APK release and the physical phone result separately.

On 2026-12-01 PR #513 added a fresh discovery read when the declaration panel opens or returns to the foreground. After a read is paused or fails, restore connectivity and tap **Retry community offers** in the open panel. Verify declarations appear only for an offer still present in the current discovery result.

On 2026-12-02 the panel switched to an exact listing lookup. With an authorized QA offer open, verify that declarations remain available after newer fixtures move it off the first page. When the selected offer closes or expires, the panel shows it as unavailable.

For list acceptance, leave **Marketplace** or background the app and then return. With an authorized QA offer withdrawn during the absence, the Community Offers list should refresh automatically and omit it. Product browsing remains available while Community Offers recheck their zone.

---

## 6. Instrucțiuni pentru Manus (la reluarea sesiunii acolo)

Când deschizi o sesiune nouă în Manus, dă-i această instrucțiune:

```
Citește canonical/SESSION_HANDOVER.md și canonical/AI_DEVELOPMENT_HANDOVER_CANON.md 
din repository-ul https://github.com/caliofmarian-ai/dropi-mobile.
Continuă de la "Pasul Următor Concret" definit în SESSION_HANDOVER.md.
Nu reporni proiectul de la zero. Continuă ce există.
```

---

### 2026-11-30 — Tracking sample freshness (#396)

The candidate from `5921203` uses the existing authenticated stream in Live Tracking and B2B mission supervision. It marks fresh broadcasts live for up to 30 seconds, ages observations using their server timestamps, and retains the last known position after the pilot stops or the connection closes within the same session. Logging out or changing session hides the previous telemetry and closes its connection. Cached subscription positions and stale ETA are handled separately. No map provider or fixed-point data contract was added.

On 2026-12-01 PR #514 bounded a stalled connection or authentication attempt to 15 seconds. The client retires the stalled socket, displays the timeout, and enables **Retry tracking**. After publication, use an authorized synthetic order to check reconnection and confirm that **LIVE** only returns after a fresh sample.

With an authorized B2B QA mission, open **Live Tracking** from mission supervision, then return to the mission. The covered screen releases its subscription. On return, any retained position is last known until a fresh broadcast arrives. Repeat by backgrounding and reopening the app.

In the same candidate, stop the last broadcaster for an authorized synthetic
order or mission while the viewer remains connected. **Live Tracking** shows
**LAST KNOWN** for a retained observation and reports the pilot interruption.
When the broadcaster sends a fresh position again, **LIVE** returns.

After publication, verify with an authorized QA tracking fixture. Open **Live Tracking**, let a running broadcast deliver a position, then pause the updates. Verify **LAST KNOWN**, the timestamp, and removal of the live ETA. Use **Show tracking details** to inspect the coordinates. Interrupt the subscriber connection, then restore it and use **Retry tracking** if the screen is offline. Check that a fresh update restores **LIVE**. Switch to a QA session without access to the order and verify that the previous position and ETA are gone. Phones and the map work in #396/#426 still need separate evidence.

---

## 7. Instrucțiuni pentru GitHub Copilot Agent (la reluarea sesiunii aici)

Când deschizi o sesiune nouă în GitHub Copilot Agent, agentul primește automat contextul din repository. Asigură-te că prima instrucțiune menționează:

```
Citește canonical/SESSION_HANDOVER.md înainte de orice altă acțiune și continuă 
de la Pasul Următor Concret.
```

---

## 8. Versioning

Acest document: **v1.24.0**
Data creării: 2026-07-07
Ultima actualizare: 2026-09-12
Actualizat de: Codex — corpus juridic canonic versionat, trasabilitate sursă–cerință–control, porți independente companie/partener și registru explicit de blocaje; versiune incrementată la v1.24.0.

> **REAMINTIRE:** Orice agent care lucrează pe DROPi TREBUIE să actualizeze acest fișier la sfârșitul sesiunii. Fără actualizare = next agent pornește orb.

## 9. 2026-11-30 — Main promotion (#476)

The proposed GitHub rule targets `main` with a reviewed PR and `Run DROPi test suites` from GitHub Actions for all PRs to `main`. The deployment guide records how to verify the rule and recover through the reviewed PR path. At `5921203`, GitHub still returned no active rules. Recent PR review histories did not identify an independent approver. Confirm an eligible reviewer and record active ruleset evidence before promoting #510, then revalidate #511 against the resulting `main`.

On 2026-12-01 PR #512 added local checks for the proposed main rules, the
always-running required job and both distinct Privacy check names. The checks
do not apply repository settings. Verify the effective rules in GitHub before
promotion.

PR #512 also names `DROPi Privacy controls` and `DROPi Privacy rights reporting`
so each always-running check can be identified on the current PR head. Existing
heads can still show `validate` until refreshed on the updated workflow files.

On 2026-12-02 a local rehearsal confirmed that #510 conflicts with both #517
and #519 in `app/p2p.tsx`. Follow the overlapping-PR instructions in Deployment
after #510 lands. The PR #512 checkpoint records the tested revisions and
local results. Rebuild the evidence from the updated PR heads before promotion.
