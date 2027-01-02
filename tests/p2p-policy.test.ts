import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { isPrivateParcelWeightGrams, parsePrivateParcelWeightGrams, PRIVATE_PARCEL_MAX_WEIGHT_GRAMS } from "../shared/private-parcel-policy";
import {
  assertP2pActiveListingLimit,
  assertP2pActor,
  assertPrivateParcel,
  hasValidCommunityOfferPrice,
  normalizeP2pCommunityOffer,
  P2P_MAX_ACTIVE_COMMUNITY_LISTINGS,
} from "../server/p2p-policy";
import {
  MARKETPLACE_LISTING_POLICY_VERSION,
  MARKETPLACE_MAX_LISTING_IMAGES,
  assertMarketplaceListingAttestation,
  communityOfferApprovalBlock,
  isFoodMarketplaceCategory,
} from "../shared/marketplace-policy";

const customer = { dropiRole: "customer", channel: "C1", isActive: true };

test("P2P is an active C1 customer capability", () => {
  assert.doesNotThrow(() => assertP2pActor(customer));
  assert.throws(() => assertP2pActor({ ...customer, dropiRole: "merchant" }), { code: "FORBIDDEN", message: /not a merchant storefront/i });
  assert.throws(() => assertP2pActor({ ...customer, channel: "C2" }), { code: "FORBIDDEN", message: /Channel 1/i });
  assert.throws(() => assertP2pActor({ ...customer, isActive: false }), { code: "FORBIDDEN", message: /Inactive/i });
});

test("community offer active limit is exactly three", () => {
  assert.equal(P2P_MAX_ACTIVE_COMMUNITY_LISTINGS, 3);
  assert.doesNotThrow(() => assertP2pActiveListingLimit(2));
  assert.throws(() => assertP2pActiveListingLimit(3), /at most 3/i);
});

test("donation and free transfer cannot carry a price", () => {
  const expiresAt = new Date("2030-01-01T00:00:00Z");
  assert.equal(normalizeP2pCommunityOffer({ offerType: "donation", expiresAt }).fixedPrice, null);
  assert.throws(() => normalizeP2pCommunityOffer({ offerType: "free_transfer", fixedPrice: 1, expiresAt }), /cannot carry/i);
  for (const offerType of ["donation", "free_transfer"] as const) {
    assert.equal(hasValidCommunityOfferPrice({ offerType, fixedPrice: null, currency: "" }), true);
    assert.equal(hasValidCommunityOfferPrice({ offerType, fixedPrice: "0.00", currency: "EUR" }), false);
    assert.equal(hasValidCommunityOfferPrice({ offerType, fixedPrice: "1.00", currency: "EUR" }), false);
  }
});

test("occasional sale is fixed-price only and positive", () => {
  const expiresAt = new Date("2030-01-01T00:00:00Z");
  assert.equal(normalizeP2pCommunityOffer({ offerType: "fixed_price", fixedPrice: 12.5, currency: "PHP", expiresAt }).fixedPrice, "12.50");
  assert.throws(() => normalizeP2pCommunityOffer({ offerType: "fixed_price", fixedPrice: 0, expiresAt }), /positive fixed price/i);
});

test("community offers require a valid timestamp", () => {
  assert.throws(() => normalizeP2pCommunityOffer({ offerType: "donation", expiresAt: new Date(NaN) }), /valid expiry/i);
});

test("private parcel validates addresses, description and bounded positive weight", () => {
  assert.doesNotThrow(() => assertPrivateParcel({ pickupAddress: "A", deliveryAddress: "B", packageDescription: "Books", weightGrams: 1200 }));
  const draft = { pickupAddress: "A", deliveryAddress: "B", packageDescription: "Books", weightGrams: 1200 };
  assert.throws(() => assertPrivateParcel({ ...draft, pickupAddress: "" }), {
    code: "BAD_REQUEST", message: "Enter a pickup address.",
  });
  assert.throws(() => assertPrivateParcel({ ...draft, deliveryAddress: "\u200b\u200d" }), {
    code: "BAD_REQUEST", message: "Enter a delivery address.",
  });
  assert.throws(() => assertPrivateParcel({ ...draft, packageDescription: "\u2060\u0000" }), {
    code: "BAD_REQUEST", message: "Enter a package description.",
  });
  assert.doesNotThrow(() => assertPrivateParcel({ ...draft, pickupAddress: "Rua São\u200d Paulo" }));
  assert.throws(() => assertPrivateParcel({ pickupAddress: "A", deliveryAddress: "B", packageDescription: "Books", weightGrams: 50001 }), /50000/i);
  assert.equal(PRIVATE_PARCEL_MAX_WEIGHT_GRAMS, 50_000);
  assert.equal(isPrivateParcelWeightGrams(1), true);
  assert.equal(isPrivateParcelWeightGrams(50_000), true);
  for (const weight of [0, -1, 0.5, 50_001, Infinity, NaN]) {
    assert.equal(isPrivateParcelWeightGrams(weight), false);
  }
});

test("private parcel weight entry accepts whole grams in decimal digits", () => {
  assert.equal(parsePrivateParcelWeightGrams("1"), 1);
  assert.equal(parsePrivateParcelWeightGrams(" 050000 "), 50_000);
  for (const input of ["", "0", "50001", "1e3", "0x10", "0b10", "+1000", "1000.0", "1,000", "1 000", "1000 g"]) {
    assert.equal(parsePrivateParcelWeightGrams(input), undefined, input);
  }
});

test("Marketplace listing attestation is versioned and fail-closed", () => {
  assert.match(MARKETPLACE_LISTING_POLICY_VERSION, /^marketplace-listing-v\d/);
  assert.equal(MARKETPLACE_MAX_LISTING_IMAGES, 3);
  const valid = {
    rulesAccepted: true,
    truthfulListing: true,
    authorizedToOffer: true,
    notProhibitedRestricted: true,
    moderationAcknowledged: true,
  };
  assert.doesNotThrow(() => assertMarketplaceListingAttestation(valid));
  assert.throws(() => assertMarketplaceListingAttestation({ ...valid, rulesAccepted: false }), /rules must be accepted/i);
  assert.throws(() => assertMarketplaceListingAttestation({ ...valid, authorizedToOffer: false }), /authorization/i);
});

test("food category activates consumption safeguards", () => {
  assert.equal(isFoodMarketplaceCategory("Food & Groceries"), true);
  assert.equal(isFoodMarketplaceCategory("food-groceries"), true);
  assert.equal(isFoodMarketplaceCategory("Electronics"), false);
});

test("Community Offer expiry stays within the stored timestamp range", () => {
  const expiry = new Date("2038-01-19T03:14:07Z");
  const offer = { offerType: "donation", expiresAt: expiry } as const;

  assert.equal(normalizeP2pCommunityOffer(offer).expiresAt.getTime(), expiry.getTime());
  assert.throws(() => normalizeP2pCommunityOffer({
    ...offer, expiresAt: new Date("2038-01-19T03:14:08Z"),
  }), /Choose an expiry no later than 19 January 2038/);
});

test("Community Offer expiry normalizes to the stored second without rounding forward", () => {
  const expiry = new Date("2030-01-01T00:00:00.999Z");
  const offer = normalizeP2pCommunityOffer({ offerType: "donation", expiresAt: expiry });
  assert.equal(offer.expiresAt.toISOString(), "2030-01-01T00:00:00.000Z");
  assert.equal(expiry.getUTCMilliseconds(), 999);
});

test("community offer approval requires submission evidence, food declarations and a future expiry", () => {
  const now = new Date("2026-11-30T08:00:00Z");
  const listing = {
    category: "Electronics",
    itemCondition: "used",
    policyVersion: MARKETPLACE_LISTING_POLICY_VERSION,
    attestedAt: new Date("2026-11-29T08:00:00Z"),
    attestationData: {
      rulesAccepted: true,
      truthfulListing: true,
      authorizedToOffer: true,
      notProhibitedRestricted: true,
      moderationAcknowledged: true,
    },
    imageUrls: ["/api/p2p/media/test"],
    foodSafety: null,
    expiresAt: "2026-11-30T08:00:01Z",
  };

  assert.equal(communityOfferApprovalBlock(listing, now), null);
  assert.match(communityOfferApprovalBlock({ ...listing, policyVersion: null }, now) ?? "", /missing.*metadata/i);
  assert.match(communityOfferApprovalBlock({ ...listing, attestationData: null }, now) ?? "", /complete seller declarations/i);
  assert.match(communityOfferApprovalBlock({ ...listing, attestationData: { rulesAccepted: true } }, now) ?? "", /complete seller declarations/i);
  assert.match(communityOfferApprovalBlock({
    ...listing, attestationData: { ...listing.attestationData, authorizedToOffer: false },
  }, now) ?? "", /complete seller declarations/i);
  assert.match(communityOfferApprovalBlock({ ...listing, imageUrls: [] }, now) ?? "", /image/i);
  assert.match(communityOfferApprovalBlock({ ...listing, category: "Legacy category" }, now) ?? "", /not eligible/i);
  const foodListing = { ...listing, category: "Food & Groceries" };
  const foodSafety = { ingredients: "Rice", allergens: "None declared", storageInstructions: "Keep chilled" };
  for (const incomplete of [null, {}, { ingredients: "Rice" }, { ...foodSafety, allergens: "  " }]) {
    assert.match(communityOfferApprovalBlock({ ...foodListing, foodSafety: incomplete }, now) ?? "", /ingredients, allergen and storage/i);
  }
  assert.equal(communityOfferApprovalBlock({ ...foodListing, foodSafety }, now), null);
  assert.equal(communityOfferApprovalBlock({ ...foodListing, foodSafety: { ...foodSafety, useByDate: null } }, now), null);
  assert.match(communityOfferApprovalBlock({
    ...foodListing, itemCondition: "prepared", foodSafety: { ...foodSafety, useByDate: " " },
  }, now) ?? "", /use-by or consumption date/i);
  assert.equal(communityOfferApprovalBlock({
    ...foodListing, itemCondition: "prepared", foodSafety: { ...foodSafety, useByDate: "2026-12-01" },
  }, now), null);
  assert.match(communityOfferApprovalBlock({ ...listing, expiresAt: now }, now) ?? "", /expired/i);
  assert.match(communityOfferApprovalBlock({ ...listing, expiresAt: new Date(NaN) }, now) ?? "", /expiry.*unavailable/i);
});

test("moderation reads distinguish an unavailable queue and share the approval rules", () => {
  const router = readFileSync("server/p2p-router.ts", "utf8");
  const screen = readFileSync("app/admin/p2p-moderation.tsx", "utf8");
  assert.match(router, /pendingCommunityOffers: adminProcedure\s*\.input[\s\S]*?\.query[\s\S]*?if \(!db\) throw new TRPCError/);
  assert.match(router, /input\.action === "approve"[\s\S]*?UNIX_TIMESTAMP\(\)[\s\S]*?communityOfferApprovalBlock\(listing, approvalTime\)/);
  assert.match(screen, /queueUnavailable = pending\.isError \|\| pending\.isPaused/);
  assert.match(screen, /if \(!user \|\| !token \|\| !MODERATOR_ROLES\.includes\(user\.dropiRole\)\)/);
  assert.match(screen, /pendingCommunityOffers\.useQuery\(\{ viewerId \}, \{[\s\S]*?gcTime: 0,[\s\S]*?refetchOnMount: "always",[\s\S]*?abortOnUnmount: true/);
  assert.match(screen, /queueChecking = pending\.isPending \|\| pending\.isFetching \|\| !pending\.isFetchedAfterMount/);
  assert.match(screen, /queueReady = pending\.isSuccess && !queueUnavailable && !queueChecking/);
  assert.match(screen, /queueChecking && !queueUnavailable \? \(/);
  assert.match(screen, /queueUnavailable && \([\s\S]*?Moderation queue unavailable[\s\S]*?onPress=\{refreshQueue\}/);
  assert.match(screen, /queueReady && !hasOffers[\s\S]*?Queue empty/);
  assert.match(screen, /<RefreshControl refreshing=\{pending\.isFetching\} onRefresh=\{refreshQueue\}/);
  assert.match(screen, /refetchPending\(\{ cancelRefetch: true \}\)/);
  assert.match(screen, /const approvalBlock = communityOfferApprovalBlock\(listing, reviewTime\)/);
  assert.match(screen, /expiry > reviewTime\.getTime\(\) \? Math\.min\(next, expiry\) : next/);
  assert.match(screen, /const delay = Math\.min\(15_000, Math\.max\(0, nextExpiry - Date\.now\(\)\)\)/);
  assert.match(screen, /setTimeout\(\(\) => setClock\(Date\.now\(\)\), delay\)[\s\S]*?clearTimeout\(timer\)/);
  const refreshHook = readFileSync("hooks/use-refresh-on-foreground.ts", "utf8");
  assert.match(screen, /useRefreshOnForeground\(token !== null, refreshQueue\)/);
  assert.match(refreshHook, /AppState\.addEventListener\("change"[\s\S]*?if \(state === "active"\) refresh\(\)[\s\S]*?subscription\.remove\(\)/);
  assert.match(screen, /const approveDisabled = isDeciding \|\| approvalBlock !== null/);
  assert.match(screen, /disabled=\{approveDisabled\}/);
  assert.match(screen, /View seller declarations/);
  assert.match(screen, /MARKETPLACE_LISTING_DECLARATIONS\.map[\s\S]*?listing\.attestationData\?\.\[key\][\s\S]*?"Confirmed"[\s\S]*?"Not confirmed"[\s\S]*?"Not recorded"/);
});

test("moderation identifies missing photos and unavailable seller attestation time", () => {
  const screen = readFileSync("app/admin/p2p-moderation.tsx", "utf8");
  assert.match(screen, /images\.length > 0[\s\S]*?Item photos on record: \$\{images\.length\}[\s\S]*?No item photos are recorded\./);
  assert.match(screen, /images\.length > 0 && \(\s*<ScrollView horizontal[\s\S]*?images\.map/);
  assert.match(screen, /listing\.attestedAt \? new Date\(listing\.attestedAt\) : null/);
  assert.match(screen, /attestedAt !== null && Number\.isFinite\(attestedAt\.getTime\(\)\)/);
  assert.match(screen, /Poster attestation time: \{hasAttestationTime \? attestedAt\.toLocaleString\(\) : "Unavailable"\}/);
});

test("moderation confirms public approval against the currently loaded offer", () => {
  const screen = readFileSync("app/admin/p2p-moderation.tsx", "utf8");
  assert.match(screen, /confirmingApproval = isFocused && !approvalBlock && approvalConfirmation\?\.listingId === listing\.id\s*&& approvalConfirmation\.queueUpdatedAt === pending\.dataUpdatedAt && approvalConfirmation\.token === token/);
  assert.match(screen, /if \(!isFocused \|\| !queueReady\) setApprovalConfirmation\(null\)/);
  assert.match(screen, /if \(!canApplyRefresh\(\)\) return;\s*setApprovalConfirmation\(null\)/);
  assert.match(screen, /if \(!isFocused \|\| !queueReady \|\| !isCurrentSession\(token\) \|\| decisionInFlight\.current\) return;\s*const block = communityOfferApprovalBlock\(listing\)/);
  assert.match(screen, /if \(!confirmingApproval\) \{\s*setApprovalConfirmation\(\{ listingId: listing\.id, queueUpdatedAt: pending\.dataUpdatedAt, token \}\);\s*return;\s*\}\s*setApprovalConfirmation\(null\);\s*void moderateListing\(listing\.id, "approve"\)/);
  assert.match(screen, /Approving offer #\{listing\.id\} makes it available to eligible Marketplace buyers in \{operatingZone \|\| "its operating zone"\}/);
  assert.match(screen, /confirmingApproval \? "Cancel approval" : "Reject"/);
  assert.match(screen, /confirmingApproval \? "Confirm approval" : "Approve"/);
});

test("the moderation views do not reuse another reviewer's pending queue or form", () => {
  const screen = readFileSync("app/admin/p2p-moderation.tsx", "utf8");
  const overview = readFileSync("app/admin/marketplace-overview.tsx", "utf8");
  assert.match(screen, /<ModerationQueue key=\{user.id\} viewerId=\{user.id\}/);
  assert.match(screen, /pendingCommunityOffers\.useQuery\(\{ viewerId \},\s*\{/);
  assert.match(screen, /moderate\.mutateAsync\(\{\s*viewerId, listingId, action,/);
  assert.match(overview, /pendingCommunityOffers\.useQuery\(\s*user \? \{ viewerId: user\.id \} : undefined,\s*\{ enabled: canReadMarketplaceOverview, retry: false, staleTime: 0, refetchOnMount: "always" \}/);
  assert.match(overview, /!canReadMarketplaceOverview \|\| pendingP2p\.isPaused\s*\? "Unavailable"\s*:\s*pendingP2p\.isFetching\s*\? "Checking…"/);
  assert.match(overview, /pendingP2p\.isSuccess && pendingP2p\.isFetchedAfterMount\s*\? String\(pendingP2p\.data\.length\)\s*:\s*"Unavailable"/);
  assert.match(overview, /canRetryPendingP2p && \([\s\S]*?onPress=\{\(\) => void pendingP2p\.refetch\(\)\}[\s\S]*?Retry pending offers/);
  assert.doesNotMatch(overview, /if \(pendingP2p\.isLoading\)/);
});

test("moderation starts a new rejection draft for each offer and submits only its own reason", () => {
  const screen = readFileSync("app/admin/p2p-moderation.tsx", "utf8");
  assert.match(screen, /setRejectionDraft\(\{ listingId: listing\.id, note: "", shareWithSeller: false \}\)/);
  assert.match(screen, /rejectionDraft\?\.listingId === listing\.id \? rejectionDraft : null/);
  assert.match(screen, /current\?\.listingId === listing\.id \? \{ \.\.\.current, note \} : current/);
  assert.match(screen, /const rejectNote = rejectionDraft\?\.listingId === listingId \? rejectionDraft\.note\.trim\(\) : ""/);
  assert.match(screen, /if \(action === "reject"\) \{\s*if \(!rejectNote\) return Alert\.alert\("Rejection reason required"\)/);
  assert.match(screen, /if \(rejectNote\.length > COMMUNITY_OFFER_MODERATION_NOTE_MAX_LENGTH\) \{\s*return Alert\.alert\("Shorten the rejection reason"/);
  assert.match(screen, /const reasonLength = draft\?\.note\.trim\(\)\.length \?\? 0;/);
  assert.match(screen, /const rejectDisabled = isDeciding \|\| reasonLength === 0 \|\| reasonTooLong;/);
  assert.match(screen, /accessibilityRole="checkbox"[\s\S]*?checked: draft\.shareWithSeller === true[\s\S]*?Share this reason with the seller/);
  const sellerScreen = readFileSync("app/p2p.tsx", "utf8");
  assert.match(sellerScreen, /viewedOfferId === offer\.id && offer\.status === "rejected" && !!offer\.rejectionReason[\s\S]*?Rejection reason[\s\S]*?\{offer\.rejectionReason\}/);
  assert.match(screen, /disabled=\{rejectDisabled\} onPress=\{\(\) => void moderateListing\(listing\.id, "reject"\)\}[\s\S]*?Confirm rejection/);
  assert.match(screen, /if \(decisionInFlight\.current \|\| !queueReady\) return;[\s\S]*?decisionInFlight\.current = true;[\s\S]*?await moderate\.mutateAsync[\s\S]*?finally \{\s*decisionInFlight\.current = false/);
});

test("moderation reloads the queue before showing actions after an unconfirmed decision", () => {
  const screen = readFileSync("app/admin/p2p-moderation.tsx", "utf8");
  assert.match(screen, /queueUnavailable = pending\.isError \|\| pending\.isPaused \|\| offerIdNeedingRefresh !== null/);
  assert.match(screen, /const offers = queueReady \? pending\.data : \[\]/);
  assert.match(screen, /refetchPending\(\{ cancelRefetch: true \}\)\.then\(\(result\) => \{\s*if \(!canApplyRefresh\(\) \|\| !result\.isSuccess \|\| result\.isPaused \|\| result\.isFetching\) return;\s*setOfferIdNeedingRefresh\(null\)/);
  assert.match(screen, /result\.data\.some\(\(listing\) => listing\.id === current\.listingId\) \? current : null/);
  assert.match(screen, /catch \(error\) \{[\s\S]*?setOfferIdNeedingRefresh\(listingId\);\s*refreshQueue\(\);[\s\S]*?Alert\.alert\("Decision could not be confirmed"/);
  assert.match(screen, /invalidateQueries\(\{\s*queryKey: getQueryKey\(trpc\.p2p\.pendingCommunityOffers, \{ viewerId \}, "query"\),\s*exact: true/);
  assert.match(screen, /if \(action === "approve"\) \{[\s\S]*?myCommunityOfferApproval\.query\(\{ viewerId, listingId \}\)[\s\S]*?if \(!canShowDecision\(\)\) return;[\s\S]*?Alert\.alert\("Approval recorded"\)/);
  assert.match(screen, /myCommunityOfferRejection\.query\(\{ viewerId, listingId \}\)[\s\S]*?if \(!canShowDecision\(\)\) return;[\s\S]*?if \(rejection\?\.reason === rejectNote && Boolean\(rejection\.sharedWithSeller\) === shareReasonWithSeller\)[\s\S]*?Alert\.alert\("Rejection recorded"\)/);
  assert.equal((screen.match(/moderate\.mutateAsync\(/g) || []).length, 1);
});
