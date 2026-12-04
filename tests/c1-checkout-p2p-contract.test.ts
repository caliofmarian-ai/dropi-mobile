import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { planParcelAddressReuse } from "../lib/private-parcel-addresses";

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

test("private parcel addresses are disclosed only in the owner's parcel history", () => {
  const screen = source("app/p2p.tsx");
  const router = source("server/p2p-router.ts");
  const history = router.split("myPrivateParcels:")[1].split("cancelPrivateParcel:")[0];
  const discovery = router.split("publicCommunityOffers:")[1].split("createPrivateParcel:")[0];

  assert.match(history, /protectedProcedure\s*\.input\(z.object\(\{ viewerId:[\s\S]*?\.optional\(\)\)\s*\.query/);
  assert.match(history, /eq\(p2pParcelRequests.ownerId, actor.id\)/);
  assert.doesNotMatch(discovery, /pickupAddress|deliveryAddress|p2pParcelRequests/);
  assert.match(screen, /filter\(\(parcel\) => parcel.ownerId === user\?\.id\)/);
  assert.match(screen, /expanded && \([\s\S]*?\{parcel.pickupAddress\}[\s\S]*?\{parcel.deliveryAddress\}/);
});

test("private parcel history supports refresh and retry with the current account query", () => {
  const screen = source("app/p2p.tsx");
  assert.match(screen, /parcelHistoryInput = user \? \{ viewerId: user.id \} : undefined/);
  assert.match(screen, /myPrivateParcels\.useQuery\(parcelHistoryInput/);
  assert.match(screen, /parcelHistoryUnavailable = parcelsQuery\.isError \|\| parcelsQuery\.isPaused/);
  assert.match(screen, /parcelHistoryReady = parcelsQuery\.isSuccess && !parcelHistoryUnavailable/);
  assert.match(screen, /ownParcels = parcelHistoryReady \? parcelsQuery\.data\.filter/);
  assert.match(screen, /My private parcels<\/Text>\s*\{\(!parcelsQuery\.isPending \|\| parcelHistoryUnavailable\) &&/);
  assert.match(screen, /accessibilityState=\{\{ busy: parcelsQuery\.isFetching, disabled: parcelsQuery\.isFetching \}\}\s*disabled=\{parcelsQuery\.isFetching\}/);
  assert.match(screen, /onPress=\{\(\) => void parcelsQuery\.refetch\(\{ cancelRefetch: false \}\)\}/);
  assert.match(screen, /parcelsQuery\.isFetching \? "Refreshing…" : parcelHistoryUnavailable \? "Retry private parcels" : "Refresh private parcels"/);
  assert.match(screen, /parcelHistoryUnavailable && \([\s\S]*?Private parcels could not be loaded/);
  assert.match(screen, /parcelHistoryReady && ownParcels\.length === 0/);
  assert.equal((screen.match(/myPrivateParcels\.invalidate\(parcelHistoryInput(?:, \{ exact: true \})?\)/g) ?? []).length, 2);
});

test("reusing private parcel addresses only fills the current owner's draft", () => {
  const screen = source("app/p2p.tsx");
  const reuse = screen.split("function reuseParcelAddresses(")[1].split("async function submitParcel(")[0];
  assert.match(screen, /parcelAddresses && parcelAddresses.ownerId === user\?\.id/);
  assert.match(reuse, /if \(parcel.ownerId !== user\?\.id\) return/);
  assert.match(reuse, /planParcelAddressReuse\(\s*\{ pickupAddress, deliveryAddress \},\s*parcel,\s*field,/);
  assert.match(reuse, /if \(current && current.ownerId !== parcel.ownerId\) return current/);
  assert.match(reuse, /\.\.\.changes, ownerId: parcel.ownerId/);
  assert.match(reuse, /"Keep entered details"[\s\S]*?"Replace details", onPress: applyAddresses/);
  assert.doesNotMatch(reuse, /mutate|submitParcel|AsyncStorage/);
  assert.match(screen, /onPress=\{\(\) => reuseParcelAddresses\(parcel, field\)\}/);
  assert.match(screen, /pickupAddress: pickupAddress.trim\(\), deliveryAddress: deliveryAddress.trim\(\)/);
});

test("private parcel submission protects the draft during one outstanding request and refreshes owner history", () => {
  const screen = source("app/p2p.tsx");
  const submit = screen.split("async function submitParcel(")[1].split("async function cancelPrivateParcel(")[0];
  assert.match(screen, /createPrivateParcel\.useMutation\(\{ networkMode: "always", retry: false \}\)/);
  assert.match(submit, /!parcelHistoryInput \|\| parcelSubmissionInFlight\.current/);
  assert.match(submit, /!pickupAddress\.trim\(\) \|\| !deliveryAddress\.trim\(\)[\s\S]*?!packageDescription\.trim\(\)/);
  assert.match(submit, /parcelSubmissionInFlight.current = true;\s*try \{\s*await createParcel\.mutateAsync\(\{\s*\.\.\.parcelHistoryInput/);
  assert.match(submit, /catch \{\s*if \(!accountScreenActive.current\) return;\s*Alert\.alert\("Parcel submission could not be confirmed"[\s\S]*?Check My private parcels before sending it again/);
  assert.match(submit, /finally \{\s*void utils\.p2p\.myPrivateParcels\.invalidate\(parcelHistoryInput, \{ exact: true \}\);\s*parcelSubmissionInFlight.current = false/);
  assert.match(screen, /editable=\{!createParcel\.isPending\} value=\{pickupAddress\}/);
  assert.match(submit, /const weight = parsePrivateParcelWeightGrams\(weightGrams\);\s*if \(weight === undefined\)[\s\S]*?Invalid weight[\s\S]*?createParcel\.mutateAsync/);
  assert.match(screen, /placeholder="Weight in grams"[\s\S]*?<Text[^>]*>\{PARCEL_WEIGHT_GUIDANCE\}<\/Text>/);
  assert.match(screen, /createParcel\.isPending \? "Sending request…" : "Initiate private parcel"/);
});

test("switching P2P accounts remounts the draft and discards late parcel UI callbacks", () => {
  const screen = source("app/p2p.tsx");
  assert.match(screen, /<P2pAccountScreen key=\{user\?\.id \?\? "signed-out"\} user=\{user\}/);
  const accountScreen = screen.split("function P2pAccountScreen(")[1];
  assert.match(accountScreen, /const \[packageDescription, setPackageDescription\] = useState\(""\)/);
  assert.match(accountScreen, /const \[weightGrams, setWeightGrams\] = useState\(""\)/);
  assert.match(accountScreen, /useLayoutEffect\(\(\) => \{\s*accountScreenActive\.current = true;\s*return \(\) => \{ accountScreenActive\.current = false; \};/);
  assert.match(accountScreen, /const applyAddresses = \(\) => \{\s*if \(!accountScreenActive\.current \|\| parcelSubmissionInFlight\.current\) return;/);
  assert.match(accountScreen, /await createParcel\.mutateAsync\([\s\S]*?\}\);\s*if \(!accountScreenActive\.current\) return;\s*setParcelAddresses\(null\)/);
});

test("reusing one saved parcel address leaves the other field intact", () => {
  const draft = { pickupAddress: "", deliveryAddress: "Entered destination" };
  const saved = { pickupAddress: "Saved pickup", deliveryAddress: "Saved destination" };
  const pickup = planParcelAddressReuse(draft, saved, "pickupAddress");
  assert.deepEqual(pickup.changes, { pickupAddress: "Saved pickup" });
  assert.equal(pickup.replacesEnteredAddress, false);
  assert.deepEqual({ ...draft, ...pickup.changes }, {
    pickupAddress: "Saved pickup",
    deliveryAddress: "Entered destination",
  });
  assert.deepEqual(planParcelAddressReuse(draft, saved, "deliveryAddress"), {
    changes: { deliveryAddress: "Saved destination" },
    replacesEnteredAddress: true,
  });
  assert.deepEqual(planParcelAddressReuse(draft, saved), { changes: saved, replacesEnteredAddress: true });
  assert.equal(planParcelAddressReuse({ ...draft, deliveryAddress: " Saved destination " }, saved, "deliveryAddress").replacesEnteredAddress, false);
});

test("private parcel cancellation confirms the server result and refreshes owner history", () => {
  const file = source("app/p2p.tsx");
  assert.match(file, /cancelPrivateParcel\.useMutation\(\{ networkMode: "always", retry: false \}\)/);
  assert.match(file, /await cancelParcel\.mutateAsync\(\{ requestId, \.\.\.parcelHistoryInput \}\);[\s\S]*?myPrivateParcels\.setData\(parcelHistoryInput,[\s\S]*?status: "cancelled"/);
  assert.match(file, /catch \{\s*if \(!accountScreenActive.current\) return;\s*Alert\.alert\("Parcel cancellation could not be confirmed"[\s\S]*?myPrivateParcels\.invalidate\(parcelHistoryInput, \{ exact: true \}\)/);
  assert.match(file, /parcelToCancel\?\.requestId !== requestId \|\| parcelToCancel\.viewerId !== parcelHistoryInput\.viewerId/);
  assert.match(file, /confirmingCancellation \? \([\s\S]*?onPress=\{\(\) => setParcelToCancel\(null\)\}[\s\S]*?Keep request/);
  assert.match(file, /disabled=\{cancelParcel\.isPending\}\s*onPress=\{\(\) => void cancelPrivateParcel\(parcel.id\)\}[\s\S]*?Confirm cancellation/);
  assert.match(file, /onPress=\{\(\) => setParcelToCancel\(\{ requestId: parcel\.id, viewerId: parcel\.ownerId \}\)\}[\s\S]*?Cancel request/);
});
