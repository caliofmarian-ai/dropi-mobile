import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { communityOfferExpiryLabel, visibleCommunityOffers } from "../lib/community-offer-visibility";

function source(path: string) {
  return readFileSync(resolve(process.cwd(), path), "utf8");
}

test("Marketplace discovery uses live APIs and contains no product or merchant mocks", () => {
  const file = source("app/(tabs)/marketplace.tsx");
  assert.match(file, /trpc\.product\.listActive\.useQuery/);
  assert.match(file, /trpc\.p2p\.publicCommunityOffers\.useQuery/);
  assert.doesNotMatch(file, /MOCK_PRODUCTS|MOCK_MERCHANTS/);
  assert.doesNotMatch(file, /Manila-Central/);
});

test("Marketplace reads seller food declarations from governed community discovery", () => {
  const file = source("app/(tabs)/marketplace.tsx");
  const panel = file.slice(file.indexOf("function CommunityFoodDisclosure("), file.indexOf("function ProductCard("));
  assert.match(file, /ListHeaderComponent=\{\([\s\S]*?>Community offers<\/Text>[\s\S]*?communityOffers\.map/);
  assert.match(file, /getMarketplaceCategoryPolicy\(offer\.category\)\?\.id === "food-groceries"/);
  assert.match(file, /offer=\{selectedFoodOffer\}/);
  assert.match(panel, /const declarations = offer\?\.foodSafety/);
  for (const field of ["ingredients", "allergens", "storageInstructions", "useByDate"]) {
    assert.ok(panel.includes(`declarations?.${field}`));
  }
  assert.match(panel, /provided by the seller/);
  assert.match(panel, /itemCondition === "prepared"/);
  assert.match(panel, /\|\| "Not provided"/);
  assert.match(panel, /\{unavailableMessage\}/);
  assert.match(file, /unavailableMessage=\{foodOfferUnavailable \? "This offer could not be checked\." : "This offer is no longer available\."\}/);
  assert.match(panel, /onRequestClose=\{onClose\}/);
  assert.doesNotMatch(panel, /\.useMutation\(|mutateAsync\(|addMarketplaceCartItem\(/);

  const discovery = source("server/p2p-router.ts").split("publicCommunityOffers:")[1].split("createPrivateParcel:")[0];
  assert.match(discovery, /eq\(p2pCommunityListings\.status, "approved"\)/);
  assert.match(discovery, /gt\(p2pCommunityListings\.expiresAt, new Date\(\)\)/);
  assert.match(discovery, /foodSafety: p2pCommunityListings\.foodSafety/);
});

test("the food disclosure distinguishes unknown required details and optional dates", () => {
  const file = source("app/(tabs)/marketplace.tsx");
  const panel = file.slice(file.indexOf("function CommunityFoodDisclosure("), file.indexOf("function ProductCard("));
  assert.match(panel, /value: declarations\?\.allergens, required: true/);
  assert.match(panel, /value: declarations\?\.useByDate, required: offer\?\.itemCondition === "prepared"/);
  assert.match(panel, /value: typeof value === "string" \? value\.trim\(\) : ""/);
  assert.match(panel, /filter\(\(\{ required, value \}\) => required \|\| value\)/);
  assert.match(panel, /hasMissingDeclarations = fields\.some\(\(\{ value \}\) => !value\)/);
  assert.match(panel, /hasMissingDeclarations && \([\s\S]*?Treat the missing details as unknown/);
});

test("Marketplace and food declarations show the stored offer expiry as local date and time", () => {
  const expiry = new Date("2026-12-04T15:40:00.000Z");
  const expected = expiry.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
  assert.equal(communityOfferExpiryLabel(expiry), "Offer expires " + expected);
  assert.equal(communityOfferExpiryLabel(expiry.toISOString()), "Offer expires " + expected);
  assert.equal(communityOfferExpiryLabel("unavailable"), "Offer expiry unavailable");

  const file = source("app/(tabs)/marketplace.tsx");
  const panel = file.slice(file.indexOf("function CommunityFoodDisclosure("), file.indexOf("function ProductCard("));
  assert.match(panel, /communityOfferExpiryLabel\(offer\.expiresAt\)/);
  assert.match(panel, /label: "Use-by or consumption date", value: declarations\?\.useByDate/);
  assert.match(file, /communityOffers\.map[\s\S]*?communityOfferExpiryLabel\(offer\.expiresAt\)/);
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

test("open food declarations recheck the selected zone and can retry a paused or failed read in place", () => {
  const file = source("app/(tabs)/marketplace.tsx");
  const panel = file.slice(file.indexOf("function CommunityFoodDisclosure("), file.indexOf("function ProductCard("));
  assert.match(file, /foodOfferSelection\?\.zone === zone && foodOfferSelection\.viewerId === viewerId\s*\? foodOfferSelection\.id\s*: null/);
  assert.match(file, /setFoodOfferSelection\(\{ id: offer\.id, zone, viewerId \}\)/);
  assert.match(file, /foodOfferQuery = trpc\.p2p\.publicCommunityOffers\.useQuery\(\s*\{ zone, listingId: openFoodOfferId \?\? undefined, limit: 1, offset: 0 \},\s*\{ enabled: Boolean\(zone\) && openFoodOfferId !== null, refetchOnMount: "always", staleTime: 0 \}/);
  assert.match(file, /foodOfferQuery\.data\.offers\.filter\(\(offer\) =>\s*offer\.id === openFoodOfferId &&\s*offer\.category &&\s*getMarketplaceCategoryPolicy\(offer\.category\)\?\.id === "food-groceries"/);
  assert.match(file, /state !== "active"\) return;\s*setOfferClock\(Date\.now\(\)\);\s*if \(openFoodOfferId !== null\) \{\s*void refetchFoodOffer\(\{ cancelRefetch: false \}\)/);
  assert.match(file, /checking=\{!foodOfferQuery\.isPaused && \(foodOfferQuery\.isPending \|\| foodOfferQuery\.isFetching\)\}/);
  assert.match(file, /onRetry=\{foodOfferUnavailable \? \(\) => void refetchFoodOffer\(\{ cancelRefetch: false \}\) : undefined\}/);
  assert.match(panel, /checking \? \([\s\S]*?Checking offer availability[\s\S]*?\) : offer \?/);
  assert.match(panel, /onPress=\{onRetry\}[\s\S]*?Retry community offers/);
});

test("closing food declarations refreshes the Marketplace page before showing cached cards", () => {
  const file = source("app/(tabs)/marketplace.tsx");
  assert.match(file, /function closeFoodDisclosure\(\) \{\s*setOfferClock\(Date\.now\(\)\);\s*void refetchCommunityOffers\(\{ cancelRefetch: false \}\);\s*setFoodOfferSelection\(null\);\s*\}/);
  assert.match(file, /<CommunityFoodDisclosure[\s\S]*?onClose=\{closeFoodDisclosure\}/);
  assert.match(file, /<Modal[^>]*onRequestClose=\{onClose\}/);
  assert.match(file, /onPress=\{onClose\}[\s\S]*?>Close<\/Text>/);
  assert.match(file, /!communityRefreshing && communityOffers\.map/);
});

test("returning to Marketplace rechecks the zone before showing cached Community Offers", () => {
  const file = source("app/(tabs)/marketplace.tsx");
  assert.match(file, /useFocusEffect\(useCallback\(\(\) => \{\s*if \(!zone \|\| viewerId == null\) return;\s*setOfferClock\(Date\.now\(\)\);\s*void refetchCommunityOffers\(\{ cancelRefetch: false \}\);[\s\S]*?return \(\) => setFoodOfferSelection\(null\);\s*\}, \[zone, viewerId, refetchCommunityOffers\]\)\)/);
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

test("cart reuses canonical operations.placeOrder and has no simulated checkout", () => {
  const file = source("app/cart.tsx");
  assert.match(file, /trpc\.operations\.placeOrder\.useMutation/);
  assert.match(file, /deliveryAddress/);
  assert.doesNotMatch(file, /DEMO_CART|Simulated cart|deliveryCost|estimatedTime/);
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
