import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { canReuseParcelAddresses, filterSavedParcelAddresses, parcelPointChange, planParcelAddressReuse, selectRecordedParcelPoints } from "../lib/private-parcel-addresses";
import { sameSavedAddressSnapshot, savedAddressStreetEdit } from "../shared/saved-account-address";
import { getMarketplaceDeliveryAddressError } from "../shared/marketplace-policy";
import { communityOfferConditionLabel, communityOfferExpiryLabel, communityOfferFoodFields, visibleCommunityOffers } from "../lib/community-offer-visibility";

function source(path: string) {
  return readFileSync(resolve(process.cwd(), path), "utf8");
}

test("Private parcel confirms current location before replacing an attached point", () => {
  const screen = source("app/p2p.tsx");
  const view = screen.slice(screen.indexOf("function renderParcelLocation("), screen.indexOf("async function cancelPrivateParcel("));
  assert.match(view, /if \(!location\) return void attachParcelLocation\(field, address\);[\s\S]*?setDevicePointReplacement\(\{ field, address, point: location \}\)/);
  assert.match(view, /devicePointReplacement\.address === address && devicePointReplacement\.point === location/);
  assert.match(view, /onPress=\{\(\) => setDevicePointReplacement\(null\)\}>[\s\S]*?Keep attached point/);
  assert.match(view, /onPress=\{\(\) => void attachParcelLocation\(field, address, location\)\}>[\s\S]*?Use current location instead/);
  const capture = screen.slice(screen.indexOf("async function attachParcelLocation("), screen.indexOf("function removeParcelLocation("));
  assert.match(capture, /!controller\.signal\.aborted && accountScreenActive\.current && isCurrentSession\(token\)/);
  assert.match(capture, /current\?\.ownerId !== user\.id \|\| current\[field\] !== address/);
  assert.match(capture, /if \(current\[key\] !== previousPoint\) return current;/);
  assert.match(screen, /if \(!isFocused\) parcelLocationRequest\.current\?\.controller\.abort\(\);\s*\}, \[isFocused, token\]\)/);
});

test("Private parcel explains why GPS requires the address for that endpoint", () => {
  const screen = source("app/p2p.tsx");
  const view = screen.slice(screen.indexOf("function renderParcelLocation("), screen.indexOf("async function cancelPrivateParcel("));
  assert.match(view, /const endpoint = field === "pickupAddress" \? "pickup" : "delivery";/);
  assert.match(screen, /if \([\s\S]*?parcelLocationRequest\.current \|\| parcelSubmissionInFlight\.current \|\| !hasVisibleMarketplaceText\(address\)\) return;/);
  assert.match(view, /const addressMissing = !hasVisibleMarketplaceText\(address\);/);
  assert.match(view, /const disabled = createParcel\.isPending \|\| \(!capturing && \(!!capturingLocation \|\| addressMissing\)\);/);
  assert.match(view, /\{addressMissing && \([\s\S]*?Enter a readable \{endpoint\} address to attach its GPS point\./);
});

test("Marketplace discovery uses live APIs and contains no product or merchant mocks", () => {
  const file = source("app/(tabs)/marketplace.tsx");
  assert.match(file, /trpc\.product\.listActive\.useQuery/);
  assert.match(file, /trpc\.p2p\.publicCommunityOffers\.useQuery/);
  assert.doesNotMatch(file, /MOCK_PRODUCTS|MOCK_MERCHANTS/);
  assert.doesNotMatch(file, /Manila-Central/);
});

test("Marketplace reads seller food declarations from governed community discovery", () => {
  const file = source("app/(tabs)/marketplace.tsx");
  const panel = file.slice(file.indexOf("function CommunityOfferDetails("), file.indexOf("function ProductCard("));
  assert.match(file, /ListHeaderComponent=\{\([\s\S]*?>Community offers<\/Text>[\s\S]*?communityOffers\.map/);
  assert.match(panel, /const category = offer\?\.category \? getMarketplaceCategoryPolicy\(offer\.category\)/);
  assert.match(panel, /const isFood = category\?\.id === "food-groceries"/);
  assert.match(panel, /\{isFood && \([\s\S]*?<CommunityFoodAcknowledgement/);
  assert.match(file, /offer=\{selectedOffer\}/);
  assert.match(panel, /communityOfferFoodFields\(offer\?\.foodSafety, offer\?\.itemCondition\)/);
  assert.match(panel, /provided by the seller/);
  assert.match(panel, /\|\| "Not provided"/);
  assert.match(panel, /\{unavailableMessage\}/);
  assert.match(file, /unavailableMessage=\{offerDetailUnavailable \? "This offer could not be checked\." : "This offer is no longer available\."\}/);
  assert.match(panel, /onRequestClose=\{onClose\}/);
  assert.doesNotMatch(panel, /\.useMutation\(|mutateAsync\(|addMarketplaceCartItem\(/);

  const discovery = source("server/p2p-router.ts").split("publicCommunityOffers:")[1].split("createPrivateParcel:")[0];
  assert.match(discovery, /eq\(p2pCommunityListings\.status, "approved"\)/);
  assert.match(discovery, /UNIX_TIMESTAMP\(\)[\s\S]*?const asOf = new Date\(clock\.epochSeconds \* 1000\)/);
  assert.match(discovery, /gt\(p2pCommunityListings\.expiresAt, asOf\)/);
  assert.match(discovery, /communityFoodDisclosure\(offer, asOf\)/);
  assert.match(discovery, /foodSafety: p2pCommunityListings\.foodSafety/);
});

test("the food disclosure distinguishes unknown required details and optional dates", () => {
  const file = source("app/(tabs)/marketplace.tsx");
  const panel = file.slice(file.indexOf("function CommunityOfferDetails("), file.indexOf("function ProductCard("));
  const saved = { ingredients: " Rice ", allergens: "   ", storageInstructions: " Chilled ", useByDate: "" };
  const labels = ["Ingredients", "Allergens", "Storage and handling", "Use-by or consumption date"];
  assert.deepEqual(communityOfferFoodFields(saved, "prepared").map(({ label }) => label), labels);
  assert.deepEqual(communityOfferFoodFields(saved, "prepared").map(({ value }) => value), ["Rice", "", "Chilled", ""]);
  assert.deepEqual(communityOfferFoodFields(saved, "new").map(({ label }) => label), labels.slice(0, 3));
  assert.deepEqual(
    communityOfferFoodFields({ ...saved, useByDate: " 2027-01-02 " }, "new").map(({ value }) => value),
    ["Rice", "", "Chilled", "2027-01-02"],
  );
  assert.ok(communityOfferFoodFields(null, "prepared").every(({ value }) => value === ""));
  assert.match(panel, /hasMissingDeclarations = fields\.some\(\(\{ value \}\) => !value\)/);
  assert.match(panel, /hasMissingDeclarations && \([\s\S]*?Treat the missing details as unknown/);
});

test("seller history shows the saved condition from the refreshed owner rows", () => {
  const screen = source("app/p2p.tsx");
  const history = screen.slice(screen.indexOf("visibleOffers.map("), screen.indexOf("My private parcels</Text>"));
  assert.match(history, /Item condition: \{communityOfferConditionLabel\(offer\.itemCondition\)\}/);
  assert.match(screen, /offerHistory\.filter\(\(offer\) => offer\.ownerId === user\?\.id\)/);
  assert.match(screen, /offerHistoryReady = isFocused && offersQuery\.isSuccess && !offerHistoryUnavailable && !offerHistoryChecking/);
});

test("Community Offer receipts open the exact owner record and retain a way back to all offers", () => {
  const screen = source("app/p2p.tsx");
  const action = screen.slice(screen.indexOf("function offerHistoryAction("), screen.indexOf("async function checkPreviousOfferSubmission("));
  assert.match(action, /text: "View this offer"/);
  assert.match(action, /function offerHistoryAction\(listingId: number, returnToSearch = false\)/);
  assert.match(action, /if \(!accountScreenActive\.current \|\| !isCurrentSession\(token\)\) return;\s*setViewedOffer\(\{ listingId, token, returnToSearch \}\);\s*refreshOfferHistory\(\);/);
  assert.match(action, /scrollTo\(\{ y: offerHistoryTop\.current/);
  assert.doesNotMatch(action, /mutate|resetOfferForm/);
  assert.match(screen, /offerHistoryAction\(saved\.listingId\)/);
  assert.equal((screen.match(/offerHistoryAction\(savedOffer\.listingId\)/g) ?? []).length, 2);
  assert.match(screen, /const viewedOfferId = viewedOffer && isCurrentSession\(viewedOffer\.token\)/);
  assert.match(screen, /ownOffers\.filter\(\(\{ offer \}\) => offer\.id === viewedOfferId\)/);
  assert.match(screen, /function changeOfferHistorySearch\(value: string\) \{\s*setOfferToClose\(null\);\s*setOfferHistorySearch\(value\);/);
  assert.match(screen, /function showAllOffers\(\) \{\s*setViewedOffer\(null\);\s*changeOfferHistorySearch\(""\);/);
  assert.match(screen, /onPress=\{showAllOffers\}[\s\S]*?Show all offers/);
  assert.match(screen, /offerHistoryReady && visibleOffers\.length === 0[\s\S]*?This offer is unavailable in your history/);
});

test("seller history opens the exact saved description from a refreshed owner card", () => {
  const screen = source("app/p2p.tsx");
  const history = screen.slice(screen.indexOf("visibleOffers.map("), screen.indexOf("My private parcels</Text>"));
  assert.match(history, /\{viewedOfferId === offer\.id \? \([\s\S]*?Saved description[\s\S]*?\{offer\.description\?\.trim\(\) \|\| "Unavailable"\}\s*<\/Text>\s*<\/View>\s*\) : \(/);
  assert.match(history, /onPress=\{offerHistoryAction\(offer\.id, !!offerSearch\)\.onPress\}[\s\S]*?View offer details/);
  const detailHeader = screen.slice(screen.indexOf("{viewedOfferId !== null && ("), screen.indexOf("{showOfferSearch && ("));
  assert.match(detailHeader, /viewedOfferId !== null && \([\s\S]*?viewedOffer\?\.returnToSearch && \([\s\S]*?setOfferToClose\(null\);\s*setViewedOffer\(null\);\s*\}\}[\s\S]*?Back to search results/);
  assert.match(screen, /const offerHistory = offerHistoryReady \? offersQuery\.data : \[\];/);
});

test("the seller can search their offer history without filtering receipt lookup", () => {
  const screen = source("app/p2p.tsx");
  const state = screen.slice(screen.indexOf("const viewedOfferId ="), screen.indexOf("const nextOfferExpiry ="));
  const history = screen.slice(screen.indexOf('>My community offers</Text>'), screen.indexOf("visibleOffers.map("));
  assert.match(state, /offerHistorySearch\.trim\(\)\.toLowerCase\(\)/);
  assert.match(state, /viewedOfferId !== null\s*\? ownOffers\.filter\(\(\{ offer \}\) => offer\.id === viewedOfferId\)/);
  assert.match(state, /String\(offer\.id\) === offerReference[\s\S]*?offer\.title\.toLowerCase\(\)\.includes\(offerSearch\)/);
  assert.match(state, /const showOfferSearch = viewedOfferId === null && \(\s*!!offerHistorySearch \|\| !!offersQuery\.data\?\.some\(\(\{ ownerId \}\) => ownerId === user\?\.id\)/);
  assert.match(history, /\{showOfferSearch && \([\s\S]*?Search my community offers by number or title/);
  assert.match(screen, /const offerHistory = offerHistoryReady \? offersQuery\.data : \[\];/);
  assert.match(history, /viewedOfferId === null && offerSearch && ownOffers\.length > 0\s*\? "No community offers match your search\."\s*: viewedOfferId === null \? "No community offers yet\."/);
  assert.match(screen, /function changeOfferHistorySearch\(value: string\) \{\s*setOfferToClose\(null\);\s*setOfferHistorySearch\(value\);/);
});

test("the seller history shows the policy version and acceptance time recorded on the offer", () => {
  const screen = source("app/p2p.tsx");
  const history = screen.slice(screen.indexOf("visibleOffers.map("), screen.indexOf("My private parcels</Text>"));
  assert.match(screen, /offerHistory\.filter\(\(offer\) => offer\.ownerId === user\?\.id\)[\s\S]*?attestedAt: offer\.attestedAt \? new Date\(offer\.attestedAt\) : null/);
  assert.match(history, /Accepted policy version: \{offer\.policyVersion\?\.trim\(\) \|\| "Unavailable"\}/);
  assert.match(history, /Rules accepted at: \{attestedAt && Number\.isFinite\(attestedAt\.getTime\(\)\)[\s\S]*?attestedAt\.toLocaleString\(undefined, \{ dateStyle: "medium", timeStyle: "short" \}\)[\s\S]*?: "Unavailable"\}/);
  assert.doesNotMatch(history, /MARKETPLACE_LISTING_POLICY_VERSION|offer\.moderationNote/);
  assert.match(history, /\{viewedOfferId === offer\.id && \(\s*<View[^>]*>\s*<Text[^>]*>Saved posting declarations<\/Text>\s*\{MARKETPLACE_LISTING_DECLARATIONS\.map\(\(\{ key, label \}\) => \{\s*const value = offer\.attestationData\?\.\[key\];/);
  assert.match(history, /value === true \? "Confirmed" : value === false \? "Not confirmed" : "Not recorded"/);
});

test("the seller history shows the saved submission time even when moderation is pending", () => {
  const screen = source("app/p2p.tsx");
  const history = screen.slice(screen.indexOf("visibleOffers.map("), screen.indexOf("My private parcels</Text>"));
  assert.match(screen, /offerHistory\.filter\(\(offer\) => offer\.ownerId === user\?\.id\)[\s\S]*?submittedAt: offer\.createdAt \? new Date\(offer\.createdAt\) : null/);
  assert.match(history, /Submitted at: \{submittedAt && Number\.isFinite\(submittedAt\.getTime\(\)\)\s*\? submittedAt\.toLocaleString\(undefined, \{ dateStyle: "medium", timeStyle: "short" \}\)\s*: "Unavailable"\}/);
});

test("the Community Offer draft cannot change while the submission awaits a result", () => {
  const screen = source("app/p2p.tsx");
  const form = screen.slice(screen.indexOf(">Community offer</Text>"), screen.indexOf(">My community offers</Text>"));
  const submit = screen.slice(screen.indexOf("async function submitOffer()"), screen.indexOf("function stopParcelLocation("));
  assert.match(screen, /offerDraftLocked = isSubmittingOffer \|\| isCheckingOfferSubmission/);
  assert.match(screen, /photoControlsDisabled = isPickingPhoto \|\| offerDraftLocked/);
  assert.match(screen, /function editOfferDraft\(change: \(\) => void\) \{\s*if \(!offerSubmission.current\) change\(\);/);
  const textFields = [...form.matchAll(/<TextInput\b[\s\S]*?\/>/g)].map(([field]) => field);
  assert.equal(textFields.length, 7);
  for (const field of textFields) {
    assert.match(field, /editable=\{!offerDraftLocked\}/);
    assert.match(field, /onChangeText=\{\(value\) => editOfferDraft\(/);
  }
  for (const key of ["type", "policy.id", "condition", "key"]) {
    const control = form.split(`key={${key}}`)[1]?.split("onPress=")[0];
    assert.ok(control, `Missing offer control ${key}`);
    assert.match(control, /disabled=\{offerDraftLocked\}/);
  }
  assert.match(form, /if \(offerSubmission.current\) return;\s*setExpiryDate\(expiry\)/);
  assert.match(form, /isSubmittingOffer \? "Submitting offer…"/);
  assert.match(form, /Policy version: \{MARKETPLACE_LISTING_POLICY_VERSION\}/);
  assert.match(submit, /createOffer\.mutateAsync\(\{[\s\S]*?policyVersion: MARKETPLACE_LISTING_POLICY_VERSION,\s*attestation: \{/);
  assert.match(submit, /offerSubmission.current = true;\s*setIsSubmittingOffer\(true\);[\s\S]*await imageToBase64/);
  assert.match(submit, /await imageToBase64\(image\)\.catch[\s\S]*?if \(!isCurrent\(\)\) return;[\s\S]*?if \(issue\) return Alert.alert\("Check item photos"[\s\S]*?getMarketplaceSubmissionAttempt\(offerAttemptKey\)[\s\S]*?createOffer.mutateAsync/);
  assert.match(submit, /if \(!savedOffer.recovered\) resetOfferForm\(\);/);
  assert.match(submit, /finally \{\s*offerSubmission.current = false;\s*setIsSubmittingOffer\(false\);/);
});

test("clearing a draft offer expiry keeps the future date requirement and respects the submission lock", () => {
  const screen = source("app/p2p.tsx");
  const field = screen.slice(screen.indexOf("Offer expiry *</Text>"), screen.indexOf("Marketplace posting declarations *</Text>"));
  const clear = field.slice(field.indexOf("{expiryDate !== null && ("), field.indexOf("This date has expired"));
  assert.match(clear, /disabled=\{offerDraftLocked\}[\s\S]*?editOfferDraft\(\(\) => \{\s*setExpiryDate\(null\);\s*setShowExpiryCalendar\(false\);[\s\S]*?Clear expiry date/);
  assert.doesNotMatch(clear, /resetOfferForm|setAttestation|submitOffer/);
  assert.match(field, /expiryLabel \?\? "Choose expiry date"/);
  assert.match(screen, /function editOfferDraft\(change: \(\) => void\) \{\s*if \(!offerSubmission.current\) change\(\);/);
  assert.match(screen, /expiresAt: expiryDate[\s\S]*?communityOfferRequirements\(offerDraft, expiryClock\)[\s\S]*?offerSubmitDisabled = [^;]*offerRequirements.length > 0/);
});

test("moderation preview reports loading, completion and retry for the selected photo", () => {
  const screen = source("app/admin/p2p-moderation.tsx");
  const image = screen.slice(screen.indexOf("function ModerationPreviewImage("), screen.indexOf("function ModerationPhotoPreview("));
  assert.match(image, /useState<"loading" \| "loaded" \| "failed">\("loading"\)/);
  assert.match(image, /loadState === "loading" && \([\s\S]*?accessibilityLiveRegion="polite"[\s\S]*?Loading photo…/);
  assert.match(image, /if \(!source \|\| loadState === "failed"\)[\s\S]*?Photo unavailable[\s\S]*?\{source && \([\s\S]*?onPress=\{\(\) => setLoadState\("loading"\)\}/);
  assert.match(image, /onLoad=\{\(\) => setLoadState\("loaded"\)\}/);
  assert.match(image, /onError=\{\(\) => setLoadState\("failed"\)\}/);
  assert.match(screen, /<ModerationPreviewImage key=\{`\$\{number\}:\$\{url\}`\} url=\{url\} token=\{token\}/);
});

test("moderators can refresh both a loaded and an empty queue without a swipe", () => {
  const screen = source("app/admin/p2p-moderation.tsx");
  const queue = screen.slice(screen.indexOf("P2P Community Moderation</Text>"), screen.indexOf("{visibleOffers.map"));
  const manual = queue.slice(queue.indexOf("{queueReady && ("), queue.indexOf("{decidingOfferId !== null && ("));
  assert.match(manual, /accessibilityRole="button"\s*accessibilityState=\{\{ disabled: isDeciding \}\}\s*disabled=\{isDeciding\}/);
  assert.match(manual, /if \(!decisionInFlight\.current\) refreshQueue\(\);[\s\S]*?Refresh queue/);
  assert.doesNotMatch(manual, /hasOffers/);
  assert.match(queue, /queueChecking && !queueUnavailable[\s\S]*?accessibilityLiveRegion="polite"[\s\S]*?Checking moderation queue…/);
  assert.match(queue, /queueUnavailable && \([\s\S]*?onPress=\{refreshQueue\}/);
  assert.match(queue, /queueReady && !hasOffers[\s\S]*?Queue empty/);
});

test("moderators can find an authorized pending offer by reference or title without carrying over approval confirmation", () => {
  const screen = source("app/admin/p2p-moderation.tsx");
  assert.ok(screen.includes("const reference = /^(?:offer\\s+)?#?(\\d+)$/.exec(search)?.[1];"));
  assert.match(screen, /const showOfferSearch = hasOffers \|\| !!offerSearch;/);
  assert.match(screen, /\{showOfferSearch && \([\s\S]*?value=\{offerSearch\}[\s\S]*?onChangeText=\{changeOfferSearch\}/);
  assert.match(screen, /const offers = queueReady \? pending\.data : \[\]/);
  assert.match(screen, /const visibleOffers = search \? offers\.filter[\s\S]*?String\(listing\.id\) === reference[\s\S]*?listing\.title\.toLowerCase\(\)\.includes\(search\)\) : offers/);
  assert.match(screen, /function changeOfferSearch[\s\S]*?if \(decisionInFlight\.current\) return;\s*setApprovalConfirmation\(null\);\s*setOfferSearch\(value\);/);
  assert.match(screen, /onChangeText=\{changeOfferSearch\}[\s\S]*?onPress=\{\(\) => changeOfferSearch\(""\)\}/);
  assert.match(screen, /queueReady && hasOffers && visibleOffers\.length === 0[\s\S]*?No pending offers match your search\./);
  assert.match(screen, /\{visibleOffers\.map\(\(listing\)[\s\S]*?Offer #\{listing\.id\}/);
});

test("moderators see the recorded operating zone and offer reference before approving", () => {
  const screen = source("app/admin/p2p-moderation.tsx");
  assert.match(screen, /const operatingZone = listing\.zone\?\.trim\(\);/);
  assert.match(screen, /Operating zone: \{operatingZone \|\| "Unavailable"\}/);
  assert.match(screen, /\{confirmingApproval && \([\s\S]*?Approving offer #\{listing\.id\}[\s\S]*?eligible Marketplace buyers in \{operatingZone \|\| "its operating zone"\}/);
});

test("moderation controls stay locked until an uncertain decision has been checked", () => {
  const screen = source("app/admin/p2p-moderation.tsx");
  const decision = screen.slice(screen.indexOf("async function moderateListing("), screen.indexOf("  return (\n    <ScreenContainer", screen.indexOf("async function moderateListing(")));
  assert.match(decision, /decisionInFlight.current = true;\s*setDecidingOfferId\(listingId\);\s*try \{\s*await moderate.mutateAsync/);
  assert.match(decision, /myCommunityOfferApproval\.query[\s\S]*myCommunityOfferRejection\.query[\s\S]*finally \{\s*decisionInFlight.current = false;\s*if \(mounted.current\) setDecidingOfferId\(null\);/);
  assert.match(screen, /decidingOfferId !== null && \([\s\S]*?Checking moderation decision for offer #\{decidingOfferId\}…/);
  assert.match(screen, /offerIdNeedingRefresh !== null[\s\S]*?Refresh the queue to check the decision for offer #\$\{offerIdNeedingRefresh\}/);
  assert.match(screen, /if \(!canApplyRefresh\(\) \|\| !result\.isSuccess \|\| result\.isPaused \|\| result\.isFetching\) return;\s*setOfferIdNeedingRefresh\(null\)/);
  assert.match(decision, /setOfferIdNeedingRefresh\(listingId\);\s*refreshQueue\(\);/);
  assert.match(screen, /approveDisabled = isDeciding \|\| approvalBlock !== null/);
  assert.match(screen, /rejectDisabled = isDeciding \|\| reasonLength === 0 \|\| reasonTooLong/);
  assert.match(screen, /editable=\{!isDeciding\}\s*onChangeText=\{\(note\) => \{\s*if \(decisionInFlight.current\) return;/);
  assert.match(screen, /disabled=\{isDeciding\}\s*onPress=\{\(\) => \{ if \(!decisionInFlight.current\) setRejectionDraft\(null\);/);
});

test("moderators see the missing required food evidence even before a decision", () => {
  const screen = source("app/admin/p2p-moderation.tsx");
  assert.match(screen, /getMarketplaceCategoryPolicy\(listing\.category \?\? ""\)\?\.id === "food-groceries" \|\| listing\.foodSafety\s*\? communityOfferFoodFields\(listing\.foodSafety, listing\.itemCondition\)\s*: \[\]/);
  assert.match(screen, /\{foodFields\.length > 0 && \([\s\S]*?foodFields\.map\(\(\{ label, value \}\) => \([\s\S]*?\{label\}: \{value \|\| "Not recorded"\}/);
  assert.match(screen, /const approvalBlock = communityOfferApprovalBlock\(listing, reviewTime\);/);
  assert.deepEqual(communityOfferFoodFields(null, "prepared").map(({ label }) => label), [
    "Ingredients", "Allergens", "Storage and handling", "Use-by or consumption date",
  ]);
  assert.equal(communityOfferFoodFields(null, "new").some(({ label }) => label === "Use-by or consumption date"), false);
});

test("seller history displays the owner's recorded food declarations with no acknowledgement action", () => {
  const screen = source("app/p2p.tsx");
  const section = screen.slice(screen.indexOf("function OfferHistoryFoodDeclarations"), screen.indexOf("export default function P2pScreen"));
  assert.match(screen, /offerHistoryReady = isFocused && offersQuery\.isSuccess && !offerHistoryUnavailable && !offerHistoryChecking/);
  assert.match(screen, /offerHistory\.filter\(\(offer\) => offer\.ownerId === user\?\.id\)/);
  assert.match(screen, /visibleOffers\.map[\s\S]*?getMarketplaceCategoryPolicy\(offer\.category \?\? ""\)\?\.id === "food-groceries" && \([\s\S]*?<OfferHistoryFoodDeclarations declarations=\{offer\.foodSafety\} itemCondition=\{offer\.itemCondition\}/);
  assert.match(section, /accessibilityState=\{\{ expanded \}\}/);
  assert.match(section, /communityOfferFoodFields\(declarations, itemCondition\)\.map/);
  assert.match(section, /View saved food declarations/);
  assert.match(section, /Not provided/);
  assert.doesNotMatch(section, /Acknowledgement|moderationNote|trpc|mutate|foodDisclosureRevision/);
});

test("offer details show only the recorded condition after the selected offer is rechecked", () => {
  for (const [value, label] of [["new", "New"], ["used", "Used"], ["prepared", "Prepared"], ["other", "Other"]]) {
    assert.equal(communityOfferConditionLabel(value), label);
  }
  for (const value of [null, undefined, "", "legacy", "constructor"]) {
    assert.equal(communityOfferConditionLabel(value), "Condition unavailable");
  }
  const file = source("app/(tabs)/marketplace.tsx");
  const panel = file.slice(file.indexOf("function CommunityOfferDetails("), file.indexOf("function ProductCard("));
  assert.match(panel, /checking \? \([\s\S]*?\) : offer \? \([\s\S]*?communityOfferConditionLabel\(offer.itemCondition\)/);
});

test("Marketplace and food declarations show the stored offer expiry as local date and time", () => {
  const expiry = new Date("2026-12-04T15:40:00.000Z");
  const expected = expiry.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
  assert.equal(communityOfferExpiryLabel(expiry), "Offer expires " + expected);
  assert.equal(communityOfferExpiryLabel(expiry.toISOString()), "Offer expires " + expected);
  assert.equal(communityOfferExpiryLabel("unavailable"), "Offer expiry unavailable");

  const file = source("app/(tabs)/marketplace.tsx");
  const panel = file.slice(file.indexOf("function CommunityOfferDetails("), file.indexOf("function ProductCard("));
  assert.match(panel, /communityOfferExpiryLabel\(offer\.expiresAt\)/);
  assert.equal(communityOfferFoodFields({ useByDate: "2027-01-02" }, "prepared").at(-1)?.value, "2027-01-02");
  assert.match(file, /communityOffers\.map[\s\S]*?communityOfferExpiryLabel\(offer\.expiresAt\)/);
});

test("the public Marketplace browses community offer pages using the current account and zone", () => {
  const file = source("app/(tabs)/marketplace.tsx");
  assert.match(file, /const COMMUNITY_PAGE_SIZE = 10/);
  assert.match(file, /communityOffset = offerPage\?\.zone === zone && offerPage\.viewerId === viewerId \? offerPage\.offset : 0/);
  assert.match(file, /communityQuery = trpc\.p2p\.publicCommunityOffers\.useQuery\(\s*\{ zone, limit: COMMUNITY_PAGE_SIZE, offset: communityOffset \}/);
  assert.match(file, /hasNextCommunityPage = communityQuery\.isSuccess && !communityUnavailable && !communityRefreshing\s*&& communityOffset \+ COMMUNITY_PAGE_SIZE < communityQuery\.data\.total/);
  assert.match(file, /communityOffset > 0 && \([\s\S]*?setOfferPage\(\{ zone, viewerId, offset: communityOffset - COMMUNITY_PAGE_SIZE \}\)[\s\S]*?Previous offers/);
  assert.match(file, /hasNextCommunityPage && \([\s\S]*?setOfferPage\(\{ zone, viewerId, offset: communityOffset \+ COMMUNITY_PAGE_SIZE \}\)[\s\S]*?Next offers/);
  assert.match(file, /communityOffers\.length === 0[\s\S]*?communityOffset === 0 \? "No current community offers to show\." : "No current offers on this page\."/);
});

test("cached community offers expire at the stored instant and the next boundary stays current", () => {
  const now = Date.parse("2026-11-30T13:00:00Z");
  const long = { id: 1, expiresAt: new Date(now + 1000) };
  const short = { id: 2, expiresAt: new Date(now + 20).toISOString() };
  const expired = { id: 3, expiresAt: new Date(now) };
  const invalid = { id: 4, expiresAt: "unavailable" };
  const cached = [long, short, expired, invalid];

  assert.deepEqual(visibleCommunityOffers(cached, now), { offers: [long, short], nextExpiry: now + 20 });
  assert.deepEqual(visibleCommunityOffers(cached, now + 20), { offers: [long], nextExpiry: now + 1000 });
  assert.deepEqual(visibleCommunityOffers(cached, now + 1000), { offers: [], nextExpiry: null });
});

test("Marketplace refreshes offer expiry while open and when Android returns to foreground", () => {
  const file = source("app/(tabs)/marketplace.tsx");
  assert.match(file, /visibleCommunityOffers\(\s*communityQuery\.isSuccess && !communityUnavailable \? communityQuery\.data\.offers : \[\]/);
  assert.match(file, /nextExpiry - Date\.now\(\)/);
  assert.match(file, /setTimeout\(\(\) => setOfferClock\(Date\.now\(\)\), delay\)/);
  assert.match(file, /AppState\.addEventListener\("change"[\s\S]*?state !== "active"/);
  assert.match(file, /nextExpiry = Math.min\(listExpiry \?\? Infinity, panelExpiry \?\? Infinity\)/);
});

test("Community Offer errors allow a targeted retry and keep products visible", () => {
  const file = source("app/(tabs)/marketplace.tsx");
  assert.match(file, /<FlatList\s+data=\{products\}/);
  assert.match(file, /communityUnavailable = communityQuery\.isError \|\| communityQuery\.isPaused/);
  assert.match(file, /communityUnavailable \? \([\s\S]*?Community offers could not be loaded/);
  assert.match(file, /disabled=\{communityQuery\.isFetching\}[\s\S]*?onPress=\{\(\) => void communityQuery\.refetch\(\)\}/);
  assert.match(file, /communityQuery\.isPending[\s\S]*?Loading community offers/);
  assert.match(file, /communityOffers\.length === 0[\s\S]*?No current community offers to show/);
});

test("open offer details recheck the selected zone and can retry a paused or failed read in place", () => {
  const file = source("app/(tabs)/marketplace.tsx");
  const panel = file.slice(file.indexOf("function CommunityOfferDetails("), file.indexOf("function ProductCard("));
  assert.match(file, /offerSelection\?\.zone === zone && offerSelection\.viewerId === viewerId\s*\? offerSelection\.id\s*: null/);
  assert.match(file, /setOfferSelection\(\{ id: offer\.id, zone, viewerId \}\)/);
  assert.match(file, /offerDetailQuery = trpc\.p2p\.publicCommunityOffers\.useQuery\(\s*\{ zone, listingId: openOfferId \?\? undefined, limit: 1, offset: 0 \},\s*\{ enabled: Boolean\(zone\) && openOfferId !== null, refetchOnMount: "always", staleTime: 0 \}/);
  assert.match(file, /offerDetailQuery\.data\.offers\.filter\(\(offer\) => offer\.id === openOfferId\)/);
  assert.match(file, /state !== "active"\) return;\s*setOfferClock\(Date\.now\(\)\);\s*if \(openOfferId !== null\) \{\s*void refetchOfferDetail\(\{ cancelRefetch: false \}\)/);
  assert.match(file, /checkingOfferDetail = !offerDetailQuery\.isPaused && \(\s*offerDetailQuery\.isFetching \|\| \(!offerDetailQuery\.isError && !offerDetailQuery\.isFetchedAfterMount\)/);
  assert.match(file, /checking=\{checkingOfferDetail\}/);
  assert.match(file, /onRetry=\{offerDetailUnavailable \? \(\) => void refetchOfferDetail\(\{ cancelRefetch: false \}\) : undefined\}/);
  assert.match(panel, /checking \? \([\s\S]*?Checking offer availability[\s\S]*?\) : offer \?/);
  assert.match(panel, /onPress=\{onRetry\}[\s\S]*?Retry offer details/);
});

test("the public card and safety panel retain the selected offer reference during rechecks", () => {
  const file = source("app/(tabs)/marketplace.tsx");
  const panel = file.slice(file.indexOf("function CommunityOfferDetails("), file.indexOf("function ProductCard("));
  assert.match(file, /communityOffers\.map\(\(offer\)[\s\S]*?Offer #\{offer\.id\}[\s\S]*?setOfferSelection\(\{ id: offer\.id, zone, viewerId \}\)/);
  assert.match(file, /<CommunityOfferDetails\s+listingId=\{openOfferId\}\s+offer=\{selectedOffer\}/);
  assert.match(panel, /Offer #\{listingId\}<\/Text>\s*\{checking \? \(/);
  assert.match(panel, /accessibilityLabel=\{`Retry offer #\$\{listingId\}`\}/);
  assert.match(panel, /\) : offer \? \([\s\S]*?Food declarations[\s\S]*?<CommunityFoodAcknowledgement[\s\S]*?listingId=\{offer\.id\}/);
});

test("food acknowledgement recovery waits for a confirmed receipt result before allowing another save", () => {
  const panel = source("components/community-food-acknowledgement.tsx");
  assert.match(panel, /const checking = !receiptQuery\.isPaused && \(\s*reconciling \|\| receiptQuery\.isFetching \|\| \(!receiptQuery\.isError && !receiptQuery\.isFetchedAfterMount\)/);
  assert.match(panel, /const hasReceiptResult = receiptQuery\.isSuccess && receiptQuery\.isFetchedAfterMount && receiptQuery\.data !== undefined/);
  assert.match(panel, /const canSave = checked && !busy && !checking && !unavailable && !uncertain && !needsRecheck && receiptQuery\.data === null/);
  assert.match(panel, /await receiptQuery\.refetch\(\{ cancelRefetch: false \}\);[\s\S]*?if \(!isCurrent\(\)\) return;\s*if \(result\.isSuccess && result\.data !== undefined\)/);
  assert.match(panel, /\) : checking \? \([\s\S]*?Checking your saved acknowledgement…[\s\S]*?\) : unavailable \|\| uncertain \? \([\s\S]*?Waiting for a connection[\s\S]*?Check saved acknowledgement/);
  assert.match(panel, /setUncertain\(true\);\s*await checkSavedAcknowledgement\(\);/);
});

test("Marketplace hides saved photos while the selected offer is being checked", () => {
  const file = source("app/(tabs)/marketplace.tsx");
  assert.match(file, /communityOffers\.map[\s\S]*?View offer details/);
  assert.match(file, /checking \? \([\s\S]*?Checking offer availability[\s\S]*?\) : offer \? \([\s\S]*?photos\.map/);
  assert.match(file, /publicCommunityOfferPhotoUris\(offer\?\.imageUrls, getApiBaseUrl\(\)\)/);
  assert.match(file, /source=\{\{ uri \}\}[\s\S]*?cachePolicy="none"[\s\S]*?onError=/);
  assert.match(file, /Retry photo \{number\}/);
});

test("closing offer details refreshes the Marketplace page before showing cached cards", () => {
  const file = source("app/(tabs)/marketplace.tsx");
  assert.match(file, /function closeOfferDetails\(\) \{\s*setOfferClock\(Date\.now\(\)\);\s*void refetchCommunityOffers\(\{ cancelRefetch: false \}\);\s*setOfferSelection\(null\);\s*\}/);
  assert.match(file, /<CommunityOfferDetails[\s\S]*?onClose=\{closeOfferDetails\}/);
  assert.match(file, /<Modal[^>]*onRequestClose=\{onClose\}/);
  assert.match(file, /onPress=\{onClose\}[\s\S]*?>Close<\/Text>/);
  assert.match(file, /!communityRefreshing && communityOffers\.map/);
});

test("returning to Marketplace rechecks the zone before showing cached Community Offers", () => {
  const file = source("app/(tabs)/marketplace.tsx");
  assert.match(file, /useFocusEffect\(useCallback\(\(\) => \{\s*if \(!zone \|\| viewerId == null\) return;\s*setOfferClock\(Date\.now\(\)\);\s*void refetchCommunityOffers\(\{ cancelRefetch: false \}\);[\s\S]*?return \(\) => setOfferSelection\(null\);\s*\}, \[zone, viewerId, refetchCommunityOffers, refetchProducts\]\)\)/);
  assert.match(file, /AppState\.addEventListener\("change"[\s\S]*?setOfferClock\(Date\.now\(\)\);[\s\S]*?else \{\s*void refetchCommunityOffers\(\{ cancelRefetch: false \}\);[\s\S]*?return \(\) => subscription\.remove\(\)/);
  assert.match(file, /communityRefreshing = communityQuery\.isFetching/);
  assert.match(file, /communityQuery\.isPending \|\| communityRefreshing \? \([\s\S]*?Loading community offers/);
  assert.match(file, /!communityRefreshing && communityOffers\.map/);
});

test("store detail uses the governed zone-scoped store and product APIs", () => {
  const file = source("app/store/[id].tsx");
  assert.match(file, /trpc\.store\.getById\.useQuery/);
  assert.match(file, /trpc\.product\.listActive\.useQuery/);
  assert.match(file, /storeId:/);
  assert.match(file, /Operating zone required/);
  assert.match(file, /Possible delivery modes/);
  assert.doesNotMatch(file, /MOCK_PRODUCTS|MOCK_MERCHANTS/);
  assert.doesNotMatch(file, /merchant\.rating|merchant\.isOpen|trustBadgeLabel/);
  assert.doesNotMatch(file, /Manila-Central/);
});

test("the public product catalogue pages within its zone and category", () => {
  const screen = source("app/(tabs)/marketplace.tsx");
  assert.match(screen, /productPage\?\.zone === zone && productPage\.viewerId === viewerId \? productPage\.offset : 0/);
  assert.match(screen, /product\.listActive\.useQuery\(\s*\{ zone, category: selectedCategory \|\| undefined, limit: PRODUCT_PAGE_SIZE, offset: productOffset \}/);
  assert.match(screen, /hasNextProductPage = !!catalogue && !productsQuery\.isFetching\s*&& productOffset \+ PRODUCT_PAGE_SIZE < catalogue\.total/);
  assert.match(screen, /function selectProductCategory[\s\S]*?setSelectedCategory\(category\);\s*setProductPage\(null\)/);
  assert.match(screen, /productOffset > 0 && \([\s\S]*?setProductPage\(\{ zone, viewerId, offset: productOffset - PRODUCT_PAGE_SIZE \}\)[\s\S]*?Previous products/);
  assert.match(screen, /hasNextProductPage && \([\s\S]*?setProductPage\(\{ zone, viewerId, offset: productOffset \+ PRODUCT_PAGE_SIZE \}\)[\s\S]*?Next products/);
  assert.match(screen, /"No eligible products match the current selection\."/);
  assert.match(screen, /router\.push\(`\/product\/\$\{item\.id\}`/);
});

test("product details retry temporary faults and wait for availability before allowing Add to cart", () => {
  const screen = source("app/product/[id].tsx");
  assert.match(screen, /productReadUnavailable = productQuery\.isError \|\| productQuery\.isPaused/);
  assert.match(screen, /if \(productReadUnavailable\)[\s\S]*?retryLabel="Retry product"[\s\S]*?onRetry=\{refreshProduct\}[\s\S]*?Product is not available in this zone/);
  assert.match(screen, /useRefreshOnForeground\(canReadProduct, refreshProduct\)/);
  assert.match(screen, /checkingProduct = canReadProduct && \(!productQuery\.isFetchedAfterMount \|\| productQuery\.isFetching\)/);
  assert.match(screen, /canAddToCart = !checkingProduct && !quantityExceedsStock/);
  assert.match(screen, /async function handleAddToCart\(\) \{\s*if \(!canAddToCart\) return;/);
  assert.match(screen, /disabled=\{!canAddToCart\}[\s\S]*?checkingProduct \? "Checking availability…" : "Add to cart"/);
});

test("product details distinguish a store read failure from a completed missing store read", () => {
  const screen = source("app/product/[id].tsx");
  assert.match(screen, /storeReadUnavailable = storeQuery\.isError \|\| storeQuery\.isPaused/);
  assert.match(screen, /storeQuery\.isSuccess && !storeReadUnavailable \? storeQuery\.data : undefined/);
  assert.match(screen, /storeReadUnavailable \? \([\s\S]*?retryLabel="Retry store information"[\s\S]*?onRetry=\{refreshStore\}[\s\S]*?\) : store && !checkingStore \? \([\s\S]*?View store/);
  assert.match(screen, /checkingStore\s*\? "Checking store information…"\s*:\s*"Store information is unavailable in this zone\."/);
  assert.match(screen, /canAddToCart = !checkingProduct && !quantityExceedsStock/);
});

test("product details recheck the selected product's store on focus and foreground", () => {
  const screen = source("app/product/[id].tsx");
  assert.match(screen, /canReadStore = Boolean\(product\?\.storeId\) && Boolean\(zone\)/);
  assert.match(screen, /store\.getById\.useQuery\(\s*\{ id: product\?\.storeId \|\| 0, zone \},\s*\{ enabled: canReadStore, refetchOnMount: "always", staleTime: 0, retry: false \}/);
  assert.match(screen, /void refetchStore\(\{ cancelRefetch: false \}\)/);
  assert.match(screen, /useFocusEffect\(useCallback\(\(\) => \{\s*if \(canReadStore\) refreshStore\(\);\s*\}, \[canReadStore, refreshStore\]\)\)/);
  assert.match(screen, /useRefreshOnForeground\(canReadStore, refreshStore\)/);
  assert.match(screen, /checkingStore = canReadStore && \(!storeQuery\.isFetchedAfterMount \|\| storeQuery\.isFetching\)/);
});

test("product details let the buyer correct a quantity above the refreshed stock", () => {
  const screen = source("app/product/[id].tsx");
  assert.match(screen, /quantityExceedsStock = stock !== null && quantity > stock/);
  assert.match(screen, /canIncreaseQuantity = !checkingProduct && \(stock === null \|\| quantity < stock\)/);
  assert.match(screen, /accessibilityLabel="Increase quantity"[\s\S]*?disabled=\{!canIncreaseQuantity\}/);
  assert.match(screen, /!checkingProduct && quantityExceedsStock && stock !== null && stock > 0 && \([\s\S]*?onPress=\{\(\) => setQuantity\(stock\)\}[\s\S]*?Use available quantity/);
  assert.match(screen, /await addMarketplaceCartItem\(\{[\s\S]*?quantity,\s*stock,/);
});

test("the public storefront pages within the selected store and zone", () => {
  const screen = source("app/store/[id].tsx");
  assert.match(screen, /productPage\?\.storeId === storeId && productPage\.zone === zone && productPage\.viewerId === viewerId\s*\? productPage\.offset : 0/);
  assert.match(screen, /product\.listActive\.useQuery\(\s*\{ storeId: validStoreId \? storeId : undefined, zone, limit: PRODUCT_PAGE_SIZE, offset: productOffset \}/);
  assert.match(screen, /hasNextProductPage = !!catalogue && !productsQuery\.isFetching\s*&& productOffset \+ PRODUCT_PAGE_SIZE < catalogue\.total/);
  assert.match(screen, /productOffset > 0 && \([\s\S]*?setProductPage\(\{ storeId, zone, viewerId, offset: productOffset - PRODUCT_PAGE_SIZE \}\)[\s\S]*?Previous products/);
  assert.match(screen, /hasNextProductPage && \([\s\S]*?setProductPage\(\{ storeId, zone, viewerId, offset: productOffset \+ PRODUCT_PAGE_SIZE \}\)[\s\S]*?Next products/);
  assert.match(screen, /"No approved, active products are currently available from this store in your zone\."/);
  assert.match(screen, /Eligible modes for products on this page/);
  assert.match(screen, /router\.push\(`\/product\/\$\{item\.id\}`/);
});

test("public storefront rechecks its existing zoned queries without changing the product page", () => {
  const screen = source("app/store/[id].tsx");
  const refresh = screen.slice(screen.indexOf("const refreshStorePage ="), screen.indexOf("const store = storeQuery.data"));
  assert.match(screen, /product\.listActive\.useQuery\(\s*\{ storeId: validStoreId \? storeId : undefined, zone, limit: PRODUCT_PAGE_SIZE, offset: productOffset \}/);
  assert.match(refresh, /void refetchStore\(\{ cancelRefetch: false \}\);\s*void refetchProducts\(\{ cancelRefetch: false \}\);/);
  assert.match(refresh, /useFocusEffect\(useCallback\(\(\) => \{\s*if \(!validStoreId \|\| !zone\) return;\s*refreshStorePage\(\);/);
  assert.match(refresh, /AppState\.addEventListener\("change", \(state\) => \{\s*if \(state === "active"\) refreshStorePage\(\);\s*\}\);\s*return \(\) => subscription\.remove\(\)/);
  assert.doesNotMatch(refresh, /setProductPage\(/);
  assert.match(screen, /onRefresh=\{refreshStorePage\}/);
});

test("public storefront waits for revalidation before showing missing or available results", () => {
  const screen = source("app/store/[id].tsx");
  assert.match(screen, /if \(storeQuery\.isPending \|\| \(storeQuery\.isFetching && !store\)\)[\s\S]*?Loading Marketplace store[\s\S]*?if \(!store\)/);
  assert.match(screen, /!storeQuery\.isFetching && \([\s\S]*?ACTIVE MARKETPLACE STORE/);
  assert.match(screen, /catalogue && !productsQuery\.isFetching \? .Available products/);
  assert.match(screen, /\) : productsQuery\.isPending \|\| productsQuery\.isFetching \? \([\s\S]*?Loading store products[\s\S]*?\) : \([\s\S]*?No approved, active products/);
});

test("catalogue failures offer targeted retries and only show counts from successful reads", () => {
  const screens = [source("app/(tabs)/marketplace.tsx"), source("app/store/[id].tsx")];
  for (const screen of screens) {
    assert.match(screen, /productsUnavailable = productsQuery\.isError \|\| productsQuery\.isPaused/);
    assert.match(screen, /productsQuery\.isSuccess && !productsUnavailable \? productsQuery\.data : undefined/);
    assert.match(screen, /productsUnavailable \? \([\s\S]*?retryLabel="Retry products"[\s\S]*?productsQuery\.refetch\(\{ cancelRefetch: false \}\)[\s\S]*?productsQuery\.isPending[\s\S]*?No (eligible|approved)/);
  }
  assert.match(screens[0], /ListHeaderComponent=\{\([\s\S]*?communityUnavailable/);
  assert.match(screens[1], /if \(storeQuery\.isError \|\| storeQuery\.isPaused\)[\s\S]*?retryLabel="Retry store"[\s\S]*?storeQuery\.refetch\(\{ cancelRefetch: false \}\)[\s\S]*?if \(!store\)/);
});

test("Marketplace rechecks the current product page on focus and foreground", () => {
  const file = source("app/(tabs)/marketplace.tsx");
  assert.match(file, /product\.listActive\.useQuery\(\s*\{ zone, category: selectedCategory \|\| undefined, limit: PRODUCT_PAGE_SIZE, offset: productOffset \}/);
  const [focus, foreground] = file.split("useFocusEffect(useCallback(() => {").slice(1);
  assert.match(focus, /if \(!zone \|\| viewerId == null\) return;[\s\S]*?void refetchProducts\(\{ cancelRefetch: false \}\);/);
  const appStateHandler = foreground.split("function closeOfferDetails")[0];
  assert.match(appStateHandler, /if \(state !== "active"\) return;[\s\S]*?void refetchProducts\(\{ cancelRefetch: false \}\);\s*\}\);/);
  assert.doesNotMatch(focus, /setProductPage\(/);
  assert.doesNotMatch(appStateHandler, /setProductPage\(/);
});

test("Marketplace waits for the current read before showing empty results or product counts", () => {
  const file = source("app/(tabs)/marketplace.tsx");
  assert.match(file, /catalogue && !productsQuery\.isFetching && \(/);
  assert.match(file, /\) : productsQuery\.isPending \|\| productsQuery\.isFetching \? \([\s\S]*?Loading products[\s\S]*?\) : \([\s\S]*?No eligible products/);
});

test("both public catalogues offer a first-page return after the current page disappears", () => {
  for (const screen of [source("app/(tabs)/marketplace.tsx"), source("app/store/[id].tsx")]) {
    assert.match(screen, /productPageOutOfRange = !!catalogue && productOffset > 0 && productOffset >= catalogue\.total/);
    assert.match(screen, /!productPageOutOfRange && \(productOffset > 0 \|\| hasNextProductPage\)/);
    const emptyResult = screen.slice(screen.indexOf("ListEmptyComponent={productsUnavailable"));
    assert.match(emptyResult, /productsQuery\.isPending \|\| productsQuery\.isFetching \? \([\s\S]*?\) : \([\s\S]*?This product page is no longer available/);
    assert.match(emptyResult, /productPageOutOfRange && \(\s*<TouchableOpacity[\s\S]*?onPress=\{\(\) => setProductPage\(null\)\}>[\s\S]*?Back to first product page/);
  }
});

test("product detail reads governed APIs and links to the live store route", () => {
  const file = source("app/product/[id].tsx");
  assert.match(file, /trpc\.product\.getById\.useQuery/);
  assert.match(file, /trpc\.store\.getById\.useQuery/);
  assert.match(file, /addMarketplaceCartItem/);
  assert.match(file, /router\.push\(`\/store\/\$\{product\.storeId\}`/);
  assert.match(file, /View store/);
  assert.doesNotMatch(file, /MOCK_PRODUCTS|MOCK_MERCHANTS|estimatedCost|estimatedTime/);
});

test("Active tab derives delivery work from governed C1 and B2B queries", () => {
  const file = source("app/(tabs)/active.tsx");
  assert.match(file, /trpc\.operations\.myMarketplacePilotOrders\.useQuery/);
  assert.match(file, /trpc\.operations\.myPilotMissions\.useQuery/);
  assert.match(file, /mission\.status !== "available"/);
  assert.match(file, /router\.push\(`\/order\/\$\{item\.id\}`/);
  assert.match(file, /router\.push\(`\/mission\/\$\{mission\.id\}`/);
  assert.match(file, /pathname: "\/pilot\/live-tracking"/);
  assert.doesNotMatch(file, /hasActiveMission|DRN-007|Alt: 45m|Speed: 32 km\/h|Bat: 74%/);
  assert.doesNotMatch(file, /Alert\.alert\(/);
});

test("cart uses the canonical checkout service through the recovery-capable route", () => {
  const file = source("app/cart.tsx");
  assert.match(file, /trpc\.operations\.placeOrderWithRecovery\.useMutation/);
  assert.match(file, /deliveryAddress/);
  assert.doesNotMatch(file, /DEMO_CART|Simulated cart|deliveryCost|estimatedTime/);
});

test("cart checks the trimmed delivery address with the order service's limits before checkout", () => {
  const short = "Enter the delivery address before placing the order.";
  const long = "Shorten the delivery address to 1,000 characters or fewer.";
  assert.equal(getMarketplaceDeliveryAddressError("  "), short);
  assert.equal(getMarketplaceDeliveryAddressError("  AB\n"), short);
  assert.equal(getMarketplaceDeliveryAddressError("  ABC\n"), null);
  assert.equal(getMarketplaceDeliveryAddressError(`  ${"A".repeat(1000)}\n`), null);
  assert.equal(getMarketplaceDeliveryAddressError("A".repeat(1001)), long);

  const cart = source("app/cart.tsx");
  const checkout = cart.slice(cart.indexOf("async function handleCheckout()"), cart.indexOf("\n  return ("));
  const orderService = source("server/order-management-service.ts");
  assert.match(cart, /getMarketplaceDeliveryAddressError\(deliveryAddress\)/);
  assert.match(cart, /checkoutDisabled = .*deliveryAddressError !== null/);
  assert.match(cart, /deliveryAddress\.length > 0 && deliveryAddressError[\s\S]*?accessibilityLiveRegion="polite"[\s\S]*?\{deliveryAddressError\}/);
  assert.match(checkout, /if \(deliveryAddressError\) \{[\s\S]*?return;\s*\}[\s\S]*?getMarketplaceCheckoutAttempt/);
  assert.match(orderService, /const deliveryAddressError = getMarketplaceDeliveryAddressError\(deliveryAddress\);[\s\S]*?code: "BAD_REQUEST", message: deliveryAddressError[\s\S]*?await getDb\(\)/);
});

test("product detail shows delivery eligibility only after the current read", () => {
  const screen = source("app/product/[id].tsx");
  const modes = screen.slice(screen.indexOf(">Eligible delivery modes</Text>"), screen.indexOf("</ScrollView>"));
  assert.match(screen, /product\?\.deliveryBadges \|\| \[\]\)\.filter\(\(badge\) => badge\.isEligible\)/);
  assert.match(modes, /\{checkingProduct \? \([\s\S]*?accessibilityLiveRegion="polite"[\s\S]*?Checking delivery eligibility…[\s\S]*?\) : eligibleModes\.length === 0 \? \([\s\S]*?No eligible delivery modes are listed\.[\s\S]*?\) : \([\s\S]*?Informational eligibility only\.[\s\S]*?eligibleModes\.map/);
  assert.match(screen, /if \(productReadUnavailable\) \{[\s\S]*?retryLabel="Retry product"/);
});

test("cart refreshes prices after a checkout conflict and waits for another tap", () => {
  const file = source("app/cart.tsx");
  const checkout = file.slice(file.indexOf("async function handleCheckout()"), file.indexOf("\n  return ("));
  assert.match(checkout, /acceptedPrice: \{ minor: Math\.round\(item\.unitPriceDisplay \* 100\), currency: item\.currency \}/);
  assert.match(checkout, /error\.data\?\.code !== "CONFLICT"/);
  assert.match(file, /async function refreshCurrentCart\(\)[\s\S]*?utils\.product\.getById\.fetch[\s\S]*?refreshMarketplaceCartPrices\(cart\.items, refreshedItems\)/);
  assert.match(checkout, /const refreshedItems = await refreshCurrentCart\(\)/);
  assert.match(checkout, /tap Place order again/);
  assert.equal((checkout.match(/placeOrder\.mutateAsync\(/g) ?? []).length, 1);
});

test("cart lets the customer correct known stock without reordering or silently changing quantity", () => {
  const file = source("app/cart.tsx");
  const storage = source("lib/marketplace-cart.ts");
  const refresh = file.slice(file.indexOf("async function refreshCurrentCart"), file.indexOf("async function changeQuantity"));
  assert.match(refresh, /const zone = normalizeMarketplaceZone\(item\.zone\);[\s\S]*?getById\.fetch\(\s*\{ id: item\.productId, zone \}/);
  assert.match(refresh, /return \{ \.\.\.item, unavailable: false, zone, currency: product\.currency, unitPriceDisplay: Number\(product\.price\), stock: product\.stock \}/);
  assert.doesNotMatch(refresh, /placeOrder|quantity:/);
  assert.match(file, /onPress=\{\(\) => void handleRefreshCart\(\)\}[\s\S]*?Refresh prices and stock/);
  assert.match(file, /needsStockCorrection = cart\.items\.some\(\(item\) => item\.stock !== null && item\.quantity > item\.stock\)/);
  assert.match(file, /if \(!first \|\| hasUnavailableItems \|\| needsStockCorrection \|\| cartActionInFlight\.current/);
  assert.match(file, /checkoutDisabled = .*needsStockCorrection[\s\S]*?disabled=\{checkoutDisabled\}/);
  assert.match(file, /quantityExceedsStock && \([\s\S]*?changeQuantity\(item\.productId, stock\)[\s\S]*?Use available quantity/);
  assert.match(storage, /quantity > current\.stock && quantity > current\.quantity/);
});

test("cart keeps confirmed unavailable lines removable while refreshing the other lines", () => {
  const file = source("app/cart.tsx");
  const refresh = file.slice(file.indexOf("async function refreshCurrentCart"), file.indexOf("async function handleRefreshCart"));
  assert.match(refresh, /Promise\.all\(cart\.items\.map[\s\S]*?if \(!product \|\| product\.storeId !== item\.storeId\) \{\s*return \{ \.\.\.item, unavailable: true \};\s*\}[\s\S]*?return \{ \.\.\.item, unavailable: false,/);
  assert.match(refresh, /if \(!isCurrentCheckoutSession\(\)\) return;\s*await refreshMarketplaceCartPrices\(cart\.items, refreshedItems\)/);
  assert.match(file, /const hasUnavailableItems = cart\.items\.some\(\(item\) => item\.unavailable === true\)/);
  assert.match(file, /unavailable \? \([\s\S]*?This item is currently unavailable[\s\S]*?Remove \$\{item\.name\}[\s\S]*?changeQuantity\(item\.productId, 0\)/);
  assert.match(file, /checkoutDisabled = .*hasUnavailableItems[\s\S]*?disabled=\{checkoutDisabled\}/);
  assert.match(file, /hasUnavailableItems \? "Review unavailable items"/);
  assert.match(file, /Check previous order/);
});

test("cart persists an account-scoped attempt before sending and retires it after confirmation", () => {
  const file = source("app/cart.tsx");
  const storage = source("lib/marketplace-cart.ts");
  const operations = source("server/operations-router.ts");
  assert.match(operations, /placeOrderWithRecovery: protectedProcedure[\s\S]*?checkoutAttempt: marketplaceCheckoutAttemptInput/);
  assert.match(operations, /assertOrderReadViewer\(checkoutAttempt.viewerId, ctx.user!.id\)/);

  assert.match(storage, /@dropi_marketplace_checkout_v1:\$\{viewerId\}/);
  const attemptStorage = source("lib/marketplace-submission-attempt.ts");
  assert.match(attemptStorage, /await saveMarketplaceSubmissionAttempt\(key, id\);\s*return id/);
  assert.match(attemptStorage, /return updateStoredAttempt\(key, \(\) => AsyncStorage\.setItem\(key, id\)\)/);
  assert.match(attemptStorage, /const write = [^\n]+\.then\(operation\);[\s\S]*?await write/);
  assert.match(file, /await getMarketplaceCheckoutAttempt\(viewerId\)[\s\S]*?checkoutAttempt: \{ id: attemptId, viewerId \}/);
  assert.match(file, /if \(!result.recovery \|\| result.recovery.cartMatches\) \{[\s\S]*?clearMarketplaceCart\(cart.items\)[\s\S]*?finishMarketplaceCheckoutAttempt\(viewerId, attemptId\)/);
  assert.match(file, /Checkout not confirmed/);
});

test("cart checks a saved checkout through a read and leaves the attempt and cart intact", () => {
  const file = source("app/cart.tsx");
  const check = file.slice(file.indexOf("async function handleCheckPreviousOrder()"), file.indexOf("async function handleCheckout()"));
  const operations = source("server/operations-router.ts");
  const receipt = operations.slice(operations.indexOf("myMarketplaceCheckoutReceipt:"), operations.indexOf("  transitionOrder:"));
  assert.match(receipt, /protectedProcedure[\s\S]*?\.query\(/);
  assert.match(receipt, /assertOrderReadViewer\(input.viewerId, user.id\)/);
  assert.match(receipt, /session.isPhantom/);
  assert.match(check, /await readMarketplaceCheckoutAttempt\(viewerId\)\s*;\s*if \(!isCurrentCheckoutSession\(\)\) return;[\s\S]*?myMarketplaceCheckoutReceipt\.fetch\(\s*\{ id, viewerId \}/);
  assert.match(check, /networkMode: "always"[\s\S]*?\);\s*if \(!isCurrentCheckoutSession\(\)\) return;/);
  assert.match(check, /openCheckoutOrder\(receipt.orderId\)/);
  assert.doesNotMatch(check, /mutate|clearMarketplaceCart|finishMarketplaceCheckoutAttempt|deliveryAddress/);
});

test("checkout results and order links stay in the initiating authenticated session", () => {
  const file = source("app/cart.tsx");
  const guard = file.slice(file.indexOf("function isCurrentCheckoutSession()"), file.indexOf("async function handleCheckPreviousOrder()"));
  const checkout = file.slice(file.indexOf("async function handleCheckout()"), file.indexOf("return (\n    <ScreenContainer"));
  assert.match(guard, /viewerId != null && currentViewer\.current === viewerId && isCurrentSession\(token\)/);
  assert.match(guard, /if \(isCurrentCheckoutSession\(\)\) router\.replace\(/);
  assert.match(checkout, /await getMarketplaceCheckoutAttempt\(viewerId\);\s*if \(!isCurrentCheckoutSession\(\)\) return;/);
  assert.match(checkout, /await placeOrder\.mutateAsync\([\s\S]*?\}\);\s*if \(!isCurrentCheckoutSession\(\)\) return;/);
  const refresh = file.slice(file.indexOf("async function refreshCurrentCart"), file.indexOf("async function handleRefreshCart"));
  assert.match(refresh, /if \(!isCurrentCheckoutSession\(\)\) return;\s*await refreshMarketplaceCartPrices\(cart\.items, refreshedItems\);\s*if \(!isCurrentCheckoutSession\(\)\) return;/);
});

test("canonical checkout atomically consumes finite stock before order creation", () => {
  const file = source("server/order-management-service.ts");
  assert.match(file, /db\.transaction\(async \(tx\)/);
  assert.match(file, /stock: sql`\$\{products\.stock\} - \$\{line\.quantity\}`/);
  assert.match(file, /gte\(products\.stock, line\.quantity\)/);
  assert.match(file, /no longer has enough stock/);
  assert.match(file, /await tx[\s\S]*?\.insert\(orders\)/);
});

test("P2P is a separate router and private parcel discovery is not public", () => {
  const router = source("server/p2p-router.ts");
  const appRouter = source("server/routers.ts");
  assert.match(appRouter, /p2p: p2pRouter/);
  assert.match(router, /publicCommunityOffers: publicProcedure/);
  assert.match(router, /createPrivateParcel: protectedProcedure/);
  assert.match(router, /myPrivateParcels: protectedProcedure/);
  assert.doesNotMatch(router, /publicPrivateParcel|publicParcelRequests/);
});

test("P2P persistence is not implemented as merchant store/product/order rows", () => {
  const schema = source("drizzle/p2p-schema.ts");
  assert.match(schema, /p2pCommunityListings/);
  assert.match(schema, /p2pParcelRequests/);
  assert.doesNotMatch(schema, /storeId|merchantId/);
});

test("registration no longer creates a P2P merchant subtype or default geographic fiction", () => {
  const file = source("app/register.tsx");
  assert.doesNotMatch(file, /p2p_seller|P2P Seller|Manila-Central/);
  assert.match(file, /P2P is included as a non-commercial C1 customer capability/);
  assert.match(file, /C1 Operating Zone/);
});

test("private parcel addresses are disclosed only in the owner's parcel history", () => {
  const screen = source("app/p2p.tsx");
  const router = source("server/p2p-router.ts");
  const history = router.split("myPrivateParcels:")[1].split("cancelPrivateParcel:")[0];
  const discovery = router.split("publicCommunityOffers:")[1].split("createPrivateParcel:")[0];

  assert.match(history, /protectedProcedure\s*\.input\(z.object\(\{ viewerId:[\s\S]*?\.optional\(\)\)\s*\.query/);
  assert.match(history, /eq\(p2pParcelRequests.ownerId, users.id\)/);
  assert.match(history, /\.where\(currentP2pAccount\(actor.id\)\)/);
  assert.doesNotMatch(discovery, /pickupAddress|deliveryAddress|pickupLocation|deliveryLocation|p2pParcelRequests/);
  assert.match(screen, /filter\(\(parcel\) => parcel.ownerId === user\?\.id\)/);
  assert.match(screen, /expanded && \([\s\S]*?\{canReuseParcelAddresses\(parcel, "pickupAddress"\) \? parcel.pickupAddress : "Not recorded"\}[\s\S]*?\{canReuseParcelAddresses\(parcel, "deliveryAddress"\) \? parcel.deliveryAddress : "Not recorded"\}/);
});

test("private parcel history shows saved or unavailable GPS separately for each authorized endpoint", () => {
  const screen = source("app/p2p.tsx");
  const history = screen.slice(screen.indexOf("visibleParcels.map((parcel)"));
  assert.match(history, /const pickupPoint = expanded \? getReusableParcelPoints\(parcel, "pickupAddress"\)\?\.pickupLocation : undefined/);
  assert.match(history, /const deliveryPoint = expanded \? getReusableParcelPoints\(parcel, "deliveryAddress"\)\?\.deliveryLocation : undefined/);
  const pickup = history.slice(history.indexOf(">Pickup address</Text>"), history.indexOf(">Delivery address</Text>"));
  const delivery = history.slice(history.indexOf(">Delivery address</Text>"), history.indexOf("addressReplacement?.requestId"));
  assert.match(pickup, /canAttachParcelLocation && \([\s\S]*?pickupPoint[\s\S]*?Saved coordinates:[\s\S]*?Saved GPS point unavailable/);
  assert.match(delivery, /canAttachParcelLocation && \([\s\S]*?deliveryPoint[\s\S]*?Saved coordinates:[\s\S]*?Saved GPS point unavailable/);
});

test("private parcel history supports refresh and retry with the current account query", () => {
  const screen = source("app/p2p.tsx");
  assert.match(screen, /parcelHistoryInput = user \? \{ viewerId: user.id, includeLocations: canAttachParcelLocation \} : undefined/);
  assert.match(screen, /myPrivateParcels\.useQuery\(parcelHistoryInput/);
  assert.match(screen, /parcelHistoryUnavailable = token === null \|\| parcelsQuery\.isPaused \|\| \(parcelHistoryReadOnOpen && parcelsQuery\.isError\)/);
  assert.match(screen, /parcelHistoryReady = isFocused && parcelsQuery\.isSuccess && !parcelHistoryUnavailable && !parcelHistoryChecking/);
  assert.match(screen, /ownParcels = parcelHistoryReady \? parcelsQuery\.data\.filter/);
  assert.match(screen, /My private parcels<\/Text>\s*\{token !== null && \(parcelHistoryReadOnOpen \|\| parcelHistoryUnavailable\) &&/);
  assert.match(screen, /accessibilityState=\{\{ busy: parcelsQuery\.isFetching, disabled: parcelsQuery\.isFetching \}\}\s*disabled=\{parcelsQuery\.isFetching\}/);
  assert.match(screen, /enabled: isFocused && token !== null && parcelHistoryInput !== undefined/);
  assert.match(screen, /refetchPrivateParcels\(\{ cancelRefetch: false \}\)/);
  assert.match(screen, /useRefreshOnForeground\(token !== null && parcelHistoryInput !== undefined, refreshPrivateParcels\)/);
  assert.match(screen, /onPress=\{refreshPrivateParcels\}/);
  assert.match(screen, /if \(parcelHistoryReady\) return;\s*setParcelToCancel\(null\);\s*setAddressReplacement\(null\);/);
  assert.match(screen, /parcelsQuery\.isFetching \? "Refreshing…" : parcelHistoryUnavailable \? "Retry private parcels" : "Refresh private parcels"/);
  assert.match(screen, /parcelHistoryUnavailable && \([\s\S]*?Private parcels could not be loaded/);
  assert.match(screen, /parcelHistoryReady && !viewedParcelReceipt && ownParcels\.length === 0/);
  assert.equal((screen.match(/myPrivateParcels\.invalidate\(parcelHistoryInput(?:, \{ exact: true \})?\)/g) ?? []).length, 2);
});

test("owner histories wait for a new read on every opening and ignore an earlier session", () => {
  const screen = source("app/p2p.tsx");
  const hook = screen.slice(screen.indexOf("function useHistoryReadOnOpen"), screen.indexOf("type OfferType"));
  assert.match(hook, /setReadToken\(null\);\s*if \(!isFocused \|\| viewerId === undefined \|\| !token \|\| !isCurrentSession\(token\)\) return/);
  assert.match(hook, /refetch\(\{ cancelRefetch: true \}\)\.then\(\(\) => \{\s*if \(currentOpening && isCurrentSession\(token\)\) setReadToken\(token\);\s*\}\);\s*return \(\) => \{ currentOpening = false; \};\s*\}, \[isFocused, isCurrentSession, viewerId, refetch, token\]\)/);
  assert.match(hook, /return readToken !== null && readToken === token && isCurrentSession\(token\)/);
  assert.match(screen, /offerHistoryReadOnOpen = useHistoryReadOnOpen\(\s*isFocused, offerHistoryInput\?\.viewerId, token, isCurrentSession, refetchOfferHistory,/);
  assert.match(screen, /offerHistoryUnavailable = token === null \|\| offersQuery\.isPaused \|\| \(offerHistoryReadOnOpen && offersQuery\.isError\)/);
  assert.match(screen, /offerHistoryChecking = !offerHistoryReadOnOpen \|\| offersQuery\.isPending \|\| offersQuery\.isFetching/);
  assert.match(screen, /offerHistoryChecking \? \(\s*<ActivityIndicator accessibilityLabel="Checking offer history"/);
  assert.match(screen, /parcelHistoryReadOnOpen = useHistoryReadOnOpen\(\s*isFocused, parcelHistoryInput\?\.viewerId, token, isCurrentSession, refetchPrivateParcels,/);
  assert.match(screen, /parcelHistoryChecking = !parcelHistoryReadOnOpen \|\| parcelsQuery\.isPending \|\| parcelsQuery\.isFetching/);
  assert.match(screen, /if \(!isFocused\) setExpandedParcelId\(null\)/);
  assert.match(screen, /parcelHistoryChecking && !parcelHistoryUnavailable && \(\s*<ActivityIndicator accessibilityLabel="Checking private parcels"/);
});

test("the private parcel owner can identify a saved request after reopening history", () => {
  const screen = source("app/p2p.tsx");
  const history = screen.slice(screen.indexOf("visibleParcels.map("));
  assert.match(screen, /ownParcels = parcelHistoryReady \? parcelsQuery\.data\.filter\(\(parcel\) => parcel\.ownerId === user\?\.id\)/);
  assert.match(history, /const createdAt = parcel\.createdAt \? new Date\(parcel\.createdAt\) : null/);
  assert.match(history, /Number\.isFinite\(createdAt\.getTime\(\)\)[\s\S]*?createdAt\.toLocaleString\(/);
  assert.match(history, /PARCEL_STATUS_LABELS\[parcel\.status\] \?\? "Status unavailable"/);
  assert.match(history, /submittedAt \? [^\n]+ : "Submission time unavailable"/);
  assert.match(history, /expanded && \([\s\S]*?canUseSavedAddresses && !!parcel\.packageDescription\?\.trim\(\) && \([\s\S]*?>\{parcel\.packageDescription\}<\/Text>/);
});

test("reusing private parcel addresses only fills the current owner's draft", () => {
  const screen = source("app/p2p.tsx");
  const reuse = screen.split("function reuseParcelAddresses(")[1].split("async function submitParcel(")[0];
  assert.match(screen, /parcelAddresses && parcelAddresses.ownerId === user\?\.id/);
  assert.match(reuse, /if \(parcel.ownerId !== user\?\.id \|\| !parcelHistoryReady\) return/);
  assert.match(reuse, /planParcelAddressReuse\(parcelDraft, parcel, field, points\)/);
  assert.match(reuse, /if \(current && current.ownerId !== parcel.ownerId\) return current/);
  assert.match(reuse, /\.\.\.changes, ownerId: parcel.ownerId/);
  assert.match(reuse, /\(replacesEnteredAddress \|\| pointChange \|\| \(withLocation && !field\)\) && !confirmed/);
  assert.match(screen, /onPress=\{\(\) => setAddressReplacement\(null\)\}[\s\S]*?>Keep entered details</);
  assert.match(screen, /reuseParcelAddresses\(parcel, addressReplacement.field, true, addressReplacement.withLocation\)[\s\S]*?Apply both addresses and points/);
  assert.match(screen, /canAttachParcelLocation \? selectRecordedParcelPoints\(parcel, field\)/);
  assert.match(screen, /getReusableParcelPoints\(parcel, field\) && \([\s\S]*?reuseParcelAddresses\(parcel, field, false, true\)/);
  assert.match(reuse, /if \(withLocation && !points\) return/);
  assert.match(reuse, /addressReplacement.withLocation !== withLocation/);
  assert.match(reuse, /parcelLocationRequest\.current\) return/);
  assert.match(reuse, /addressReplacement\.pointChange !== pointChange/);
  assert.match(screen, /Use both addresses and saved points/);
  assert.match(screen, /The saved GPS point will replace the one in your draft/);
  assert.match(screen, /This will remove the draft GPS points for the addresses you replace/);
  assert.doesNotMatch(reuse, /mutate|submitParcel|AsyncStorage/);
  assert.match(screen, /onPress=\{\(\) => reuseParcelAddresses\(parcel, field\)\}/);
  assert.match(screen, /pickupAddress: pickupAddress.trim\(\), deliveryAddress: deliveryAddress.trim\(\)/);
});

test("private parcel history filters only confirmed owner rows by request reference", () => {
  const screen = source("app/p2p.tsx");
  const history = screen.slice(screen.indexOf(">My private parcels</Text>"), screen.indexOf("visibleParcels.map("));
  assert.match(screen, /const showParcelSearch = token !== null && isCurrentSession\(token\) && \(\s*!!parcelHistorySearch \|\| !!parcelsQuery\.data\?\.some\(\(\{ ownerId \}\) => ownerId === user\?\.id\)/);
  assert.match(history, /\{viewedParcelReceipt \? \(\s*<View>[\s\S]*?<TouchableOpacity\s+accessibilityRole="button"\s+accessibilityState=\{\{ disabled: cancellingParcelId !== null \}\}\s+disabled=\{cancellingParcelId !== null\}\s+onPress=\{\(\) => changeParcelHistorySearch\(""\)\}[\s\S]*?>Show all private parcels</);
  assert.match(history, /\) : showParcelSearch && \([\s\S]*?Search private parcels by reference[\s\S]*?\{parcelHistoryChecking/);
  assert.match(history, /\{!!parcelHistorySearch && \([\s\S]*?Clear parcel reference search/);
  assert.match(screen, /const ownParcels = parcelHistoryReady \? parcelsQuery\.data\.filter\(\(parcel\) => parcel\.ownerId === user\?\.id\) : \[\]/);
  assert.match(screen, /parcelHistorySearch\.trim\(\)\.toUpperCase\(\)[\s\S]*?ownParcels\.filter\(\(parcel\) => parcel\.requestUid\?\.toUpperCase\(\)\.includes\(parcelReference\)\)/);
  assert.match(screen, /function changeParcelHistorySearch[\s\S]*?if \(parcelCancellationInFlight\.current\) return;\s*setParcelToCancel\(null\);\s*setAddressReplacement\(null\);\s*setExpandedParcelId\(null\);\s*setSelectedParcelReceipt\(null\);\s*setParcelHistorySearch\(value\);/);
  assert.match(history, /parcelHistoryReady && visibleParcels\.length === 0 && \(viewedParcelReceipt \|\| ownParcels\.length > 0\)[\s\S]*?No private parcels match this reference/);
  assert.equal((screen.match(/changeParcelHistorySearch\(""\);\s*(?:setLastParcelSubmission|parcelSubmissionAttempts\.delete)/g) ?? []).length, 2);
});

test("P2P parcel shortcuts only scroll to the existing form and history", () => {
  const screen = source("app/p2p.tsx");
  const shortcuts = screen.slice(screen.indexOf(">P2P — Channel 1</Text>"), screen.indexOf(">Community offer</Text>"));
  assert.match(shortcuts, /accessibilityRole="button"\s*onPress=\{\(\) => screenScroll\.current\?\.scrollTo\(\{ y: parcelFormTop\.current, animated: true \}\)\}[\s\S]*?>Go to parcel form</);
  assert.match(shortcuts, /accessibilityRole="button"\s*onPress=\{\(\) => screenScroll\.current\?\.scrollTo\(\{ y: parcelHistoryTop\.current, animated: true \}\)\}[\s\S]*?>Go to parcel history</);
  assert.match(screen, /parcelFormTop\.current = event\.nativeEvent\.layout\.y[\s\S]*?>Private parcel</);
  assert.match(screen, /parcelHistoryTop\.current = event\.nativeEvent\.layout\.y[\s\S]*?>My private parcels</);
  assert.doesNotMatch(shortcuts, /mutate|submitParcel|changeParcelHistorySearch|setParcelAddresses/);
});

test("private parcel fields keep their visible and accessible names after entry", () => {
  const screen = source("app/p2p.tsx");
  const form = screen.slice(screen.indexOf(">Private parcel</Text>"), screen.indexOf(">My private parcels</Text>"));
  const fields = [
    ["Pickup address", "pickupAddress"],
    ["Delivery address", "deliveryAddress"],
    ["Package description", "packageDescription"],
    ["Weight in grams", "weightGrams"],
  ];
  for (const [label, value] of fields) {
    const pair = new RegExp(
      '>' + label + '</Text>\\s*<TextInput accessibilityLabel="' + label + '"[^>]*?value=\\{' + value + '\\}',
    );
    assert.match(form, pair);
  }
});

test("private parcel submission protects the draft during one outstanding request and refreshes owner history", () => {
  const screen = source("app/p2p.tsx");
  const submit = screen.split("async function submitParcel(")[1].split("async function cancelPrivateParcel(")[0];
  assert.match(screen, /createPrivateParcelWithReference\.useMutation\(\{\s*networkMode: "always",\s*retry: false,/);
  assert.match(submit, /!parcelHistoryInput \|\| parcelSubmissionInFlight\.current/);
  assert.match(submit, /if \(missingParcelTextFields\.length > 0\) \{\s*return Alert\.alert\("Parcel details required"[\s\S]*?missingParcelTextFields\.join\(", "\)[\s\S]*?\}\s*if \(parcelWeight === undefined\)[\s\S]*?newMarketplaceSubmissionAttemptId\(\)/);
  assert.match(submit, /const draftKey = JSON\.stringify\(draft\);\s*const attemptId = parcelSubmissionAttempts\.get\(draftKey\) \?\? newMarketplaceSubmissionAttemptId\(\);/);
  assert.match(submit, /parcelSubmissionAttempts\.set\(draftKey, attemptId\);[\s\S]*?parcelSubmissionInFlight.current = true;\s*parcelAttemptRevision.current \+= 1;\s*try \{\s*const \{ requestId, requestUid, status \} = await createParcel\.mutateAsync\(\{ \.\.\.draft, attemptId \}\)/);
  assert.match(screen, /parcelSubmissionAttempts = useMemo\(\(\) => new Map<string, string>\(\), \[token\]\)/);
  assert.match(screen, /function getParcelRejectionTitle\(code:[\s\S]*?code === "BAD_REQUEST"\) return "Parcel details rejected";\s*if \(code === "FORBIDDEN" \|\| code === "UNAUTHORIZED"\) return "Parcel submission denied";\s*return null;/);
  assert.match(submit, /catch \(error\) \{\s*if \(!isCurrent\(\)\) return;[\s\S]*?const rejectionTitle = getParcelRejectionTitle\(code\);[\s\S]*?Alert\.alert\(rejectionTitle, `\$\{error\.message\}\\n\\nYour draft has been kept\.`\);/);
  assert.match(submit, /if \(canUseSavedAddresses\) setUnconfirmedParcel\(\{ attemptId, token \}\);\s*if \(code === "CONFLICT"\)[\s\S]*?Parcel reference already used[\s\S]*?parcelHistoryAction\(\)[\s\S]*?Parcel submission could not be confirmed[\s\S]*?Check My private parcels before sending different details/);
  assert.match(submit, /finally \{\s*if \(isCurrent\(\)\) void utils\.p2p\.myPrivateParcels\.invalidate\(parcelHistoryInput, \{ exact: true \}\);\s*parcelSubmissionInFlight.current = false/);
  assert.match(screen, /editable=\{!createParcel\.isPending\}\s+value=\{pickupAddress\}/);
  assert.match(screen, /const parcelWeight = parsePrivateParcelWeightGrams\(weightGrams\)/);
  assert.match(submit, /if \(parcelWeight === undefined\)[\s\S]*?Invalid weight[\s\S]*?weightGrams: parcelWeight[\s\S]*?createParcel\.mutateAsync/);
  assert.match(screen, /const parcelWeightMissing = weightGrams\.trim\(\)\.length === 0/);
  assert.match(screen, /const hasInvalidParcelWeight = !parcelWeightMissing && parcelWeight === undefined/);
  assert.match(screen, /accessibilityLabel="Weight in grams"[\s\S]*?<Text accessibilityLiveRegion="polite"[\s\S]*?\{hasInvalidParcelWeight \? "Invalid weight\. " : ""\}\{PARCEL_WEIGHT_GUIDANCE\}/);
  assert.match(screen, /const parcelSubmitBusy = createParcel\.isPending \|\| checkingParcelReceipt \|\| capturingLocation !== null/);
  assert.match(screen, /const parcelSubmitDisabled = parcelSubmitBusy \|\| missingParcelFields\.length > 0 \|\| hasInvalidParcelWeight \|\| parcelTextTooLong/);
  assert.match(screen, /const missingParcelTextFields = \[\s*!hasOperatingZone && "operating zone",\s*!hasVisibleMarketplaceText\(pickupAddress\) && "pickup address",\s*!hasVisibleMarketplaceText\(deliveryAddress\) && "delivery address",\s*!hasVisibleMarketplaceText\(packageDescription\) && "package description",\s*\]\.filter\(Boolean\)/);
  assert.match(screen, /import \{ hasVisibleMarketplaceText \} from "@\/shared\/marketplace-visible-text";/);
  assert.match(screen, /const hasOperatingZone = hasVisibleMarketplaceText\(zone\);/);
  assert.match(screen, /const missingParcelFields = parcelWeightMissing \? \[\.\.\.missingParcelTextFields, "weight"\] : missingParcelTextFields;/);
  assert.match(screen, /Zone: \{hasOperatingZone \? zone : "not configured"\}/);
  assert.match(screen, /missingParcelFields\.length > 0 && \([\s\S]*?accessibilityLiveRegion="polite"[\s\S]*?Still required: \{missingParcelFields\.join\(", "\)\}/);
  assert.match(screen, /accessibilityState=\{\{ busy: parcelSubmitBusy, disabled: parcelSubmitDisabled \}\}\s*disabled=\{parcelSubmitDisabled\}\s*onPress=\{\(\) => void submitParcel\(\)\}/);
  assert.match(screen, /accessibilityLiveRegion="polite"[^>]*>\s*\{createParcel\.isPending \? "Sending request…"\s*: capturingLocation === "pickupAddress" \? "Waiting for pickup location…"\s*: capturingLocation === "deliveryAddress" \? "Waiting for delivery location…"\s*: "Initiate private parcel"\}/);
  assert.match(screen, /pickupAddress\.trim\(\)\.length > PRIVATE_PARCEL_ADDRESS_MAX_LENGTH/);
  assert.match(screen, /deliveryAddress\.trim\(\)\.length > PRIVATE_PARCEL_ADDRESS_MAX_LENGTH/);
  assert.match(screen, /packageDescription\.trim\(\)\.length > PRIVATE_PARCEL_DESCRIPTION_MAX_LENGTH/);
  assert.match(screen, /pickupAddressTooLong && \([\s\S]*?Pickup address must be/);
  assert.match(screen, /deliveryAddressTooLong && \([\s\S]*?Delivery address must be/);
  assert.match(screen, /parcelDescriptionTooLong && \([\s\S]*?Package description must be/);
  assert.match(submit, /if \(parcelTextTooLong\) return Alert\.alert\("Parcel details are too long"[\s\S]*?createParcel\.mutateAsync/);
  const parcelRouter = source("server/p2p-router.ts");
  assert.match(parcelRouter, /pickupAddress: z\.string\(\)\.trim\(\)\.min\(1\)\.max\(PRIVATE_PARCEL_ADDRESS_MAX_LENGTH\)/);
  assert.match(parcelRouter, /deliveryAddress: z\.string\(\)\.trim\(\)\.min\(1\)\.max\(PRIVATE_PARCEL_ADDRESS_MAX_LENGTH\)/);
  assert.match(parcelRouter, /packageDescription: z\.string\(\)\.trim\(\)\.min\(1\)\.max\(PRIVATE_PARCEL_DESCRIPTION_MAX_LENGTH\)/);
});

test("a personal session can check an uncertain parcel submission without resubmitting", () => {
  const screen = source("app/p2p.tsx");
  const check = screen.split("async function checkParcelReceipt(")[1].split("async function submitParcel(")[0];
  assert.match(screen, /canCheckParcelReceipt = parcelAttemptKey !== null && isCurrentSession\(token\)\s*&& \(unconfirmedParcel\?\.token === token \|\| storedParcelCheckToken === token\)/);
  assert.match(check, /myPrivateParcelReceipt\.fetch\(\{\s*viewerId: parcelHistoryInput\.viewerId,\s*attemptId,\s*\}, \{ staleTime: 0, retry: false, networkMode: "always" \}\);\s*if \(!isCurrent\(\)\) return/);
  assert.match(check, /if \(!receipt\)[\s\S]*?No parcel submission confirmed yet/);
  assert.match(check, /setLastParcelSubmission\(\{ requestId, requestUid, token \}\)/);
  assert.doesNotMatch(check, /mutate|setParcelAddresses|setPackageDescription|setWeightGrams|parcelSubmissionAttempts/);
  assert.match(screen, /canCheckParcelReceipt && \([\s\S]*?onPress=\{\(\) => void checkParcelReceipt\(\)\}[\s\S]*?Check parcel submission/);
});

test("private parcel receipt recovery stores only an attempt reference for the personal viewer", () => {
  const screen = source("app/p2p.tsx");
  const check = screen.split("async function checkParcelReceipt(")[1].split("async function submitParcel(")[0];
  const storage = source("lib/marketplace-submission-attempt.ts");
  assert.match(screen, /parcelAttemptKey = user && canUseSavedAddresses \? `@dropi_private_parcel_submission_v1:\$\{user\.id\}` : null/);
  assert.match(screen, /active && revision === parcelAttemptRevision\.current && isCurrentSession\(token\)/);
  assert.match(screen, /readMarketplaceSubmissionAttempt\(parcelAttemptKey\)\.then\(\s*\(attemptId\) => showCheck\(attemptId !== null\),\s*\(\) => showCheck\(true\)/);
  assert.match(screen, /onMutate: async \(\{ attemptId \}\) => \{\s*if \(!parcelAttemptKey\) return;\s*const previousAttempt = await replaceMarketplaceSubmissionAttempt\(parcelAttemptKey, attemptId\)\.catch[\s\S]*?await restoreMarketplaceSubmissionAttempt\(parcelAttemptKey, attemptId, previousAttempt\)[\s\S]*?throw new Error\("Parcel submission session changed"\);[\s\S]*?return previousAttempt/);
  assert.match(screen, /onError: async \(error, \{ attemptId \}, previousAttempt\) => \{[\s\S]*?!getParcelRejectionTitle\(code\)\) return;\s*await restoreMarketplaceSubmissionAttempt\(parcelAttemptKey, attemptId, previousAttempt\)[\s\S]*?accountScreenActive\.current && isCurrentSession\(token\) && stored !== undefined[\s\S]*?setStoredParcelCheckToken\(stored \? token : null\)/);
  assert.match(check, /currentAttempt\?\.attemptId \?\? await readMarketplaceSubmissionAttempt\(parcelAttemptKey\);\s*if \(!isCurrent\(\)\) return/);
  assert.match(check, /finishMarketplaceSubmissionAttempt\(parcelAttemptKey, attemptId\)/);
  assert.match(storage, /\(\) => AsyncStorage\.setItem\(key, id\)/);
  assert.match(storage, /if \(await AsyncStorage\.getItem\(key\) === id\) await AsyncStorage\.removeItem\(key\)/);
});

test("switching P2P accounts remounts the draft and discards late parcel UI callbacks", () => {
  const screen = source("app/p2p.tsx");
  assert.match(screen, /<P2pAccountScreen key=\{customer\?\.id \?\? "signed-out"\} user=\{customer\}/);
  const accountScreen = screen.split("function P2pAccountScreen(")[1];
  assert.match(accountScreen, /const \[packageDescription, setPackageDescription\] = useState\(""\)/);
  assert.match(accountScreen, /const \[weightGrams, setWeightGrams\] = useState\(""\)/);
  assert.match(accountScreen, /useLayoutEffect\(\(\) => \{\s*accountScreenActive\.current = true;\s*return \(\) => \{ accountScreenActive\.current = false; \};/);
  assert.match(accountScreen, /if \(!accountScreenActive\.current \|\| parcelSubmissionInFlight\.current \|\| parcelLocationRequest\.current\) return;/);
  assert.match(accountScreen, /const isCurrent = \(\) => accountScreenActive\.current && isCurrentSession\(token\);/);
  assert.match(accountScreen, /await createParcel\.mutateAsync\([\s\S]*?\}\);\s*if \(!isCurrent\(\)\) return;[\s\S]*?parcelSubmissionAttempts\.delete\(draftKey\);\s*setLastParcelSubmission\(\{ requestId, requestUid, token \}\);\s*setParcelAddresses\(null\)/);
});

test("private parcel confirmation links the acknowledged request to its owner's history", () => {
  const screen = source("app/p2p.tsx");
  const submit = screen.split("async function submitParcel(")[1].split("async function cancelPrivateParcel(")[0];
  assert.match(submit, /status === "cancelled"\s*\) \{\s*Alert\.alert\(\s*"Private parcel already cancelled",\s*`Request \$\{requestUid\} is cancelled/);
  assert.match(submit, /else \{\s*Alert\.alert\(\s*"Private parcel initiated",\s*`Request \$\{requestUid\} was saved/);
  const failure = submit.split("} catch (error) {")[1].split("} finally {")[0];
  assert.match(failure, /Parcel submission could not be confirmed[\s\S]*?\[\{ text: "OK" \}, parcelHistoryAction\(\)\]/);
  assert.match(screen, /parcelHistoryTop\.current = event\.nativeEvent\.layout\.y;[\s\S]*?>My private parcels<\/Text>/);
  assert.match(screen, /lastParcelSubmission && isCurrentSession\(lastParcelSubmission\.token\)/);
  assert.match(screen, /ownParcels = parcelHistoryReady \? parcelsQuery\.data\.filter\(\(parcel\) => parcel\.ownerId === user\?\.id\)/);
  assert.match(screen, /recentParcel\?\.requestId === parcel\.id && recentParcel\.requestUid === parcel\.requestUid/);
  assert.match(screen, /justSubmitted && [\s\S]*?Last confirmed submission/);
  assert.doesNotMatch(failure, /parcelSubmissionAttempts\.delete|setLastParcelSubmission|setParcelAddresses\(null\)|setUnconfirmedParcel\(null\)/);
});

test("private parcel receipt refreshes and opens the exact saved owner request", () => {
  const screen = source("app/p2p.tsx");
  const action = screen.slice(screen.indexOf("function parcelHistoryAction("), screen.indexOf("const isFood ="));
  assert.match(action, /text: receipt \? "View this request" : "View private parcels"/);
  assert.match(action, /if \(!accountScreenActive\.current \|\| !isCurrentSession\(token\) \|\| parcelCancellationInFlight\.current\) return;\s*changeParcelHistorySearch\(receipt\?\.requestUid \?\? ""\);\s*if \(receipt\) \{\s*setSelectedParcelReceipt\(\{ \.\.\.receipt, token \}\);\s*refreshPrivateParcels\(\);\s*\}\s*screenScroll\.current\?\.scrollTo/);
  assert.match(screen, /selectedParcelReceipt && isCurrentSession\(selectedParcelReceipt\.token\)[\s\S]*?visibleParcels = viewedParcelReceipt\s*\? ownParcels\.filter\(\(parcel\) => parcel\.id === viewedParcelReceipt\.requestId && parcel\.requestUid === viewedParcelReceipt\.requestUid\)/);
  const history = screen.slice(screen.indexOf(">My private parcels</Text>"));
  assert.match(history, /\{viewedParcelReceipt \? \([\s\S]*?Viewing request \$\{viewedParcelReceipt\.requestUid\}[\s\S]*?Show all private parcels[\s\S]*?\) : showParcelSearch && \([\s\S]*?Search private parcels by reference[\s\S]*?\{parcelHistoryChecking/);
  assert.match(screen, /viewedParcelReceipt \? "This request is unavailable in your history\."/);
  for (const title of ["Private parcel submission found", "Private parcel already cancelled", "Private parcel initiated"]) {
    const alert = screen.slice(screen.indexOf(`"${title}"`)).split("parcelHistoryAction", 2);
    assert.match(alert[1] ?? "", /^\(\{ requestId, requestUid \}\)/);
  }
});

test("unreadable parcel history addresses cannot replace a draft or supply GPS points", () => {
  const recorded = {
    pickupAddress: "\u200B\u2060",
    deliveryAddress: "Strada Lămâiței",
    pickupLocation: { latitude: 14.56, longitude: 120.99 },
    deliveryLocation: { latitude: 14.42, longitude: 120.96 },
  };
  assert.equal(canReuseParcelAddresses(recorded, "pickupAddress"), false);
  assert.equal(canReuseParcelAddresses(recorded), false);
  assert.equal(canReuseParcelAddresses(recorded, "deliveryAddress"), true);
  assert.equal(canReuseParcelAddresses({ ...recorded, pickupAddress: "Étage 2" }), true);
  assert.equal(selectRecordedParcelPoints(recorded, "pickupAddress"), undefined);
  assert.equal(selectRecordedParcelPoints(recorded), undefined);
  assert.deepEqual(selectRecordedParcelPoints(recorded, "deliveryAddress"), {
    deliveryLocation: recorded.deliveryLocation,
  });

  const screen = source("app/p2p.tsx");
  const handler = screen.split("function reuseParcelAddresses(")[1].split("async function checkParcelReceipt(")[0];
  assert.match(handler, /if \(!canReuseParcelAddresses\(parcel, field\)\) return;[\s\S]*?planParcelAddressReuse\(parcelDraft, parcel, field, points\)/);
  assert.match(screen, /addressReplacement\?\.requestId === parcel.id && canReuseParcelAddresses\(parcel, addressReplacement.field\)/);
  assert.match(screen, /PARCEL_ADDRESS_REUSE_OPTIONS\.filter\(\(\{ field \}\) => canReuseParcelAddresses\(parcel, field\)\)/);
});

test("reusing one saved parcel address leaves the other field intact", () => {
  const draft = { pickupAddress: "", deliveryAddress: "Entered destination" };
  const saved = { pickupAddress: "Saved pickup", deliveryAddress: "Saved destination" };
  const pickup = planParcelAddressReuse(draft, saved, "pickupAddress");
  assert.deepEqual(pickup.changes, { pickupAddress: "Saved pickup", pickupLocation: undefined });
  assert.equal(pickup.replacesEnteredAddress, false);
  assert.deepEqual({ ...draft, ...pickup.changes }, {
    pickupAddress: "Saved pickup",
    pickupLocation: undefined,
    deliveryAddress: "Entered destination",
  });
  assert.deepEqual(planParcelAddressReuse(draft, saved, "deliveryAddress"), {
    changes: { deliveryAddress: "Saved destination", deliveryLocation: undefined },
    replacesEnteredAddress: true,
    pointChange: undefined,
  });
  assert.deepEqual(planParcelAddressReuse(draft, saved), {
    changes: { ...saved, pickupLocation: undefined, deliveryLocation: undefined },
    replacesEnteredAddress: true,
    pointChange: undefined,
  });
  assert.equal(planParcelAddressReuse({ ...draft, deliveryAddress: " Saved destination " }, saved, "deliveryAddress").replacesEnteredAddress, false);
});

test("private parcel reuse detects draft point replacement and removal even when addresses match", () => {
  const saved = { pickupAddress: "Pickup", deliveryAddress: "Delivery" };
  const draft = {
    ...saved,
    pickupLocation: { latitude: 14.56, longitude: 120.99 },
    deliveryLocation: { latitude: 14.42, longitude: 120.95 },
  };
  const recordedPoint = { latitude: 14.58, longitude: 120.99 };
  const replace = planParcelAddressReuse(draft, saved, "pickupAddress", { pickupLocation: recordedPoint });
  assert.equal(replace.replacesEnteredAddress, false);
  assert.equal(replace.pointChange, "replace");
  assert.deepEqual({ ...draft, ...replace.changes }, { ...draft, pickupLocation: recordedPoint });
  assert.equal(planParcelAddressReuse(draft, saved, "pickupAddress", { pickupLocation: { ...draft.pickupLocation } }).pointChange, undefined);
  assert.equal(planParcelAddressReuse(saved, saved, "pickupAddress", { pickupLocation: recordedPoint }).pointChange, undefined);

  const removeDelivery = planParcelAddressReuse(draft, saved, "deliveryAddress");
  assert.equal(removeDelivery.replacesEnteredAddress, false);
  assert.equal(removeDelivery.pointChange, "remove");
  assert.deepEqual({ ...draft, ...removeDelivery.changes }, { ...draft, deliveryLocation: undefined });
  const removeBoth = planParcelAddressReuse(draft, saved);
  assert.equal(removeBoth.pointChange, "remove");
  assert.deepEqual(removeBoth.changes, { ...saved, pickupLocation: undefined, deliveryLocation: undefined });
});

test("reuse both endpoints only supplies two valid recorded points and preserves each endpoint", () => {
  const recorded = {
    pickupAddress: "Pickup",
    deliveryAddress: "Delivery",
    pickupLocation: { latitude: 0, longitude: 120.987654 },
    deliveryLocation: { latitude: 14.42, longitude: 0 },
  };
  const expected = {
    pickupLocation: { latitude: 0, longitude: 120.98765 },
    deliveryLocation: { latitude: 14.42, longitude: 0 },
  };
  assert.deepEqual(selectRecordedParcelPoints(recorded), expected);
  assert.deepEqual(selectRecordedParcelPoints(recorded, "deliveryAddress"), { deliveryLocation: expected.deliveryLocation });
  assert.equal(selectRecordedParcelPoints({ ...recorded, deliveryLocation: null }), undefined);
  const invalid = { ...recorded, pickupLocation: { latitude: 91, longitude: 0 } };
  assert.equal(selectRecordedParcelPoints(invalid), undefined);
  assert.deepEqual(selectRecordedParcelPoints(invalid, "deliveryAddress"), { deliveryLocation: expected.deliveryLocation });

  const draft = { ...recorded, deliveryLocation: { latitude: 16, longitude: 10 } };
  const pair = planParcelAddressReuse(draft, recorded, undefined, selectRecordedParcelPoints(recorded));
  assert.equal(pair.replacesEnteredAddress, false);
  assert.equal(pair.pointChange, "replace");
  assert.deepEqual(pair.changes, { ...recorded, ...expected });
  assert.deepEqual(draft.deliveryLocation, { latitude: 16, longitude: 10 });
});

test("private parcel cancellation confirms the server result and refreshes owner history", () => {
  const file = source("app/p2p.tsx");
  assert.match(file, /cancelPrivateParcel\.useMutation\(\{ networkMode: "always", retry: false \}\)/);
  const handler = file.split("async function cancelPrivateParcel(")[1].split('if (user?.dropiRole !== "customer")')[0];
  assert.equal(handler.split("cancelParcel.mutateAsync(").length - 1, 1);
  assert.match(handler, /isCurrentSession\(token\)/);
  assert.match(handler, /await cancelParcel\.mutateAsync\(\{ requestId, \.\.\.parcelHistoryInput \}\);\s*if \(!isCurrent\(\)\) return;\s*utils\.p2p\.myPrivateParcels\.setData/);
  assert.match(handler, /code === "CONFLICT"[\s\S]*?Alert\.alert\("Parcel status changed"[^;\n]*\$\{requestUid\}/);
  assert.match(handler, /code === "NOT_FOUND"[\s\S]*?Alert\.alert\("Parcel request unavailable"[^;\n]*\$\{requestUid\}/);
  assert.match(handler, /code === "FORBIDDEN" \|\| code === "UNAUTHORIZED"[\s\S]*?Alert\.alert\("Parcel cancellation denied"[^;\n]*\$\{requestUid\}/);
  assert.match(handler, /await refetchPrivateParcels\(\{ cancelRefetch: true \}\)[^\n]*\n\s*if \(!isCurrent\(\)\) return;\s*if \(history\?\.isSuccess && !history\.isPaused/);
  assert.match(handler, /parcel\.id === requestId && parcel\.requestUid === requestUid\s*&& parcel\.ownerId === parcelHistoryInput\.viewerId && parcel\.status === "cancelled"[\s\S]*?Alert\.alert\("Parcel request cancelled"/);
  assert.match(handler, /Alert\.alert\("Parcel cancellation could not be confirmed"[\s\S]*?if \(isCurrent\(\) && !rereadHistory\)[\s\S]*?myPrivateParcels\.invalidate\(parcelHistoryInput, \{ exact: true \}\)/);
  assert.match(file, /parcelToCancel\?\.requestId !== requestId \|\| parcelToCancel\.viewerId !== parcelHistoryInput\.viewerId/);
  assert.match(file, /confirmingCancellation \? \([\s\S]*?Cancel private parcel \{parcel\.requestUid\}\?[\s\S]*?onPress=\{\(\) => setParcelToCancel\(null\)\}[\s\S]*?Keep request/);
  assert.match(file, /accessibilityLabel=\{"Confirm cancellation for " \+ parcel\.requestUid\}\s*accessibilityState=\{\{ disabled: cancellingParcelId !== null \}\}/);
  assert.match(file, /accessibilityLabel=\{\(cancelling \? "Cancelling request " : "Cancel request "\) \+ parcel\.requestUid\}\s*accessibilityState=\{\{ disabled: cancellingParcelId !== null, busy: cancelling \}\}/);
  assert.match(file, /disabled=\{cancellingParcelId !== null\}\s*onPress=\{\(\) => void cancelPrivateParcel\(parcel.id\)\}[\s\S]*?Confirm cancellation/);
  assert.match(file, /onPress=\{\(\) => setParcelToCancel\(\{ requestId: parcel\.id, requestUid: parcel\.requestUid, viewerId: parcel\.ownerId \}\)\}[\s\S]*?Cancel request/);
});

test("a chosen saved address changes one editable private parcel field after confirmation", () => {
  const screen = source("app/p2p.tsx");
  const picker = source("components/parcel-saved-address-picker.tsx");
  assert.match(picker, /filterSavedParcelAddresses\(addresses.data, query\)/);
  assert.match(picker, /function changeSearch\(value: string\) \{\s*setQuery\(value\);\s*setSelection\(null\);/);
  assert.match(picker, /const scope = \{ expectedUserId: userId \};[\s\S]*?savedAddresses\.useQuery\(\s*scope/);
  assert.match(picker, /if \(!selected \|\| disabled \|\| !isCurrentSession\(token\)\) return;/);
  const choices = picker.slice(picker.indexOf("{matches.map("), picker.indexOf("{confirmation ? ("));
  assert.match(choices, /accessibilityLabel=\{`\$\{label\}, \$\{item\.address\}`\}/);
  assert.match(choices, /<Text className="text-foreground font-semibold">\{label\}<\/Text>\s*<Text className="text-muted">\{item\.address\}<\/Text>/);
  assert.match(choices, /accessibilityState=\{\{ selected: selected\?\.id === item\.id, disabled \}\}/);
  assert.match(picker, /onUse\(selected.address, includeLocation \? savedLocation \?\? undefined : undefined\)/);
  assert.match(picker, /const pointChange = parcelPointChange\(draftLocation, includeLocation \? savedLocation : undefined\)/);
  assert.match(picker, /if \(confirmed && confirmation\?\.includeLocation !== includeLocation\) return/);
  assert.match(picker, /if \(!confirmed && \(replacesAddress \|\| pointChange\)\) \{\s*setPendingUse\(\{ includeLocation, draftAddress, draftLocation \}\);\s*return;/);
  assert.match(picker, /pendingUse\.draftAddress === draftAddress\s*&& pendingUse\.draftLocation === draftLocation/);
  assert.match(picker, /onPress=\{\(\) => setPendingUse\(null\)\}[\s\S]*?Keep entered details/);
  assert.match(picker, /onPress=\{\(\) => apply\(confirmation.includeLocation, true\)\}[\s\S]*?Replace \{endpoint\} details/);
  assert.match(picker, /const useSavedPointLabel = `Use address and GPS point for/);
  assert.match(picker, /accessibilityLabel=\{useSavedPointLabel\} accessibilityHint=\{useSavedPointHint\} onPress=\{\(\) => apply\(true\)\}/);
  assert.match(picker, /const addressOnlyLabel = savedLocation \? `Use address only for/);
  assert.match(picker, /accessibilityLabel=\{addressOnlyLabel\} accessibilityHint=\{addressOnlyHint\} onPress=\{\(\) => apply\(false\)\}/);
  assert.doesNotMatch(picker, /createPrivateParcel|\.mutate/);
  assert.match(screen, /onUse=\{\(address, location\) => editParcelAddress\("pickupAddress", address, \{ location \}\)\}/);
  assert.match(screen, /onUse=\{\(address, location\) => editParcelAddress\("deliveryAddress", address, \{ location \}\)\}/);
  assert.match(screen, /\[pointKey\]: canAttachParcelLocation \? location : undefined/);
});

test("typing in a private parcel address keeps the point only when the submitted text is unchanged", () => {
  const screen = source("app/p2p.tsx");
  const edit = screen.split("function editParcelAddress(")[1].split("function getReusableParcelPoints(")[0];
  assert.match(edit, /parcelDraft\[field\]\.trim\(\) !== value\.trim\(\)/);
  assert.match(edit, /draft\[field\]\.trim\(\) === value\.trim\(\) \? draft\[pointKey\] : undefined/);
  assert.match(edit, /savedAddress \? savedAddress\.location : unchangedPoint/);
  assert.match(edit, /stopParcelLocation\(field, !savedAddress\)/);
  assert.match(edit, /changedByTyping && canAttachParcelLocation && parcelDraft\[pointKey\]/);
  assert.match(edit, /The GPS point was removed because you edited this address/);
});

test("private parcel keeps GPS feedback on the affected endpoint", () => {
  const screen = source("app/p2p.tsx");
  const stop = screen.slice(screen.indexOf("function stopParcelLocation("), screen.indexOf("async function attachParcelLocation("));
  assert.match(stop, /if \(!field\) return \{\};[\s\S]*?const feedback = current\[field\];[\s\S]*?return \{ \.\.\.current, \[field\]: undefined \};/);
  const capture = screen.slice(screen.indexOf("async function attachParcelLocation("), screen.indexOf("function removeParcelLocation("));
  assert.match(capture, /setLocationFeedback\(\(current\) => \(\{ \.\.\.current, \[field\]: undefined \}\)\)/);
  assert.match(capture, /setLocationFeedback\(\(current\) => \(\{\s*\.\.\.current,\s*\[field\]: \{ message: error instanceof Error/);
  const edit = screen.slice(screen.indexOf("function editParcelAddress("), screen.indexOf("function getReusableParcelPoints("));
  assert.match(edit, /setLocationFeedback\(\(current\) => \(\{\s*\.\.\.current,\s*\[field\]: \{\s*message: "The GPS point was removed/);
  const view = screen.slice(screen.indexOf("function renderParcelLocation("), screen.indexOf("async function cancelPrivateParcel("));
  assert.match(view, /const feedback = locationFeedback\[field\];[\s\S]*?\{feedback && \([\s\S]*?\{feedback\.message\}/);
  assert.match(screen, /setParcelAddresses\(null\);\s*setLocationFeedback\(\{\}\);/);
});

test("the open saved address picker can return to editing the same endpoint before a lookup finishes", () => {
  const picker = source("components/parcel-saved-address-picker.tsx");
  const parcel = source("app/p2p.tsx");
  assert.match(picker, /\{unavailable \? !addresses\.isFetching && \([\s\S]*?accessibilityLiveRegion="polite"[\s\S]*?Saved addresses could not be loaded\./);
  assert.match(picker, /addresses\.data\.length === 0 \? \([\s\S]*?Add an address in Profile/);
  assert.match(picker, /matches\.length === 0 && query\.trim\(\)\.length > 0 && \([\s\S]*?No matching saved addresses[\s\S]*?Clear search/);
  const fallback = picker.slice(picker.indexOf("{open && token && ("), picker.indexOf("{(selectionChanged || needsReselection)"));
  assert.match(fallback, /<View[^>]*>\s*<TouchableOpacity\s+accessibilityRole="button"\s+accessibilityState=\{\{ disabled \}\}\s+disabled=\{disabled\}/);
  assert.match(fallback, /close\(\);\s*onEnterManually\(\);[\s\S]*?Edit \{endpoint\} address manually/);
  assert.doesNotMatch(fallback, /onUse\(|apply\(/);
  assert.match(parcel, /accessibilityLabel="Pickup address" ref=\{pickupAddressInput\}[\s\S]*?endpoint="pickup"[\s\S]*?onEnterManually=\{\(\) => pickupAddressInput\.current\?\.focus\(\)\}/);
  assert.match(parcel, /accessibilityLabel="Delivery address" ref=\{deliveryAddressInput\}[\s\S]*?endpoint="delivery"[\s\S]*?onEnterManually=\{\(\) => deliveryAddressInput\.current\?\.focus\(\)\}/);
});

test("the open saved address picker rechecks before applying a selection after foreground return", () => {
  const picker = source("components/parcel-saved-address-picker.tsx");
  assert.match(picker, /const canRead = open && !disabled && Boolean\(token\)/);
  assert.match(picker, /useRefreshOnForeground\(canRead, refresh\)/);
  assert.match(picker, /refreshingAddresses\.current = true;\s*setPendingUse\(null\);\s*try \{\s*await refetch\(\{ cancelRefetch: false \}\);[\s\S]*?finally \{\s*refreshingAddresses\.current = false/);
  assert.match(picker, /const unavailable = addresses\.isError \|\| addresses\.isPaused/);
  assert.match(picker, /addressesReady = addresses\.isSuccess && !addresses\.isFetching && !unavailable/);
  assert.match(picker, /function apply[\s\S]*?if \(refreshingAddresses\.current\) return;[\s\S]*?onUse\(/);
  assert.match(picker, /\(addresses\.isSuccess \|\| unavailable\) && \([\s\S]*?disabled=\{disabled \|\| addresses\.isFetching\}[\s\S]*?onPress=\{\(\) => void refresh\(\)\}/);
  assert.match(picker, /addresses\.isFetching \? "Refreshing saved addresses…" : unavailable \? "Retry saved addresses" : "Refresh saved addresses"/);
  assert.match(picker, /if \(!canRead \|\| refreshingAddresses\.current\) return;/);
  assert.match(picker, /const showSearch = Boolean\(addresses\.data\?\.length \|\| query\.length\);/);
  assert.match(picker, /\{showSearch && \(\s*<TextInput[\s\S]*?\)\}\s*\{\(addresses\.isSuccess \|\| unavailable\) && \(/);
});

test("refreshing a selected saved address requires reviewing any changed text or coordinates", () => {
  const original = { label: "Home", address: "Synthetic street", location: { latitude: 0, longitude: 10 } };
  assert.equal(sameSavedAddressSnapshot({ ...original, location: { ...original.location } }, original), true);
  assert.equal(sameSavedAddressSnapshot({ ...original, label: "Office" }, original), false);
  assert.equal(sameSavedAddressSnapshot({ ...original, address: "Updated street" }, original), false);
  assert.equal(sameSavedAddressSnapshot({ ...original, location: { latitude: 1, longitude: 10 } }, original), false);
  assert.equal(sameSavedAddressSnapshot({ ...original, location: { latitude: 0, longitude: 11 } }, original), false);
  assert.equal(sameSavedAddressSnapshot({ ...original, location: null }, original), false);
  assert.equal(sameSavedAddressSnapshot(undefined, original), false);

  const picker = source("components/parcel-saved-address-picker.tsx");
  assert.match(picker, /matches\.find\(\(item\) => item.id === selection.id && sameSavedAddressSnapshot\(item, selection\)\)/);
  assert.match(picker, /setSelection\(item\);/);
  assert.match(picker, /savedAddresses\.getData\(scope\)\?\.find[\s\S]*?if \(!hasVisibleMarketplaceText\(current\?\.address\) \|\| !sameSavedAddressSnapshot\(current, selected\)\) return;[\s\S]*?onUse\(/);
  assert.match(picker, /if \(!selectionChanged\) return;\s*setSelection\(null\);\s*setNeedsReselection\(true\);/);
  assert.match(picker, /\(selectionChanged \|\| needsReselection\) && \([\s\S]*?Select an address again\./);
  assert.match(picker, /setSelection\(item\);\s*setNeedsReselection\(false\);/);
});

test("saved parcel addresses disclose replacement and removal for the selected endpoint", () => {
  const point = { latitude: 0, longitude: 10 };
  assert.equal(parcelPointChange(undefined, point), undefined);
  assert.equal(parcelPointChange(point, { ...point }), undefined);
  assert.equal(parcelPointChange(point, { ...point, longitude: 11 }), "replace");
  assert.equal(parcelPointChange(point, null), "remove");
  const picker = source("components/parcel-saved-address-picker.tsx");
  const screen = source("app/p2p.tsx");
  assert.match(screen, /endpoint="pickup"[^>]+draftLocation=\{parcelDraft.pickupLocation\}/);
  assert.match(screen, /endpoint="delivery"[^>]+draftLocation=\{parcelDraft.deliveryLocation\}/);
  assert.match(picker, /parcelPointChange\(draftLocation, savedLocation\) === "replace"/);
  assert.match(picker, /\{useSavedPointHint && <Text[^>]+>\{useSavedPointHint\}/);
  assert.match(picker, /\{addressOnlyHint && <Text[^>]+>\{addressOnlyHint\}/);
});

test("saved parcel addresses match terms across labels and streets without changing saved data", () => {
  const addresses = [
    { id: "one", label: "Acasă", address: "Strada Școlii 14", location: { latitude: 0, longitude: 10 } },
    { id: "two", label: "Birou", address: "Strada Școlii 32", location: null },
    { id: "three", label: "Bunici", address: "Aleea Unirii 9", location: null },
  ];
  assert.deepEqual(filterSavedParcelAddresses(addresses, "SCOLII"), addresses.slice(0, 2));
  assert.equal(filterSavedParcelAddresses(addresses, "  14   acasa ")[0], addresses[0]);
  assert.deepEqual(filterSavedParcelAddresses(addresses, "birou unirii"), []);
  assert.deepEqual(filterSavedParcelAddresses(addresses, " "), addresses);
});

test("the private parcel saved address picker excludes an unreadable street", () => {
  const hidden = { id: "one", label: "Birou", address: "\u200B\u2060", location: { latitude: 0, longitude: 10 } };
  const usable = { id: "two", label: "\u2060", address: "Strada Școlii 32", location: null };
  const addresses = [hidden, usable];
  assert.deepEqual(filterSavedParcelAddresses(addresses, ""), [usable]);
  assert.deepEqual(filterSavedParcelAddresses(addresses, "Birou"), []);
  assert.deepEqual(filterSavedParcelAddresses(addresses, "scoLii"), [usable]);
  assert.equal(addresses[0].address, "\u200B\u2060");

  const picker = source("components/parcel-saved-address-picker.tsx");
  assert.match(picker, /addressesNeedRepair = addressesReady && addresses.data.some\(\(\{ address \}\) => !hasVisibleMarketplaceText\(address\)\)/);
  assert.match(picker, /\{addressesNeedRepair && \([\s\S]*?Edit it in Profile → Saved addresses or enter the address manually/);
  assert.match(picker, /const label = hasVisibleMarketplaceText\(item.label\) \? item.label : "Saved address";/);
  assert.match(picker, /if \(!hasVisibleMarketplaceText\(current\?\.address\) \|\| !sameSavedAddressSnapshot\(current, selected\)\) return;[\s\S]*?onUse\(selected.address,/);
});

test("address-book GPS capture belongs to the current draft and needs a separate save", () => {
  const editor = source("components/account-saved-addresses.tsx");
  const capture = editor.split("async function captureLocation(")[1].split("async function update(")[0];
  assert.match(capture, /readPrivateParcelDeviceLocation\(controller.signal\)/);
  assert.match(capture, /locationRequest.current === controller && isCurrentSession\(token\)/);
  assert.match(capture, /current.id === id && current.address === address/);
  assert.doesNotMatch(capture, /update\(|mutate/);
  assert.match(editor, /stopLocationCapture\(\);[\s\S]*?savedAddressStreetEdit\(current.address, address\)/);
  assert.match(editor, /stopLocationCapture\(\);[\s\S]*?location: null, capturedLocation: null/);
  assert.match(editor, /openDraft\(null\)/);
});

test("editing only outer street whitespace retains the draft GPS choice", () => {
  const point = { latitude: 0, longitude: 10 };
  const draft = { address: "  Main Street ", location: point, capturedLocation: undefined };
  assert.deepEqual({ ...draft, ...savedAddressStreetEdit(draft.address, "Main Street") }, {
    address: "Main Street", location: point, capturedLocation: undefined,
  });

  const withCapturedPoint = { ...draft, capturedLocation: point };
  assert.deepEqual({ ...withCapturedPoint, ...savedAddressStreetEdit(draft.address, "Main Street  ") }, {
    address: "Main Street  ", location: point, capturedLocation: point,
  });
  const removed = { ...draft, location: null, capturedLocation: null };
  assert.deepEqual({ ...removed, ...savedAddressStreetEdit(draft.address, "Main Street") }, {
    address: "Main Street", location: null, capturedLocation: null,
  });

  for (const address of ["", "Side Street", "Main  Street"]) {
    assert.deepEqual({ ...withCapturedPoint, ...savedAddressStreetEdit(draft.address, address) }, {
      address, location: null, capturedLocation: null,
    });
  }
});

test("P2P receipt checks distinguish a denied account from a retryable failure", () => {
  const screen = readFileSync("app/p2p.tsx", "utf8");
  const checks = [
    { start: "checkPreviousOfferSubmission", end: "submitOffer", retry: "Try Check previous submission again." },
    { start: "checkParcelReceipt", end: "submitParcel", retry: "Try Check parcel submission again." },
  ];
  for (const { start, end, retry } of checks) {
    const handler = screen.slice(
      screen.indexOf(`async function ${start}(`),
      screen.indexOf(`async function ${end}(`),
    );
    const failure = handler.slice(handler.lastIndexOf("} catch"), handler.lastIndexOf("} finally"));
    assert.match(failure, /if \(!isCurrent\(\)\) return;/);
    assert.match(failure, /code === "FORBIDDEN" \|\| code === "UNAUTHORIZED"[\s\S]*?return Alert.alert\("Receipt check denied", P2P_RECEIPT_ACCESS_MESSAGE\)/);
    assert.ok(failure.indexOf(retry) > failure.indexOf("Receipt check denied"));
    assert.doesNotMatch(failure, /finishMarketplaceSubmissionAttempt|setStoredParcelCheckToken|setCanCheckOfferSubmission|setUnconfirmedParcel|resetOfferForm|\.mutate/);
  }
  assert.match(screen, /P2P_RECEIPT_ACCESS_MESSAGE = "Use the same active Channel 1 customer account to check this receipt\. Your saved reference is kept\."/);
});

test("Active Deliveries offers a tap to refresh both assignment feeds", () => {
  const file = source("app/(tabs)/active.tsx");
  assert.match(file, /const refresh = useCallback\(\(\) => \{\s*void refetchMarketplace\(\{ cancelRefetch: false \}\);\s*void refetchB2b\(\{ cancelRefetch: false \}\);/);
  const control = file.slice(
    file.indexOf('accessibilityRole="header"'),
    file.indexOf("{hasCompleteResult && ("),
  );
  assert.match(control, /accessibilityRole="button"[\s\S]*?accessibilityState=\{\{ busy: isRefreshing, disabled: isRefreshing \}\}[\s\S]*?disabled=\{isRefreshing\}\s*onPress=\{refresh\}/);
  assert.match(control, /isRefreshing \? "Checking deliveries…" : "Refresh deliveries"/);
  assert.match(file, /const hasCompleteResult = hasMarketplaceResult && hasB2bResult;/);
  assert.match(file, /hasCompleteResult && assignedCount === 0[\s\S]*?No Active Delivery/);
});
