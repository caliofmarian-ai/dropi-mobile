import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { TRPCClientError } from "@trpc/client";
import { ActivityIndicator, Alert, Image, Platform, ScrollView, Text, TextInput, TouchableOpacity, View } from "react-native";
import { useIsFocused } from "@react-navigation/native";
import { useRouter } from "expo-router";
import { Image as ExpoImage } from "expo-image";
import { getApiBaseUrl } from "@/constants/oauth";
import { communityOfferPhotoLabel, p2pMediaSource } from "@/lib/p2p-media-url";
import { ParcelSavedAddressPicker } from "@/components/parcel-saved-address-picker";
import { CommunityOfferCalendar } from "@/components/community-offer-calendar";
import { ScreenContainer } from "@/components/screen-container";
import { useColors } from "@/hooks/use-colors";
import { useRefreshOnForeground } from "@/hooks/use-refresh-on-foreground";
import { useDropiAuth } from "@/lib/auth-context";
import {
  finishMarketplaceSubmissionAttempt,
  getMarketplaceSubmissionAttempt,
  newMarketplaceSubmissionAttemptId,
  readMarketplaceSubmissionAttempt,
  replaceMarketplaceSubmissionAttempt,
  restoreMarketplaceSubmissionAttempt,
} from "@/lib/marketplace-submission-attempt";
import { canReuseParcelAddresses, PARCEL_LOCATION_FIELDS, planParcelAddressReuse, selectRecordedParcelPoints, type ParcelAddressDraft, type ParcelAddressField, type ParcelAddresses } from "@/lib/private-parcel-addresses";
import {
  communityOfferExpiryOn,
  communityOfferExpiryRefreshDelay,
  communityOfferHistoryExpiry,
  formatCommunityOfferExpiry,
  isFutureCommunityOfferExpiry,
} from "@/lib/community-offer-expiry";
import { safeGoBack } from "@/lib/safe-back";
import { communityOfferPhotoReadIssue, communityOfferRequirements } from "@/lib/community-offer-readiness";
import { communityOfferConditionLabel, communityOfferFoodFields } from "@/lib/community-offer-visibility";
import { readPrivateParcelDeviceLocation } from "@/lib/private-parcel-location";
import { trpc } from "@/lib/trpc";
import { COMMUNITY_OFFER_CURRENCIES, formatCommunityOfferPrice, formatStoredCommunityOfferPrice, parseCommunityOfferPrice, type CommunityOfferCurrency } from "@/lib/community-offer-pricing";
import {
  getMarketplaceCategoryPolicy,
  MARKETPLACE_CATEGORY_POLICIES,
  MARKETPLACE_ITEM_CONDITIONS,
  MARKETPLACE_LISTING_DECLARATIONS,
  MARKETPLACE_LISTING_POLICY_VERSION,
  MARKETPLACE_MAX_IMAGE_BYTES,
  MARKETPLACE_MAX_LISTING_IMAGES,
  type MarketplaceItemCondition,
} from "@/shared/marketplace-policy";
import { hasVisibleMarketplaceText } from "@/shared/marketplace-visible-text";
import {
  parsePrivateParcelWeightGrams,
  PRIVATE_PARCEL_ADDRESS_MAX_LENGTH,
  PRIVATE_PARCEL_DESCRIPTION_MAX_LENGTH,
  PRIVATE_PARCEL_MAX_WEIGHT_GRAMS,
  type PrivateParcelLocation,
} from "@/shared/private-parcel-policy";

function useHistoryReadOnOpen(
  isFocused: boolean,
  viewerId: number | undefined,
  token: string | null,
  isCurrentSession: (token: string | null) => boolean,
  refetch: (options: { cancelRefetch: boolean }) => Promise<unknown>,
) {
  const [readToken, setReadToken] = useState<string | null>(null);
  useLayoutEffect(() => {
    setReadToken(null);
    if (!isFocused || viewerId === undefined || !token || !isCurrentSession(token)) return;

    let currentOpening = true;
    void refetch({ cancelRefetch: true }).then(() => {
      if (currentOpening && isCurrentSession(token)) setReadToken(token);
    });
    return () => { currentOpening = false; };
  }, [isFocused, isCurrentSession, viewerId, refetch, token]);

  return readToken !== null && readToken === token && isCurrentSession(token);
}

type OfferType = "donation" | "free_transfer" | "fixed_price";
const OFFER_STATUS_LABELS = {
  pending_review: "Pending review",
  approved: "Approved",
  rejected: "Rejected",
  closed: "Closed",
};
const PARCEL_STATUS_LABELS = {
  initiated: "Request initiated",
  cancelled: "Cancelled",
} as const;
type OwnedParcelAddresses = ParcelAddressDraft & { ownerId: number };
type ParcelHistoryAddress = ParcelAddresses & {
  id: number;
  ownerId: number;
  pickupLocation?: PrivateParcelLocation | null;
  deliveryLocation?: PrivateParcelLocation | null;
};
function getParcelRejectionTitle(code: string | undefined): string | null {
  if (code === "BAD_REQUEST") return "Parcel details rejected";
  if (code === "FORBIDDEN" || code === "UNAUTHORIZED") return "Parcel submission denied";
  return null;
}

const P2P_RECEIPT_ACCESS_MESSAGE = "Use the same active Channel 1 customer account to check this receipt. Your saved reference is kept.";
const PARCEL_WEIGHT_GUIDANCE = `Enter 1 to ${PRIVATE_PARCEL_MAX_WEIGHT_GRAMS} grams using digits only.`;
const EMPTY_PARCEL_ADDRESSES: ParcelAddresses = { pickupAddress: "", deliveryAddress: "" };
const PARCEL_ADDRESS_REUSE_OPTIONS = [
  { field: "pickupAddress", label: "Use pickup address" },
  { field: "deliveryAddress", label: "Use delivery address" },
  { field: undefined, label: "Use both addresses" },
] as const;
type SelectedImage = { uri: string; fileName: string; contentType: "image/jpeg" | "image/png" | "image/webp" };
type AttestationKey = "rulesAccepted" | "truthfulListing" | "authorizedToOffer" | "notProhibitedRestricted" | "moderationAcknowledged";

const ATTESTATIONS: { key: AttestationKey; label: string }[] = [
  { key: "rulesAccepted", label: "I have read and accept the Marketplace posting rules." },
  { key: "truthfulListing", label: "The listing information and photos are truthful." },
  { key: "authorizedToOffer", label: "I own this item or I am authorized to offer it." },
  { key: "notProhibitedRestricted", label: "This item is not prohibited or restricted by the applicable Marketplace rules." },
  { key: "moderationAcknowledged", label: "I understand DROPi moderation may reject or remove this listing." },
];

// Existing occasional Community Offer rules from 04-ZIP Anexa 6B §§3.3–3.3.1.
const COMMUNITY_OFFER_POSTING_GUIDANCE = [
  "Use Community Offers for occasional donations, free transfers or fixed-price sales.",
  "Keep offers within the active-offer limit and set an expiry. DROPi reviews offers before publication.",
  "Use accurate descriptions and real photos of items you own or are authorized to offer.",
  "Auctions, price negotiation, speculative sales and recurring commercial activity are prohibited.",
  "Community Offers do not receive paid promotion or delivery priority.",
];

function contentTypeForAsset(asset: any): SelectedImage["contentType"] {
  if (asset?.mimeType === "image/png" || /\.png$/i.test(asset?.fileName || "")) return "image/png";
  if (asset?.mimeType === "image/webp" || /\.webp$/i.test(asset?.fileName || "")) return "image/webp";
  return "image/jpeg";
}

async function imageToBase64(image: SelectedImage): Promise<string> {
  if (Platform.OS !== "web") {
    const FS = require("expo-file-system/legacy");
    return FS.readAsStringAsync(image.uri, { encoding: FS.EncodingType.Base64 });
  }
  const response = await fetch(image.uri);
  if (!response.ok) throw new Error("Cannot read draft photo");
  const blob = await response.blob();
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result || "").split(",")[1] || "");
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

function OfferHistoryPhoto({ url, number }: { url: string; number: number }) {
  const { token } = useDropiAuth();
  const colors = useColors();
  const source = useMemo(() => p2pMediaSource(url, token, getApiBaseUrl()), [url, token]);
  const [failedSource, setFailedSource] = useState<typeof source>(null);
  const label = communityOfferPhotoLabel(number);
  const frame = { width: 120, height: 120, borderRadius: 10 };

  return (
    <View style={{ width: frame.width }}>
      {source && source !== failedSource ? (
        <ExpoImage
          source={source}
          cachePolicy="none"
          accessible
          accessibilityLabel={label}
          contentFit="contain"
          style={frame}
          onError={() => setFailedSource(source)}
        />
      ) : (
        <View style={{ ...frame, backgroundColor: colors.background, alignItems: "center", justifyContent: "center" }}>
          <Text accessibilityLiveRegion="polite" style={{ color: colors.muted }}>Photo unavailable</Text>
          {source && (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={`Retry ${label.toLowerCase()}`}
              onPress={() => setFailedSource(null)}
              style={{ minHeight: 44, justifyContent: "center" }}
            >
              <Text style={{ color: colors.primary, fontWeight: "600" }}>Retry photo</Text>
            </TouchableOpacity>
          )}
        </View>
      )}
      <Text style={{ color: colors.foreground, fontWeight: number === 1 ? "700" : "500", marginTop: 4 }}>{label}</Text>
    </View>
  );
}

function OfferHistoryPhotos({ urls }: { urls: string[] }) {
  const colors = useColors();
  const [expanded, setExpanded] = useState(false);
  const photos = urls.slice(0, expanded ? MARKETPLACE_MAX_LISTING_IMAGES : 1);

  return (
    <View style={{ marginTop: 8 }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
        {photos.map((url, index) => <OfferHistoryPhoto key={`${index}:${url}`} url={url} number={index + 1} />)}
      </View>
      {urls.length > 1 && (
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          onPress={() => setExpanded(!expanded)}
          style={{ minHeight: 44, alignSelf: "flex-start", justifyContent: "center" }}
        >
          <Text style={{ color: colors.primary, fontWeight: "600" }}>
            {expanded ? "Hide additional photos" : "Show additional photos"}
          </Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

function OfferHistoryFoodDeclarations({
  declarations,
  itemCondition,
}: {
  declarations: Parameters<typeof communityOfferFoodFields>[0];
  itemCondition: string | null | undefined;
}) {
  const colors = useColors();
  const [expanded, setExpanded] = useState(false);

  return (
    <View className="mt-2">
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        onPress={() => setExpanded(!expanded)}
        className="min-h-11 justify-center"
      >
        <Text style={{ color: colors.primary, fontWeight: "600" }}>
          {expanded ? "Hide saved food declarations" : "View saved food declarations"}
        </Text>
      </TouchableOpacity>
      {expanded && (
        <View className="gap-2">
          {communityOfferFoodFields(declarations, itemCondition).map(({ label, value }) => (
            <View key={label}>
              <Text className="text-sm font-semibold text-foreground">{label}</Text>
              <Text className="text-sm text-foreground">{value || "Not provided"}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

export default function P2pScreen() {
  const { user } = useDropiAuth();
  const customer = user?.dropiRole === "customer" ? user : null;
  return <P2pAccountScreen key={customer?.id ?? "signed-out"} user={customer} />;
}

function P2pAccountScreen({ user }: { user: ReturnType<typeof useDropiAuth>["user"] }) {
  const { token, isDemo, isPhantom, isCurrentSession } = useDropiAuth();
  const isFocused = useIsFocused();
  const canUseSavedAddresses = !!token && !isDemo && !isPhantom;
  const canAttachParcelLocation = canUseSavedAddresses && Platform.OS !== "web";
  const colors = useColors();
  const router = useRouter();
  const utils = trpc.useUtils();
  const zone = user?.zone?.trim() || "";
  const hasOperatingZone = hasVisibleMarketplaceText(zone);

  const [offerType, setOfferType] = useState<OfferType>("donation");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [fixedPrice, setFixedPrice] = useState("");
  const [expiryDate, setExpiryDate] = useState<Date | null>(null);
  const [showExpiryCalendar, setShowExpiryCalendar] = useState(false);
  const [expiryClock, setExpiryClock] = useState(() => new Date());
  const accountScreenActive = useRef(false);
  const offerSubmission = useRef(false);
  const offerCloseInFlight = useRef(false);
  const [offerToClose, setOfferToClose] = useState<{ listingId: number; viewerId: number } | null>(null);
  const [isSubmittingOffer, setIsSubmittingOffer] = useState(false);
  const [isCheckingOfferSubmission, setIsCheckingOfferSubmission] = useState(false);
  const [canCheckOfferSubmission, setCanCheckOfferSubmission] = useState(false);
  const [recoveredOffer, setRecoveredOffer] = useState<{ listingId: number; token: string | null } | null>(null);
  const [viewedOffer, setViewedOffer] = useState<{
    listingId: number;
    token: string | null;
    returnToSearch: boolean;
  } | null>(null);
  const [offerHistorySearch, setOfferHistorySearch] = useState("");
  const [category, setCategory] = useState("");
  const [priceCurrency, setPriceCurrency] = useState<CommunityOfferCurrency>();
  const [pendingPriceCurrency, setPendingPriceCurrency] = useState<CommunityOfferCurrency>();
  const [itemCondition, setItemCondition] = useState<MarketplaceItemCondition | null>(null);
  const [selectedImages, setSelectedImages] = useState<SelectedImage[]>([]);
  const photoPickerInFlight = useRef(false);
  const [isPickingPhoto, setIsPickingPhoto] = useState(false);
  const offerDraftLocked = isSubmittingOffer || isCheckingOfferSubmission;
  const photoControlsDisabled = isPickingPhoto || offerDraftLocked;
  const [ingredients, setIngredients] = useState("");
  const [allergens, setAllergens] = useState("");
  const [storageInstructions, setStorageInstructions] = useState("");
  const [useByDate, setUseByDate] = useState("");
  const [showPostingRules, setShowPostingRules] = useState(false);
  const [attestation, setAttestation] = useState<Record<AttestationKey, boolean>>({
    rulesAccepted: false,
    truthfulListing: false,
    authorizedToOffer: false,
    notProhibitedRestricted: false,
    moderationAcknowledged: false,
  });

  const [parcelAddresses, setParcelAddresses] = useState<OwnedParcelAddresses | null>(null);
  const parcelDraft: ParcelAddressDraft = parcelAddresses && parcelAddresses.ownerId === user?.id
    ? parcelAddresses
    : EMPTY_PARCEL_ADDRESSES;
  const { pickupAddress, deliveryAddress } = parcelDraft;
  const parcelLocationRequest = useRef<{ controller: AbortController; field: ParcelAddressField } | null>(null);
  const [capturingLocation, setCapturingLocation] = useState<ParcelAddressField | null>(null);
  const [locationFeedback, setLocationFeedback] = useState<Partial<Record<ParcelAddressField, {
    message: string;
    addressEdited?: boolean;
  }>>>({});
  const [devicePointReplacement, setDevicePointReplacement] = useState<{
    field: ParcelAddressField;
    address: string;
    point: PrivateParcelLocation;
  } | null>(null);
  const [packageDescription, setPackageDescription] = useState("");
  const pickupAddressTooLong = pickupAddress.trim().length > PRIVATE_PARCEL_ADDRESS_MAX_LENGTH;
  const deliveryAddressTooLong = deliveryAddress.trim().length > PRIVATE_PARCEL_ADDRESS_MAX_LENGTH;
  const parcelDescriptionTooLong = packageDescription.trim().length > PRIVATE_PARCEL_DESCRIPTION_MAX_LENGTH;
  const parcelTextTooLong = pickupAddressTooLong || deliveryAddressTooLong || parcelDescriptionTooLong;
  const [weightGrams, setWeightGrams] = useState("");
  const parcelWeight = parsePrivateParcelWeightGrams(weightGrams);
  const parcelWeightMissing = weightGrams.trim().length === 0;
  const hasInvalidParcelWeight = !parcelWeightMissing && parcelWeight === undefined;
  const missingParcelTextFields = [
    !hasOperatingZone && "operating zone",
    !hasVisibleMarketplaceText(pickupAddress) && "pickup address",
    !hasVisibleMarketplaceText(deliveryAddress) && "delivery address",
    !hasVisibleMarketplaceText(packageDescription) && "package description",
  ].filter(Boolean);
  const missingParcelFields = parcelWeightMissing ? [...missingParcelTextFields, "weight"] : missingParcelTextFields;
  const [addressReplacement, setAddressReplacement] = useState<{ requestId: number; field?: ParcelAddressField; withLocation: boolean; pointChange?: "replace" | "remove" } | null>(null);
  const [expandedParcelId, setExpandedParcelId] = useState<number | null>(null);
  const [parcelHistorySearch, setParcelHistorySearch] = useState("");
  const [selectedParcelReceipt, setSelectedParcelReceipt] = useState<{
    requestId: number;
    requestUid: string;
    token: string | null;
  } | null>(null);
  const [lastParcelSubmission, setLastParcelSubmission] = useState<{
    requestId: number;
    requestUid: string;
    token: string | null;
  } | null>(null);
  const [unconfirmedParcel, setUnconfirmedParcel] = useState<{ attemptId: string; token: string | null } | null>(null);
  const [checkingParcelReceipt, setCheckingParcelReceipt] = useState(false);
  const parcelReceiptInFlight = useRef(false);
  const parcelAttemptKey = user && canUseSavedAddresses ? `@dropi_private_parcel_submission_v1:${user.id}` : null;
  const [storedParcelCheckToken, setStoredParcelCheckToken] = useState<string | null>(null);
  const parcelAttemptRevision = useRef(0);
  const canCheckParcelReceipt = parcelAttemptKey !== null && isCurrentSession(token)
    && (unconfirmedParcel?.token === token || storedParcelCheckToken === token);
  useEffect(() => {
    if (!parcelAttemptKey || !token) return;
    let active = true;
    const revision = parcelAttemptRevision.current;
    const showCheck = (available: boolean) => {
      if (active && revision === parcelAttemptRevision.current && isCurrentSession(token)) {
        setStoredParcelCheckToken(available ? token : null);
      }
    };
    void readMarketplaceSubmissionAttempt(parcelAttemptKey).then(
      (attemptId) => showCheck(attemptId !== null),
      () => showCheck(true),
    );
    return () => { active = false; };
  }, [isCurrentSession, parcelAttemptKey, token]);
  const [parcelToCancel, setParcelToCancel] = useState<{ requestId: number; requestUid: string; viewerId: number } | null>(null);
  const screenScroll = useRef<ScrollView>(null);
  const pickupAddressInput = useRef<TextInput>(null);
  const deliveryAddressInput = useRef<TextInput>(null);
  const parcelFormTop = useRef(0);
  const parcelHistoryTop = useRef(0);
  const offerHistoryTop = useRef(0);

  const offerHistoryInput = user ? { viewerId: user.id } : undefined;
  const offerAttemptKey = user && canUseSavedAddresses ? `@dropi_community_offer_submission_v1:${user.id}` : null;
  useEffect(() => {
    if (!offerAttemptKey) return;
    let cancelled = false;
    const showCheck = (available: boolean) => {
      if (!cancelled && !offerSubmission.current && isCurrentSession(token)) {
        setCanCheckOfferSubmission(available);
      }
    };
    void readMarketplaceSubmissionAttempt(offerAttemptKey).then(
      (attemptId) => showCheck(attemptId !== null),
      () => showCheck(true),
    );
    return () => { cancelled = true; };
  }, [isCurrentSession, offerAttemptKey, token]);
  const offersQuery = trpc.p2p.myCommunityOffers.useQuery(offerHistoryInput, {
    enabled: isFocused && token !== null && offerHistoryInput !== undefined,
    staleTime: 0,
    networkMode: "always",
    retry: false,
  });
  const { refetch: refetchOfferHistory } = offersQuery;
  const offerHistoryReadOnOpen = useHistoryReadOnOpen(
    isFocused, offerHistoryInput?.viewerId, token, isCurrentSession, refetchOfferHistory,
  );
  const refreshOfferHistory = useCallback(() => {
    setOfferToClose(null);
    setExpiryClock(new Date());
    void refetchOfferHistory({ cancelRefetch: false });
  }, [refetchOfferHistory]);
  useRefreshOnForeground(token !== null && offerHistoryInput !== undefined, refreshOfferHistory);
  const parcelHistoryInput = user ? { viewerId: user.id, includeLocations: canAttachParcelLocation } : undefined;
  const parcelsQuery = trpc.p2p.myPrivateParcels.useQuery(parcelHistoryInput, {
    enabled: isFocused && token !== null && parcelHistoryInput !== undefined,
    staleTime: 0,
    networkMode: "always",
    retry: false,
  });
  const { refetch: refetchPrivateParcels } = parcelsQuery;
  const parcelHistoryReadOnOpen = useHistoryReadOnOpen(
    isFocused, parcelHistoryInput?.viewerId, token, isCurrentSession, refetchPrivateParcels,
  );
  const refreshPrivateParcels = useCallback(() => {
    void refetchPrivateParcels({ cancelRefetch: false });
  }, [refetchPrivateParcels]);
  useRefreshOnForeground(token !== null && parcelHistoryInput !== undefined, refreshPrivateParcels);
  const parcelHistoryUnavailable = token === null || parcelsQuery.isPaused || (parcelHistoryReadOnOpen && parcelsQuery.isError);
  const parcelHistoryChecking = !parcelHistoryReadOnOpen || parcelsQuery.isPending || parcelsQuery.isFetching;
  const parcelHistoryReady = isFocused && parcelsQuery.isSuccess && !parcelHistoryUnavailable && !parcelHistoryChecking;
  const ownParcels = parcelHistoryReady ? parcelsQuery.data.filter((parcel) => parcel.ownerId === user?.id) : [];
  // Keep the search mounted while a fresh read temporarily hides the parcel cards.
  const showParcelSearch = token !== null && isCurrentSession(token) && (
    !!parcelHistorySearch || !!parcelsQuery.data?.some(({ ownerId }) => ownerId === user?.id)
  );
  const parcelReference = parcelHistorySearch.trim().toUpperCase();
  const viewedParcelReceipt = selectedParcelReceipt && isCurrentSession(selectedParcelReceipt.token)
    ? selectedParcelReceipt
    : null;
  const visibleParcels = viewedParcelReceipt
    ? ownParcels.filter((parcel) => parcel.id === viewedParcelReceipt.requestId && parcel.requestUid === viewedParcelReceipt.requestUid)
    : parcelReference
      ? ownParcels.filter((parcel) => parcel.requestUid?.toUpperCase().includes(parcelReference))
      : ownParcels;
  const recentParcel = lastParcelSubmission && isCurrentSession(lastParcelSubmission.token) ? lastParcelSubmission : null;

  useEffect(() => {
    if (parcelHistoryReady) return;
    setParcelToCancel(null);
    setAddressReplacement(null);
  }, [parcelHistoryReady]);

  useEffect(() => {
    if (!isFocused) setExpandedParcelId(null);
  }, [isFocused]);

  const createOffer = trpc.p2p.createCommunityOfferWithReceipt.useMutation({ networkMode: "always", retry: false });
  const closeOffer = trpc.p2p.closeCommunityOffer.useMutation({ networkMode: "always", retry: false });
  const createParcel = trpc.p2p.createPrivateParcelWithReference.useMutation({
    networkMode: "always",
    retry: false,
    onMutate: async ({ attemptId }) => {
      if (!parcelAttemptKey) return;
      const previousAttempt = await replaceMarketplaceSubmissionAttempt(parcelAttemptKey, attemptId).catch(() => undefined);
      if (!accountScreenActive.current || !isCurrentSession(token)) {
        if (previousAttempt !== undefined) {
          await restoreMarketplaceSubmissionAttempt(parcelAttemptKey, attemptId, previousAttempt).catch(() => undefined);
        }
        throw new Error("Parcel submission session changed");
      }
      return previousAttempt;
    },
    onError: async (error, { attemptId }, previousAttempt) => {
      const code = error instanceof TRPCClientError ? error.data?.code : undefined;
      if (!parcelAttemptKey || previousAttempt === undefined || !getParcelRejectionTitle(code)) return;

      await restoreMarketplaceSubmissionAttempt(parcelAttemptKey, attemptId, previousAttempt).catch(() => undefined);
      const stored = await readMarketplaceSubmissionAttempt(parcelAttemptKey).catch(() => undefined);
      if (accountScreenActive.current && isCurrentSession(token) && stored !== undefined) {
        setStoredParcelCheckToken(stored ? token : null);
      }
    },
  });
  const parcelSubmitBusy = createParcel.isPending || checkingParcelReceipt || capturingLocation !== null;
  const parcelSubmitDisabled = parcelSubmitBusy || missingParcelFields.length > 0 || hasInvalidParcelWeight || parcelTextTooLong;
  const cancelParcel = trpc.p2p.cancelPrivateParcel.useMutation({ networkMode: "always", retry: false });
  const parcelSubmissionInFlight = useRef(false);
  const parcelSubmissionAttempts = useMemo(() => new Map<string, string>(), [token]);
  const parcelCancellationInFlight = useRef(false);
  const [cancellingParcelId, setCancellingParcelId] = useState<number | null>(null);
  function changeParcelHistorySearch(value: string) {
    if (parcelCancellationInFlight.current) return;
    setParcelToCancel(null);
    setAddressReplacement(null);
    setExpandedParcelId(null);
    setSelectedParcelReceipt(null);
    setParcelHistorySearch(value);
  }

  function parcelHistoryAction(receipt?: { requestId: number; requestUid: string }) {
    return {
      text: receipt ? "View this request" : "View private parcels",
      onPress: () => {
        if (!accountScreenActive.current || !isCurrentSession(token) || parcelCancellationInFlight.current) return;
        changeParcelHistorySearch(receipt?.requestUid ?? "");
        if (receipt) {
          setSelectedParcelReceipt({ ...receipt, token });
          refreshPrivateParcels();
        }
        screenScroll.current?.scrollTo({ y: parcelHistoryTop.current, animated: true });
      },
    };
  }
  const isFood = category === "Food & Groceries";
  const price = offerType === "fixed_price" ? parseCommunityOfferPrice(fixedPrice) : undefined;
  const currency = offerType === "fixed_price" ? priceCurrency : undefined;
  const hasFutureExpiry = isFutureCommunityOfferExpiry(expiryDate, expiryClock);
  const expiryLabel = expiryDate ? formatCommunityOfferExpiry(expiryDate) : null;
  const offerDraft = {
    title, description, zone, category, itemCondition, photoCount: selectedImages.length, attestation,
    expiresAt: expiryDate, offerType, price, currency, pendingPriceCurrency,
    ingredients, allergens, storageInstructions, useByDate,
  };
  const offerRequirements = communityOfferRequirements(offerDraft, expiryClock);
  const offerSubmitDisabled = !offerAttemptKey || photoControlsDisabled || offerRequirements.length > 0;
  const offerHistoryUnavailable = token === null || offersQuery.isPaused || (offerHistoryReadOnOpen && offersQuery.isError);
  const offerHistoryChecking = !offerHistoryReadOnOpen || offersQuery.isPending || offersQuery.isFetching;
  const offerHistoryReady = isFocused && offersQuery.isSuccess && !offerHistoryUnavailable && !offerHistoryChecking;
  const offerHistory = offerHistoryReady ? offersQuery.data : [];
  useEffect(() => {
    if (!offerHistoryReady) setOfferToClose(null);
  }, [offerHistoryReady]);
  const recoveredListingId = recoveredOffer && isCurrentSession(recoveredOffer.token) ? recoveredOffer.listingId : null;
  const ownOffers = offerHistory.filter((offer) => offer.ownerId === user?.id).map((offer) => ({
    offer,
    canClose: offer.status === "pending_review" || offer.status === "approved",
    expiry: communityOfferHistoryExpiry(offer.expiresAt, expiryClock),
    submittedAt: offer.createdAt ? new Date(offer.createdAt) : null,
    decisionAt: offer.moderatedAt && (offer.status === "approved" || offer.status === "rejected")
      ? new Date(offer.moderatedAt)
      : null,
    attestedAt: offer.attestedAt ? new Date(offer.attestedAt) : null,
  }));
  const viewedOfferId = viewedOffer && isCurrentSession(viewedOffer.token) ? viewedOffer.listingId : null;
  // Keep the search mounted while a fresh read temporarily hides the offer cards.
  const showOfferSearch = viewedOfferId === null && (
    !!offerHistorySearch || !!offersQuery.data?.some(({ ownerId }) => ownerId === user?.id)
  );
  const offerSearch = offerHistorySearch.trim().toLowerCase();
  const offerReference = /^(?:offer\s+)?#?(\d+)$/.exec(offerSearch)?.[1];
  const visibleOffers = viewedOfferId !== null
    ? ownOffers.filter(({ offer }) => offer.id === viewedOfferId)
    : offerSearch
      ? ownOffers.filter(({ offer }) => offerReference !== undefined
        ? String(offer.id) === offerReference
        : offer.title.toLowerCase().includes(offerSearch))
      : ownOffers;
  const nextOfferExpiry = ownOffers.reduce(
    (earliest, { canClose, expiry }) =>
      canClose && expiry && !expiry.expired ? Math.min(earliest, expiry.date.getTime()) : earliest,
    hasFutureExpiry ? expiryDate.getTime() : Infinity,
  );
  const todayExpiry = communityOfferExpiryOn(expiryClock);
  const nextExpiry = showExpiryCalendar && isFutureCommunityOfferExpiry(todayExpiry, expiryClock)
    ? Math.min(nextOfferExpiry, todayExpiry.getTime())
    : nextOfferExpiry;
  const watchExpiry = showExpiryCalendar || Number.isFinite(nextOfferExpiry);

  useLayoutEffect(() => {
    accountScreenActive.current = true;
    return () => { accountScreenActive.current = false; };
  }, []);

  useEffect(() => {
    return () => parcelLocationRequest.current?.controller.abort();
  }, [token]);

  useLayoutEffect(() => {
    setDevicePointReplacement(null);
    if (!isFocused) parcelLocationRequest.current?.controller.abort();
  }, [isFocused, token]);

  useEffect(() => {
    if (watchExpiry) setExpiryClock(new Date());
  }, [watchExpiry]);

  useEffect(() => {
    if (!watchExpiry) return;

    const timer = setTimeout(() => setExpiryClock(new Date()), communityOfferExpiryRefreshDelay(nextExpiry, Date.now()));
    return () => clearTimeout(timer);
  }, [expiryClock, nextExpiry, watchExpiry]);

  async function closeCommunityOffer(listingId: number) {
    const isCurrent = () => accountScreenActive.current && isCurrentSession(token);
    if (!offerHistoryInput || !isCurrent() || !offerHistoryReady || offerCloseInFlight.current
      || offerToClose?.listingId !== listingId || offerToClose.viewerId !== offerHistoryInput.viewerId
      || !ownOffers.some(({ offer, canClose }) => offer.id === listingId && canClose)) return;
    offerCloseInFlight.current = true;
    setOfferToClose(null);
    let rereadHistory = false;
    try {
      await closeOffer.mutateAsync({ listingId, viewerId: offerHistoryInput.viewerId });
      if (!isCurrent()) return;
      utils.p2p.myCommunityOffers.setData(offerHistoryInput, (offers) =>
        offers?.map((offer) =>
          offer.id === listingId && offer.ownerId === offerHistoryInput.viewerId
            ? { ...offer, status: "closed" }
            : offer,
        ),
      );
      void utils.p2p.publicCommunityOffers.invalidate();
    } catch (error) {
      if (!isCurrent()) return;
      const code = error instanceof TRPCClientError ? error.data?.code : undefined;
      if (code === "CONFLICT") {
        return Alert.alert("Offer status changed", `Check the refreshed status of offer #${listingId} in My community offers.`);
      }
      if (code === "NOT_FOUND") {
        return Alert.alert("Offer unavailable", `Offer #${listingId} is unavailable in your history.`);
      }
      if (code === "FORBIDDEN" || code === "UNAUTHORIZED") {
        return Alert.alert("Offer closure denied", `The current session cannot close offer #${listingId}.`);
      }
      if (!code || code === "INTERNAL_SERVER_ERROR" || code === "TIMEOUT" || code === "SERVICE_UNAVAILABLE") {
        rereadHistory = true;
        const history = await refetchOfferHistory({ cancelRefetch: true }).catch(() => undefined);
        if (!isCurrent()) return;
        if (history?.isSuccess && !history.isPaused && history.data?.some((offer) =>
          offer.id === listingId && offer.ownerId === offerHistoryInput.viewerId && offer.status === "closed",
        )) {
          void utils.p2p.publicCommunityOffers.invalidate();
          return Alert.alert("Offer closed", `My community offers confirms the closure of offer #${listingId}.`);
        }
      }
      Alert.alert("Offer closure could not be confirmed", `Check the status of offer #${listingId} in My community offers before trying again.`);
    } finally {
      if (isCurrent() && !rereadHistory) void utils.p2p.myCommunityOffers.invalidate(offerHistoryInput);
      offerCloseInFlight.current = false;
    }
  }

  function editOfferDraft(change: () => void) {
    if (!offerSubmission.current) change();
  }

  function selectPriceCurrency(next: CommunityOfferCurrency) {
    if (offerSubmission.current) return;
    if (currency && price !== undefined && next !== currency) {
      setPendingPriceCurrency(next);
      return;
    }
    setPendingPriceCurrency(undefined);
    setPriceCurrency(next);
  }

  async function addPhoto(source: "gallery" | "camera") {
    if (photoPickerInFlight.current || offerSubmission.current) return;
    if (selectedImages.length >= MARKETPLACE_MAX_LISTING_IMAGES) {
      return Alert.alert("Photo limit", `You can attach up to ${MARKETPLACE_MAX_LISTING_IMAGES} photos.`);
    }
    const isCurrentDraft = () => accountScreenActive.current && (token === null || isCurrentSession(token));
    photoPickerInFlight.current = true;
    setIsPickingPhoto(true);
    try {
      const ImagePicker = require("expo-image-picker");
      if (Platform.OS !== "web") {
        const permission = source === "camera"
          ? await ImagePicker.requestCameraPermissionsAsync()
          : await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!isCurrentDraft()) return;
        if (permission.status !== "granted") return Alert.alert("Permission required", `Allow ${source === "camera" ? "camera" : "photo library"} access to attach item evidence.`);
      }
      const result = source === "camera"
        ? await ImagePicker.launchCameraAsync({ quality: 0.7, allowsEditing: false })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.7, allowsEditing: false });
      const asset = !result.canceled ? result.assets?.[0] : null;
      if (!isCurrentDraft() || !asset?.uri) return;
      setSelectedImages((current) => [...current, {
        uri: asset.uri,
        fileName: asset.fileName || `listing_${Date.now()}.jpg`,
        contentType: contentTypeForAsset(asset),
      }]);
    } catch (error) {
      if (!isCurrentDraft()) return;
      Alert.alert("Photo could not be added", error instanceof Error ? error.message : "Image selection failed.");
    } finally {
      photoPickerInFlight.current = false;
      if (accountScreenActive.current) setIsPickingPhoto(false);
    }
  }

  function makePrimaryPhoto(image: SelectedImage) {
    if (photoPickerInFlight.current || offerSubmission.current) return;
    setSelectedImages((current) => current.includes(image)
      ? [image, ...current.filter((photo) => photo !== image)]
      : current);
  }

  function removePhoto(image: SelectedImage) {
    if (photoPickerInFlight.current || offerSubmission.current) return;
    setSelectedImages((current) => current.filter((photo) => photo !== image));
  }

  function resetOfferForm() {
    setTitle(""); setDescription(""); setFixedPrice(""); setExpiryDate(null); setOfferType("donation");
    setShowExpiryCalendar(false);
    setShowPostingRules(false);
    setCategory(""); setItemCondition(null); setSelectedImages([]);
    setPriceCurrency(undefined);
    setPendingPriceCurrency(undefined);
    setIngredients(""); setAllergens(""); setStorageInstructions(""); setUseByDate("");
    setAttestation({ rulesAccepted: false, truthfulListing: false, authorizedToOffer: false, notProhibitedRestricted: false, moderationAcknowledged: false });
  }

  function offerHistoryAction(listingId: number, returnToSearch = false) {
    return {
      text: "View this offer",
      onPress: () => {
        if (!accountScreenActive.current || !isCurrentSession(token)) return;
        setViewedOffer({ listingId, token, returnToSearch });
        refreshOfferHistory();
        screenScroll.current?.scrollTo({ y: offerHistoryTop.current, animated: true });
      },
    };
  }

  function changeOfferHistorySearch(value: string) {
    setOfferToClose(null);
    setOfferHistorySearch(value);
  }

  function showAllOffers() {
    setViewedOffer(null);
    changeOfferHistorySearch("");
  }

  async function checkPreviousOfferSubmission() {
    if (!offerAttemptKey || !offerHistoryInput || offerSubmission.current || !accountScreenActive.current || !isCurrentSession(token)) return;
    const isCurrent = () => accountScreenActive.current && isCurrentSession(token);
    offerSubmission.current = true;
    setIsCheckingOfferSubmission(true);
    try {
      const attemptId = await readMarketplaceSubmissionAttempt(offerAttemptKey);
      if (!isCurrent()) return;
      if (attemptId === null) {
        setCanCheckOfferSubmission(false);
        return Alert.alert("No submission to check", "There is no saved attempt for this account on this device.");
      }
      const saved = await utils.p2p.myCommunityOfferSubmissionReceipt.fetch({
        viewerId: offerHistoryInput.viewerId,
        attemptId,
      }, { staleTime: 0, retry: false, networkMode: "always" });
      if (!isCurrent()) return;
      if (!saved) {
        return Alert.alert("No submission confirmed yet", "You can retry with the same draft. If DROPi already saved it, the retry will find the existing offer.");
      }
      setRecoveredOffer({ listingId: saved.listingId, token });
      void utils.p2p.myCommunityOffers.invalidate(offerHistoryInput);
      Alert.alert("Previous submission found", `Offer #${saved.listingId}: ${OFFER_STATUS_LABELS[saved.status]}.`, [
        { text: "OK" },
        offerHistoryAction(saved.listingId),
      ]);
    } catch (error) {
      if (!isCurrent()) return;
      const code = error instanceof TRPCClientError ? error.data?.code : undefined;
      if (code === "FORBIDDEN" || code === "UNAUTHORIZED") {
        return Alert.alert("Receipt check denied", P2P_RECEIPT_ACCESS_MESSAGE);
      }
      Alert.alert("Submission check unavailable", "Try Check previous submission again.");
    } finally {
      offerSubmission.current = false;
      setIsCheckingOfferSubmission(false);
    }
  }

  async function submitOffer() {
    if (!offerAttemptKey || !offerHistoryInput || !accountScreenActive.current || !isCurrentSession(token)
      || offerSubmission.current || photoPickerInFlight.current) return;
    const isCurrent = () => accountScreenActive.current && isCurrentSession(token);
    const now = new Date();
    const expiresAt = expiryDate;
    const requirements = communityOfferRequirements(offerDraft, now);
    if (requirements.length > 0 || !itemCondition || !isFutureCommunityOfferExpiry(expiresAt, now)) {
      setExpiryClock(now);
      return Alert.alert("Before submitting", requirements.join("\n"));
    }
    // Lock synchronously because a second tap may arrive before React renders the busy state.
    offerSubmission.current = true;
    setIsSubmittingOffer(true);
    setShowExpiryCalendar(false);
    let requestStarted = false;
    try {
      const images: (Omit<SelectedImage, "uri"> & { fileBase64: string })[] = [];
      for (const [index, image] of selectedImages.entries()) {
        const fileBase64 = await imageToBase64(image).catch(() => "");
        if (!isCurrent()) return;
        const issue = communityOfferPhotoReadIssue(fileBase64, index + 1);
        if (issue) return Alert.alert("Check item photos", `${issue} Your draft has been kept.`);
        images.push({ fileBase64, contentType: image.contentType, fileName: image.fileName });
      }
      if (!isFutureCommunityOfferExpiry(expiresAt, new Date())) {
        setExpiryClock(new Date());
        return Alert.alert("Offer expiry passed", "Choose a new expiry date before submitting.");
      }
      const attemptId = await getMarketplaceSubmissionAttempt(offerAttemptKey);
      if (!isCurrent()) return;
      setCanCheckOfferSubmission(true);
      if (!isFutureCommunityOfferExpiry(expiresAt, new Date())) {
        setExpiryClock(new Date());
        return Alert.alert("Offer expiry passed", "Choose a new expiry date before submitting.");
      }
      requestStarted = true;
      const savedOffer = await createOffer.mutateAsync({
        viewerId: offerHistoryInput.viewerId,
        attemptId,
        title: title.trim(),
        description: description.trim() || undefined,
        offerType,
        currency,
        fixedPrice: price,
        expiresAt,
        zone,
        category,
        itemCondition,
        images,
        foodSafety: isFood ? {
          ingredients: ingredients.trim(),
          allergens: allergens.trim(),
          storageInstructions: storageInstructions.trim(),
          useByDate: itemCondition === "prepared" ? useByDate.trim() : undefined,
        } : undefined,
        policyVersion: MARKETPLACE_LISTING_POLICY_VERSION,
        attestation: {
          rulesAccepted: true,
          truthfulListing: true,
          authorizedToOffer: true,
          notProhibitedRestricted: true,
          moderationAcknowledged: true,
        },
      });
      const savedPrice = savedOffer.savedPrice
        ? formatStoredCommunityOfferPrice(savedOffer.savedPrice.amount, savedOffer.savedPrice.currency)
        : undefined;
      const confirmation = "The item, photos and declarations are now available to moderation. The offer is not public until approved.";
      const cleared = await finishMarketplaceSubmissionAttempt(offerAttemptKey, attemptId).then(() => true, () => false);
      if (!isCurrent()) return;
      setCanCheckOfferSubmission(!cleared);
      if (!savedOffer.recovered) resetOfferForm();
      void utils.p2p.myCommunityOffers.invalidate(offerHistoryInput);
      if (savedOffer.recovered) {
        setRecoveredOffer({ listingId: savedOffer.listingId, token });
        return Alert.alert("Previous submission found", `Offer #${savedOffer.listingId}: ${OFFER_STATUS_LABELS[savedOffer.status]}. Your current draft is still here.`, [
          { text: "OK" },
          offerHistoryAction(savedOffer.listingId),
        ]);
      }
      setRecoveredOffer(null);
      Alert.alert("Submitted for moderation", `Offer #${savedOffer.listingId}. ${savedPrice ? `Saved price is ${savedPrice}. ` : ""}${confirmation}`, [
        { text: "OK" },
        offerHistoryAction(savedOffer.listingId),
      ]);
    } catch (error) {
      if (!isCurrent()) return;
      setExpiryClock(new Date());
      const code = error instanceof TRPCClientError ? error.data?.code : undefined;
      if (!requestStarted) {
        return Alert.alert("Offer could not be prepared", "Your draft has been kept. Try submitting it again.");
      }
      if (error instanceof TRPCClientError) {
        if (code === "BAD_REQUEST") {
          return Alert.alert("Offer details rejected", `${error.message}\n\nYour draft has been kept.`);
        }
        if (code === "FORBIDDEN" || code === "UNAUTHORIZED") {
          return Alert.alert("Offer submission denied", `${error.message}\n\nYour draft has been kept.`);
        }
        if (code === "CONFLICT") {
          return Alert.alert("Active offer limit reached", `${error.message}\n\nYour draft has been kept.`, [
            { text: "OK" },
            { text: "View my offers", onPress: () => {
              if (!isCurrent()) return;
              showAllOffers();
              refreshOfferHistory();
              screenScroll.current?.scrollTo({ y: offerHistoryTop.current, animated: true });
            } },
          ]);
        }
      }
      Alert.alert("Submission not confirmed", "Check whether DROPi saved this offer before sending different details. You can also retry with the same draft.", [
        { text: "OK" },
        { text: "Check previous submission", onPress: () => void checkPreviousOfferSubmission() },
      ]);
    } finally {
      offerSubmission.current = false;
      setIsSubmittingOffer(false);
    }
  }

  function stopParcelLocation(field?: ParcelAddressField, keepAddressEditNotice = false) {
    const active = parcelLocationRequest.current;
    if (active && (!field || active.field === field)) {
      parcelLocationRequest.current = null;
      active.controller.abort();
      setCapturingLocation(null);
    }
    setLocationFeedback((current) => {
      if (!field) return {};
      const feedback = current[field];
      if (!feedback || (keepAddressEditNotice && feedback.addressEdited)) return current;
      return { ...current, [field]: undefined };
    });
    setDevicePointReplacement(null);
  }

  async function attachParcelLocation(field: ParcelAddressField, address: string, previousPoint?: PrivateParcelLocation) {
    if (!user || !canAttachParcelLocation || !isCurrentSession(token) || !accountScreenActive.current
      || !isFocused || parcelLocationRequest.current || parcelSubmissionInFlight.current || !hasVisibleMarketplaceText(address)) return;

    setAddressReplacement(null);
    setDevicePointReplacement(null);
    const controller = new AbortController();
    parcelLocationRequest.current = { controller, field };
    setCapturingLocation(field);
    setLocationFeedback((current) => ({ ...current, [field]: undefined }));
    const isCurrent = () => !controller.signal.aborted && accountScreenActive.current && isCurrentSession(token)
      && parcelLocationRequest.current?.controller === controller;
    try {
      const location = await readPrivateParcelDeviceLocation(controller.signal);
      if (!location || !isCurrent() || parcelSubmissionInFlight.current) return;
      setParcelAddresses((current) => {
        if (current?.ownerId !== user.id || current[field] !== address) return current;
        const key = PARCEL_LOCATION_FIELDS[field];
        if (current[key] !== previousPoint) return current;
        return { ...current, [key]: location };
      });
    } catch (error) {
      if (isCurrent()) {
        setLocationFeedback((current) => ({
          ...current,
          [field]: { message: error instanceof Error ? error.message : "Current location is unavailable." },
        }));
      }
    } finally {
      if (parcelLocationRequest.current?.controller === controller) {
        parcelLocationRequest.current = null;
        if (accountScreenActive.current) setCapturingLocation(null);
      }
    }
  }

  function removeParcelLocation(field: ParcelAddressField) {
    if (!user || parcelSubmissionInFlight.current) return;
    setAddressReplacement(null);
    stopParcelLocation(field);
    setParcelAddresses((current) => current?.ownerId === user.id
      ? { ...current, [PARCEL_LOCATION_FIELDS[field]]: undefined }
      : current);
  }

  function editParcelAddress(
    field: ParcelAddressField,
    value: string,
    savedAddress?: { location?: PrivateParcelLocation },
  ) {
    if (!user || parcelSubmissionInFlight.current) return;
    const pointKey = PARCEL_LOCATION_FIELDS[field];
    const changedByTyping = !savedAddress && parcelDraft[field].trim() !== value.trim();
    setAddressReplacement(null);
    stopParcelLocation(field, !savedAddress);
    if (changedByTyping && canAttachParcelLocation && parcelDraft[pointKey]) {
      setLocationFeedback((current) => ({
        ...current,
        [field]: {
          message: "The GPS point was removed because you edited this address. Attach it again if you are at the new address.",
          addressEdited: true,
        },
      }));
    }
    setParcelAddresses((current) => {
      const draft: ParcelAddressDraft = current?.ownerId === user.id ? current : EMPTY_PARCEL_ADDRESSES;
      const unchangedPoint = draft[field].trim() === value.trim() ? draft[pointKey] : undefined;
      const location = savedAddress ? savedAddress.location : unchangedPoint;
      return {
        ...draft,
        ownerId: user.id,
        [field]: value,
        [pointKey]: canAttachParcelLocation ? location : undefined,
      };
    });
  }

  function getReusableParcelPoints(parcel: ParcelHistoryAddress, field?: ParcelAddressField) {
    return canAttachParcelLocation ? selectRecordedParcelPoints(parcel, field) : undefined;
  }

  function reuseParcelAddresses(parcel: ParcelHistoryAddress, field?: ParcelAddressField, confirmed = false, withLocation = false) {
    if (parcel.ownerId !== user?.id || !parcelHistoryReady) return;
    if (!canReuseParcelAddresses(parcel, field)) return;
    const points = withLocation ? getReusableParcelPoints(parcel, field) : undefined;
    if (withLocation && !points) return;
    if (!accountScreenActive.current || parcelSubmissionInFlight.current || parcelLocationRequest.current) return;
    const { changes, replacesEnteredAddress, pointChange } = planParcelAddressReuse(parcelDraft, parcel, field, points);
    if ((replacesEnteredAddress || pointChange || (withLocation && !field)) && !confirmed) {
      setDevicePointReplacement(null);
      setAddressReplacement({ requestId: parcel.id, field, withLocation, pointChange });
      return;
    }
    if (confirmed && (addressReplacement?.requestId !== parcel.id || addressReplacement.field !== field
      || addressReplacement.withLocation !== withLocation || addressReplacement.pointChange !== pointChange)) return;
    setAddressReplacement(null);
    stopParcelLocation(field);
    setParcelAddresses((current) => {
      if (current && current.ownerId !== parcel.ownerId) return current;
      return { ...(current ?? EMPTY_PARCEL_ADDRESSES), ...changes, ownerId: parcel.ownerId };
    });
    screenScroll.current?.scrollTo({ y: parcelFormTop.current, animated: true });
  }

  async function checkParcelReceipt() {
    const isCurrent = () => accountScreenActive.current && isCurrentSession(token);
    if (!isCurrent() || !canCheckParcelReceipt || !parcelAttemptKey || !parcelHistoryInput
      || parcelReceiptInFlight.current || parcelSubmissionInFlight.current) return;
    parcelReceiptInFlight.current = true;
    parcelAttemptRevision.current += 1;
    setCheckingParcelReceipt(true);
    try {
      const currentAttempt = unconfirmedParcel?.token === token ? unconfirmedParcel : null;
      const attemptId = currentAttempt?.attemptId ?? await readMarketplaceSubmissionAttempt(parcelAttemptKey);
      if (!isCurrent()) return;
      if (!attemptId) {
        setStoredParcelCheckToken(null);
        return Alert.alert("No parcel submission to check", "There is no saved attempt for this account on this device.");
      }
      const receipt = await utils.p2p.myPrivateParcelReceipt.fetch({
        viewerId: parcelHistoryInput.viewerId,
        attemptId,
      }, { staleTime: 0, retry: false, networkMode: "always" });
      if (!isCurrent()) return;
      if (!receipt) {
        return Alert.alert("No parcel submission confirmed yet", currentAttempt
          ? "You can check again or retry with the same details."
          : "Check again or review My private parcels before sending another request.");
      }
      const { requestId, requestUid, status } = receipt;
      changeParcelHistorySearch("");
      setLastParcelSubmission({ requestId, requestUid, token });
      setUnconfirmedParcel(null);
      setStoredParcelCheckToken(null);
      void finishMarketplaceSubmissionAttempt(parcelAttemptKey, attemptId).catch(() => undefined);
      refreshPrivateParcels();
      Alert.alert("Private parcel submission found",
        `Request ${requestUid}. Status: ${PARCEL_STATUS_LABELS[status] ?? "Status unavailable"}.`,
        [{ text: "OK" }, parcelHistoryAction({ requestId, requestUid })]);
    } catch (error) {
      if (!isCurrent()) return;
      const code = error instanceof TRPCClientError ? error.data?.code : undefined;
      if (code === "FORBIDDEN" || code === "UNAUTHORIZED") {
        return Alert.alert("Receipt check denied", P2P_RECEIPT_ACCESS_MESSAGE);
      }
      Alert.alert("Parcel receipt unavailable", "Try Check parcel submission again.");
    } finally {
      parcelReceiptInFlight.current = false;
      if (accountScreenActive.current) setCheckingParcelReceipt(false);
    }
  }

  async function submitParcel() {
    const isCurrent = () => accountScreenActive.current && isCurrentSession(token);
    if (!isCurrent() || !parcelHistoryInput || parcelSubmissionInFlight.current || parcelReceiptInFlight.current) return;
    if (parcelLocationRequest.current) return;
    if (missingParcelTextFields.length > 0) {
      return Alert.alert("Parcel details required", `Readable text required for: ${missingParcelTextFields.join(", ")}.`);
    }
    if (parcelWeight === undefined) return Alert.alert("Invalid weight", PARCEL_WEIGHT_GUIDANCE);
    if (parcelTextTooLong) return Alert.alert("Parcel details are too long", "Shorten the marked fields before submitting.");
    setAddressReplacement(null);
    setDevicePointReplacement(null);
    const draft = {
      viewerId: parcelHistoryInput.viewerId,
      pickupAddress: pickupAddress.trim(), deliveryAddress: deliveryAddress.trim(),
      pickupLocation: canAttachParcelLocation && parcelAddresses?.ownerId === parcelHistoryInput.viewerId
        ? parcelAddresses.pickupLocation : undefined,
      deliveryLocation: canAttachParcelLocation && parcelAddresses?.ownerId === parcelHistoryInput.viewerId
        ? parcelAddresses.deliveryLocation : undefined,
      packageDescription: packageDescription.trim(), weightGrams: parcelWeight, zone,
    };
    const draftKey = JSON.stringify(draft);
    const attemptId = parcelSubmissionAttempts.get(draftKey) ?? newMarketplaceSubmissionAttemptId();
    parcelSubmissionAttempts.set(draftKey, attemptId);
    parcelSubmissionInFlight.current = true;
    parcelAttemptRevision.current += 1;
    try {
      const { requestId, requestUid, status } = await createParcel.mutateAsync({ ...draft, attemptId });
      if (!isCurrent()) return;
      if (parcelAttemptKey) void finishMarketplaceSubmissionAttempt(parcelAttemptKey, attemptId).catch(() => undefined);
      setStoredParcelCheckToken(null);
      changeParcelHistorySearch("");
      parcelSubmissionAttempts.delete(draftKey);
      setLastParcelSubmission({ requestId, requestUid, token });
      setParcelAddresses(null);
      setLocationFeedback({});
      setPackageDescription("");
      setWeightGrams("");
      setUnconfirmedParcel((current) => current?.attemptId === attemptId ? null : current);
      if (status === "cancelled") {
        Alert.alert(
          "Private parcel already cancelled",
          `Request ${requestUid} is cancelled in My private parcels.`,
          [{ text: "OK" }, parcelHistoryAction({ requestId, requestUid })],
        );
      } else {
        Alert.alert(
          "Private parcel initiated",
          `Request ${requestUid} was saved. You can check its status in My private parcels.`,
          [{ text: "OK" }, parcelHistoryAction({ requestId, requestUid })],
        );
      }
    } catch (error) {
      if (!isCurrent()) return;
      const code = error instanceof TRPCClientError ? error.data?.code : undefined;
      const rejectionTitle = getParcelRejectionTitle(code);
      if (rejectionTitle && error instanceof TRPCClientError) {
        return Alert.alert(rejectionTitle, `${error.message}\n\nYour draft has been kept.`);
      }
      if (canUseSavedAddresses) setUnconfirmedParcel({ attemptId, token });
      if (code === "CONFLICT") {
        return Alert.alert(
          "Parcel reference already used",
          "Your draft has been kept. Check the original submission before retrying.",
          [{ text: "OK" }, parcelHistoryAction()],
        );
      }
      Alert.alert(
        "Parcel submission could not be confirmed",
        canUseSavedAddresses
          ? "Your draft has been kept. Use Check parcel submission to look up this request. If you retry with the same details, DROPi reuses the request reference."
          : "Your draft has been kept. If you retry with the same details on this screen, DROPi reuses the request reference. Check My private parcels before sending different details.",
        [{ text: "OK" }, parcelHistoryAction()],
      );
    } finally {
      if (isCurrent()) void utils.p2p.myPrivateParcels.invalidate(parcelHistoryInput, { exact: true });
      parcelSubmissionInFlight.current = false;
    }
  }

  function renderParcelLocation(field: ParcelAddressField, address: string) {
    if (!canAttachParcelLocation) return null;
    const endpoint = field === "pickupAddress" ? "pickup" : "delivery";
    const capturing = capturingLocation === field;
    const location = parcelAddresses?.ownerId === user?.id
      ? parcelAddresses?.[PARCEL_LOCATION_FIELDS[field]] : undefined;
    const addressMissing = !hasVisibleMarketplaceText(address);
    const disabled = createParcel.isPending || (!capturing && (!!capturingLocation || addressMissing));
    const confirmingReplacement = !!location && isFocused && devicePointReplacement?.field === field
      && devicePointReplacement.address === address && devicePointReplacement.point === location;
    const feedback = locationFeedback[field];
    return (
      <View>
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 12 }}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityState={{ disabled, busy: capturing }}
            disabled={disabled}
            onPress={() => {
              if (capturing) return stopParcelLocation(field);
              if (!location) return void attachParcelLocation(field, address);
              setAddressReplacement(null);
              setDevicePointReplacement({ field, address, point: location });
            }}
            style={{ minHeight: 44, justifyContent: "center", opacity: disabled ? 0.5 : 1 }}
          >
            <Text style={{ color: colors.primary, fontWeight: "600" }}>
              {capturing ? "Cancel location capture" : `Use current location for ${endpoint}`}
            </Text>
          </TouchableOpacity>
          {location && (
            <TouchableOpacity accessibilityRole="button" disabled={createParcel.isPending}
              onPress={() => removeParcelLocation(field)} style={{ minHeight: 44, justifyContent: "center" }}>
              <Text style={{ color: colors.primary }}>Remove {endpoint} location</Text>
            </TouchableOpacity>
          )}
        </View>
        {addressMissing && (
          <Text style={{ color: colors.muted }}>
            Enter a readable {endpoint} address to attach its GPS point.
          </Text>
        )}
        {capturing && <Text accessibilityLiveRegion="polite" style={{ color: colors.muted }}>Finding current location…</Text>}
        {location && (
          <Text style={{ color: colors.foreground }}>
            Attached {endpoint} coordinates: {location.latitude.toFixed(5)}, {location.longitude.toFixed(5)}
          </Text>
        )}
        {confirmingReplacement && (
          <View>
            <Text accessibilityLiveRegion="polite" style={{ color: colors.foreground }}>
              Replace the attached {endpoint} point with your current location?
            </Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
              <TouchableOpacity accessibilityRole="button" className="min-h-11 justify-center"
                onPress={() => setDevicePointReplacement(null)}>
                <Text style={{ color: colors.foreground }}>Keep attached point</Text>
              </TouchableOpacity>
              <TouchableOpacity accessibilityRole="button" className="min-h-11 justify-center" disabled={disabled}
                accessibilityState={{ disabled }} onPress={() => void attachParcelLocation(field, address, location)}>
                <Text style={{ color: colors.primary, fontWeight: "600" }}>Use current location instead</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
        {feedback && (
          <Text accessibilityLiveRegion="polite" style={{ color: feedback.addressEdited ? colors.muted : colors.error }}>
            {feedback.message}
          </Text>
        )}
      </View>
    );
  }

  async function cancelPrivateParcel(requestId: number) {
    const isCurrent = () => accountScreenActive.current && isCurrentSession(token);
    if (!isCurrent() || !parcelHistoryReady || !parcelHistoryInput || parcelCancellationInFlight.current
      || parcelToCancel?.requestId !== requestId || parcelToCancel.viewerId !== parcelHistoryInput.viewerId) return;
    const { requestUid } = parcelToCancel;
    parcelCancellationInFlight.current = true;
    setCancellingParcelId(requestId);
    setParcelToCancel(null);
    let rereadHistory = false;
    try {
      await cancelParcel.mutateAsync({ requestId, ...parcelHistoryInput });
      if (!isCurrent()) return;
      utils.p2p.myPrivateParcels.setData(parcelHistoryInput, (parcels) =>
        parcels?.map((parcel) =>
          parcel.id === requestId && parcel.requestUid === requestUid && parcel.ownerId === parcelHistoryInput.viewerId
            ? { ...parcel, status: "cancelled" }
            : parcel,
        ),
      );
    } catch (error) {
      if (!isCurrent()) return;
      const code = error instanceof TRPCClientError ? error.data?.code : undefined;
      if (code === "CONFLICT") {
        return Alert.alert("Parcel status changed", `Check the refreshed status of ${requestUid} in My private parcels.`);
      }
      if (code === "NOT_FOUND") {
        return Alert.alert("Parcel request unavailable", `Request ${requestUid} is unavailable in your history.`);
      }
      if (code === "FORBIDDEN" || code === "UNAUTHORIZED") {
        return Alert.alert("Parcel cancellation denied", `The current session cannot cancel request ${requestUid}.`);
      }
      if (!code || code === "INTERNAL_SERVER_ERROR" || code === "TIMEOUT" || code === "SERVICE_UNAVAILABLE") {
        rereadHistory = true;
        const history = await refetchPrivateParcels({ cancelRefetch: true }).catch(() => undefined);
        if (!isCurrent()) return;
        if (history?.isSuccess && !history.isPaused && history.data?.some((parcel) =>
          parcel.id === requestId && parcel.requestUid === requestUid
            && parcel.ownerId === parcelHistoryInput.viewerId && parcel.status === "cancelled",
        )) {
          return Alert.alert("Parcel request cancelled", `My private parcels confirms that ${requestUid} is cancelled.`);
        }
      }
      Alert.alert("Parcel cancellation could not be confirmed", `Check the status of ${requestUid} in My private parcels before trying again.`);
    } finally {
      if (isCurrent() && !rereadHistory) {
        void utils.p2p.myPrivateParcels.invalidate(parcelHistoryInput, { exact: true });
      }
      parcelCancellationInFlight.current = false;
      if (accountScreenActive.current) setCancellingParcelId(null);
    }
  }

  if (user?.dropiRole !== "customer") {
    return <ScreenContainer className="p-6"><TouchableOpacity onPress={() => safeGoBack(router)}><Text style={{ color: colors.primary }}>← Back</Text></TouchableOpacity><Text style={{ color: colors.foreground, fontWeight: "700", fontSize: 18, marginTop: 20 }}>P2P is a customer capability</Text><Text style={{ color: colors.muted, marginTop: 8 }}>It is intentionally separate from merchant storefronts.</Text></ScreenContainer>;
  }

  const inputStyle = { backgroundColor: colors.background, color: colors.foreground, borderRadius: 10, padding: 12, marginTop: 8 } as const;
  const parcelLabelStyle = { color: colors.foreground, fontWeight: "600", marginTop: 12 } as const;
  const parcelInputStyle = { ...inputStyle, marginTop: 4 };

  return (
    <ScreenContainer edges={["top", "left", "right"]}>
      <ScrollView ref={screenScroll} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingBottom: 50 }}>
        <TouchableOpacity onPress={() => safeGoBack(router)}><Text style={{ color: colors.primary, fontWeight: "600" }}>← Marketplace</Text></TouchableOpacity>
        <Text style={{ fontSize: 26, fontWeight: "800", color: colors.foreground, marginTop: 14 }}>P2P — Channel 1</Text>
        <Text style={{ color: colors.muted, marginTop: 5 }}>Private parcels and occasional non-commercial community offers are separate from merchant commerce.</Text>
        <Text style={{ color: colors.primary, marginTop: 8, fontWeight: "600" }}>Zone: {hasOperatingZone ? zone : "not configured"}</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 16, marginTop: 4 }}>
          <TouchableOpacity
            accessibilityRole="button"
            onPress={() => screenScroll.current?.scrollTo({ y: parcelFormTop.current, animated: true })}
            style={{ minHeight: 44, justifyContent: "center" }}
          >
            <Text style={{ color: colors.primary, fontWeight: "600" }}>Go to parcel form</Text>
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="button"
            onPress={() => screenScroll.current?.scrollTo({ y: parcelHistoryTop.current, animated: true })}
            style={{ minHeight: 44, justifyContent: "center" }}
          >
            <Text style={{ color: colors.primary, fontWeight: "600" }}>Go to parcel history</Text>
          </TouchableOpacity>
        </View>

        <View style={{ backgroundColor: colors.surface, borderRadius: 14, padding: 16, marginTop: 20, borderWidth: 0.5, borderColor: colors.border }}>
          <Text style={{ fontSize: 18, fontWeight: "700", color: colors.foreground }}>Community offer</Text>
          <Text style={{ fontSize: 11, color: colors.muted, marginTop: 4 }}>Maximum 3 active offers. Every physical listing requires item evidence, declarations and moderation before it can become public.</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 12 }}>
            {(["donation", "free_transfer", "fixed_price"] as OfferType[]).map((type) => (
              <TouchableOpacity
                key={type}
                accessibilityRole="button"
                accessibilityState={{ selected: offerType === type, disabled: offerDraftLocked }}
                disabled={offerDraftLocked}
                onPress={() => editOfferDraft(() => {
                  setOfferType(type);
                  setPendingPriceCurrency(undefined);
                })}
                style={{ backgroundColor: offerType === type ? colors.primary : colors.background, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 8, marginRight: 6, marginBottom: 6 }}
              >
                <Text style={{ color: offerType === type ? "#fff" : colors.foreground, fontSize: 11, fontWeight: "600" }}>{type.replace("_", " ")}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <TextInput value={title} editable={!offerDraftLocked} onChangeText={(value) => editOfferDraft(() => setTitle(value))}
            placeholder="Offer title" placeholderTextColor={colors.muted} style={inputStyle} />
          <TextInput value={description} editable={!offerDraftLocked} onChangeText={(value) => editOfferDraft(() => setDescription(value))}
            placeholder="Description (optional)" placeholderTextColor={colors.muted} multiline style={{ ...inputStyle, minHeight: 70, textAlignVertical: "top" }} />
          {offerType === "fixed_price" && (
            <View>
              <Text style={{ color: colors.foreground, fontWeight: "700", marginTop: 14 }}>Price currency *</Text>
              <View accessibilityRole="radiogroup" style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 7 }}>
                {COMMUNITY_OFFER_CURRENCIES.map(({ code, name }) => {
                  const selected = priceCurrency === code;
                  return (
                    <TouchableOpacity
                      key={code}
                      accessibilityRole="radio"
                      accessibilityLabel={`${name} (${code})`}
                      accessibilityState={{ checked: selected, disabled: offerDraftLocked }}
                      disabled={offerDraftLocked}
                      onPress={() => selectPriceCurrency(code)}
                      style={{ minWidth: 54, minHeight: 44, borderRadius: 10, borderWidth: 1, borderColor: selected ? colors.primary : colors.border, backgroundColor: selected ? colors.primary : colors.background, alignItems: "center", justifyContent: "center", paddingHorizontal: 8 }}
                    >
                      <Text style={{ color: selected ? "#fff" : colors.foreground, fontWeight: "700" }}>
                        {selected ? `✓ ${code}` : code}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <TextInput
                accessibilityLabel={priceCurrency ? `Fixed price in ${priceCurrency}` : "Fixed price"}
                value={fixedPrice}
                editable={!offerDraftLocked}
                onChangeText={(value) => editOfferDraft(() => {
                  setFixedPrice(value);
                  setPendingPriceCurrency(undefined);
                })}
                placeholder={priceCurrency ? `Fixed price (${priceCurrency})` : "Fixed price"}
                placeholderTextColor={colors.muted}
                keyboardType="decimal-pad"
                style={inputStyle}
              />
              <Text accessibilityLiveRegion="polite" style={{ color: colors.muted, marginTop: 6 }}>
                {!currency
                  ? "Choose a currency."
                  : price === undefined
                    ? "Enter a positive price with up to eight whole digits and two decimal places."
                    : `Offer price ${formatCommunityOfferPrice(price, currency)}`}
              </Text>
              {pendingPriceCurrency && currency && price !== undefined && (
                <View style={{ marginTop: 8 }}>
                  <Text accessibilityLiveRegion="polite" style={{ color: colors.foreground }}>
                    Change {formatCommunityOfferPrice(price, currency)} to {formatCommunityOfferPrice(price, pendingPriceCurrency)}? The amount stays the same.
                  </Text>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
                    <TouchableOpacity accessibilityRole="button" disabled={offerDraftLocked}
                      accessibilityState={{ disabled: offerDraftLocked }}
                      onPress={() => editOfferDraft(() => setPendingPriceCurrency(undefined))}
                      style={{ minHeight: 44, justifyContent: "center" }}>
                      <Text style={{ color: colors.primary, fontWeight: "600" }}>Keep {currency}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      accessibilityRole="button"
                      disabled={offerDraftLocked}
                      accessibilityState={{ disabled: offerDraftLocked }}
                      onPress={() => editOfferDraft(() => {
                        setPriceCurrency(pendingPriceCurrency);
                        setPendingPriceCurrency(undefined);
                      })}
                      style={{ minHeight: 44, justifyContent: "center" }}
                    >
                      <Text style={{ color: colors.primary, fontWeight: "600" }}>Use {pendingPriceCurrency}</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}
            </View>
          )}

          <Text style={{ color: colors.foreground, fontWeight: "700", marginTop: 14 }}>Category *</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 8 }}>
            {MARKETPLACE_CATEGORY_POLICIES.map((policy) => (
              <TouchableOpacity
                key={policy.id}
                accessibilityRole="button"
                accessibilityState={{ selected: category === policy.label, disabled: offerDraftLocked }}
                disabled={offerDraftLocked}
                onPress={() => editOfferDraft(() => {
                  if (category === policy.label) return;
                  setCategory(policy.label);
                  setItemCondition(null);
                })}
                style={{ backgroundColor: category === policy.label ? colors.primary : colors.background, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 8, marginRight: 7 }}
              >
                <Text style={{ color: category === policy.label ? "#fff" : colors.foreground, fontSize: 11, fontWeight: "600" }}>{policy.label}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          <Text style={{ color: colors.foreground, fontWeight: "700", marginTop: 14 }}>Item condition *</Text>
          <View accessibilityRole="radiogroup" accessibilityLabel="Item condition" style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 7, gap: 7 }}>
            {MARKETPLACE_ITEM_CONDITIONS.map((condition) => {
              const checked = itemCondition === condition;
              return (
                <TouchableOpacity
                  key={condition}
                  accessibilityRole="radio"
                  accessibilityLabel={condition}
                  aria-checked={checked}
                  accessibilityState={{ checked, disabled: offerDraftLocked }}
                  disabled={offerDraftLocked}
                  onPress={() => editOfferDraft(() => setItemCondition(condition))}
                  style={{ backgroundColor: checked ? colors.primary : colors.background, borderRadius: 12, paddingHorizontal: 12, minHeight: 44, justifyContent: "center" }}
                >
                  <Text style={{ color: checked ? "#fff" : colors.foreground, fontSize: 12, fontWeight: "600", textTransform: "capitalize" }}>{checked ? "✓ " : ""}{condition}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={{ color: colors.foreground, fontWeight: "700", marginTop: 10 }}>Item photos * ({selectedImages.length}/{MARKETPLACE_MAX_LISTING_IMAGES})</Text>
          <Text style={{ color: colors.muted, fontSize: 11, marginTop: 3 }}>
            Add at least one real photo for moderation. The primary photo appears first in your offer. Up to {MARKETPLACE_MAX_IMAGE_BYTES / 1024 ** 2} MB per photo.
          </Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 8, gap: 12 }}>
            {selectedImages.map((image, index) => (
              <View key={`${image.uri}-${index}`} style={{ minWidth: 105 }}>
                <Image source={{ uri: image.uri }} style={{ width: 82, height: 82, borderRadius: 10 }} />
                {index === 0 ? (
                  <Text style={{ color: colors.foreground, fontWeight: "600", minHeight: 44, textAlignVertical: "center" }}>
                    Primary photo
                  </Text>
                ) : (
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel={`Make photo ${index + 1} primary`}
                    disabled={photoControlsDisabled}
                    onPress={() => makePrimaryPhoto(image)}
                    style={{ minHeight: 44, justifyContent: "center" }}
                  >
                    <Text style={{ color: colors.primary, fontWeight: "600" }}>Make primary</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={index === 0 ? "Remove primary photo" : `Remove photo ${index + 1}`}
                  disabled={photoControlsDisabled}
                  onPress={() => removePhoto(image)}
                  style={{ minHeight: 44, justifyContent: "center" }}
                >
                  <Text style={{ color: colors.error }}>Remove</Text>
                </TouchableOpacity>
              </View>
            ))}
          </View>
          {selectedImages.length < MARKETPLACE_MAX_LISTING_IMAGES && (
            <View style={{ flexDirection: "row", gap: 8, marginTop: 4 }}>
              <TouchableOpacity
                accessibilityRole="button"
                disabled={photoControlsDisabled}
                onPress={() => void addPhoto("gallery")}
                style={{ backgroundColor: colors.background, borderRadius: 10, paddingHorizontal: 10, minHeight: 44, justifyContent: "center" }}
              >
                <Text style={{ color: colors.primary, fontWeight: "600" }}>Gallery</Text>
              </TouchableOpacity>
              {Platform.OS !== "web" && (
                <TouchableOpacity
                  accessibilityRole="button"
                  disabled={photoControlsDisabled}
                  onPress={() => void addPhoto("camera")}
                  style={{ backgroundColor: colors.background, borderRadius: 10, paddingHorizontal: 10, minHeight: 44, justifyContent: "center" }}
                >
                  <Text style={{ color: colors.primary, fontWeight: "600" }}>Camera</Text>
                </TouchableOpacity>
              )}
            </View>
          )}

          {isFood && (
            <View style={{ marginTop: 14, borderTopWidth: 0.5, borderColor: colors.border, paddingTop: 12 }}>
              <Text style={{ color: colors.foreground, fontWeight: "700" }}>Food / consumption information *</Text>
              <Text style={{ color: colors.muted, fontSize: 11, marginTop: 3 }}>
                These declarations are shown to moderation and, after approval, to recipients/customers. They are user-provided information, not a DROPi safety certification.
              </Text>
              <TextInput value={ingredients} editable={!offerDraftLocked} onChangeText={(value) => editOfferDraft(() => setIngredients(value))}
                placeholder="Ingredients" placeholderTextColor={colors.muted} multiline style={{ ...inputStyle, minHeight: 55 }} />
              <TextInput value={allergens} editable={!offerDraftLocked} onChangeText={(value) => editOfferDraft(() => setAllergens(value))}
                placeholder="Allergens (write ‘none known’ if applicable)" placeholderTextColor={colors.muted} multiline style={{ ...inputStyle, minHeight: 55 }} />
              <TextInput value={storageInstructions} editable={!offerDraftLocked} onChangeText={(value) => editOfferDraft(() => setStorageInstructions(value))}
                placeholder="Storage instructions" placeholderTextColor={colors.muted} multiline style={{ ...inputStyle, minHeight: 55 }} />
              {itemCondition === "prepared" && (
                <TextInput value={useByDate} editable={!offerDraftLocked} onChangeText={(value) => editOfferDraft(() => setUseByDate(value))}
                  placeholder="Use-by / consumption date" placeholderTextColor={colors.muted} style={inputStyle} />
              )}
            </View>
          )}

          <Text style={{ color: colors.foreground, fontWeight: "700", marginTop: 14 }}>Offer expiry *</Text>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={expiryLabel ? `Offer expiry, ${expiryLabel}` : "Choose offer expiry date"}
            aria-expanded={showExpiryCalendar}
            accessibilityState={{ expanded: showExpiryCalendar, disabled: offerDraftLocked }}
            disabled={offerDraftLocked}
            onPress={() => {
              if (offerSubmission.current) return;
              setExpiryClock(new Date());
              setShowExpiryCalendar((visible) => !visible);
            }}
            style={inputStyle}
          >
            <Text style={{ color: colors.foreground }}>
              {expiryLabel ?? "Choose expiry date"}
            </Text>
          </TouchableOpacity>
          {expiryDate !== null && (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityState={{ disabled: offerDraftLocked }}
              disabled={offerDraftLocked}
              onPress={() => editOfferDraft(() => {
                setExpiryDate(null);
                setShowExpiryCalendar(false);
              })}
              style={{ minHeight: 44, alignSelf: "flex-start", justifyContent: "center" }}
            >
              <Text style={{ color: offerDraftLocked ? colors.muted : colors.primary, fontWeight: "600" }}>
                Clear expiry date
              </Text>
            </TouchableOpacity>
          )}
          <Text style={{ color: expiryDate && !hasFutureExpiry ? colors.error : colors.muted, fontSize: 11, marginTop: 4 }}>
            {expiryDate && !hasFutureExpiry ? "This date has expired. Choose a new one." : "The offer expires at the end of the selected day in your local time."}
          </Text>
          {showExpiryCalendar && isCheckingOfferSubmission && (
            <Text accessibilityLiveRegion="polite" style={{ color: colors.muted, marginTop: 4 }}>
              Expiry editing is paused while checking the previous submission.
            </Text>
          )}
          {showExpiryCalendar && (
            <CommunityOfferCalendar
              now={expiryClock}
              selectedExpiry={expiryDate}
              locked={offerDraftLocked}
              onSelect={(expiry) => {
                if (offerSubmission.current) return;
                setExpiryDate(expiry);
                setExpiryClock(new Date());
                setShowExpiryCalendar(false);
              }}
            />
          )}

          <View style={{ marginTop: 14, borderTopWidth: 0.5, borderColor: colors.border, paddingTop: 12 }}>
            <Text style={{ color: colors.foreground, fontWeight: "700" }}>Marketplace posting declarations *</Text>
            <Text style={{ color: colors.muted, fontSize: 10, marginTop: 3 }}>Policy version: {MARKETPLACE_LISTING_POLICY_VERSION}. Acceptance is recorded for audit and does not replace moderation.</Text>
            <TouchableOpacity
              accessibilityRole="button"
              aria-expanded={showPostingRules}
              accessibilityState={{ expanded: showPostingRules }}
              onPress={() => setShowPostingRules((visible) => !visible)}
              style={{ minHeight: 44, justifyContent: "center" }}
            >
              <Text style={{ color: colors.primary, fontWeight: "600" }}>
                {showPostingRules ? "Hide Community Offer rules" : "Read Community Offer rules"}
              </Text>
            </TouchableOpacity>
            {showPostingRules && (
              <View style={{ gap: 7, marginBottom: 8 }}>
                {COMMUNITY_OFFER_POSTING_GUIDANCE.map((rule) => (
                  <Text key={rule} style={{ color: colors.foreground }}>• {rule}</Text>
                ))}
              </View>
            )}
            {ATTESTATIONS.map(({ key, label }) => (
              <TouchableOpacity
                key={key}
                accessibilityRole="checkbox"
                accessibilityLabel={label}
                aria-checked={attestation[key]}
                accessibilityState={{ checked: attestation[key], disabled: offerDraftLocked }}
                disabled={offerDraftLocked}
                onPress={() => editOfferDraft(() => setAttestation((current) => ({ ...current, [key]: !current[key] })))}
                style={{ flexDirection: "row", alignItems: "center", marginTop: 4, minHeight: 44 }}
              >
                <View style={{ width: 22, height: 22, borderRadius: 5, borderWidth: 1, borderColor: attestation[key] ? colors.primary : colors.border, backgroundColor: attestation[key] ? colors.primary : colors.background, alignItems: "center", justifyContent: "center", marginRight: 9 }}>
                  <Text style={{ color: "#fff", fontWeight: "800" }}>{attestation[key] ? "✓" : ""}</Text>
                </View>
                <Text style={{ color: colors.foreground, fontSize: 12, flex: 1 }}>{label}</Text>
              </TouchableOpacity>
            ))}
          </View>

          {offerRequirements.length > 0 && (
            <View style={{ marginTop: 14, gap: 5 }}>
              <Text accessibilityRole="header" style={{ color: colors.foreground, fontWeight: "700" }}>Before submitting</Text>
              {offerRequirements.map((requirement) => (
                <Text key={requirement} style={{ color: colors.muted }}>• {requirement}</Text>
              ))}
            </View>
          )}
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={isSubmittingOffer ? "Submitting offer for moderation" : "Submit complete listing for moderation"}
            accessibilityState={{ busy: isSubmittingOffer, disabled: offerSubmitDisabled }}
            disabled={offerSubmitDisabled}
            onPress={() => void submitOffer()}
            style={{ backgroundColor: colors.primary, borderRadius: 12, padding: 13, alignItems: "center", marginTop: 14, opacity: offerSubmitDisabled ? 0.5 : 1 }}
          >
            <Text accessibilityLiveRegion="polite" style={{ color: "#fff", fontWeight: "700" }}>
              {isSubmittingOffer ? "Submitting offer…" : "Submit complete listing for moderation"}
            </Text>
          </TouchableOpacity>
        </View>

        <View
          onLayout={(event) => { offerHistoryTop.current = event.nativeEvent.layout.y; }}
          style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 12, marginTop: 18, marginBottom: 6 }}
        >
          <Text accessibilityRole="header" style={{ color: colors.foreground, fontWeight: "700" }}>My community offers</Text>
          {offerAttemptKey && canCheckOfferSubmission && (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityState={{ busy: isCheckingOfferSubmission, disabled: isSubmittingOffer || isCheckingOfferSubmission }}
              disabled={isSubmittingOffer || isCheckingOfferSubmission}
              onPress={() => void checkPreviousOfferSubmission()}
              style={{ minHeight: 44, justifyContent: "center" }}
            >
              <Text style={{ color: colors.primary, fontWeight: "600" }}>
                {isCheckingOfferSubmission ? "Checking submission…" : "Check previous submission"}
              </Text>
            </TouchableOpacity>
          )}
          {token !== null && (offerHistoryReadOnOpen || offerHistoryUnavailable) && (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityState={{ busy: offersQuery.isFetching, disabled: offersQuery.isFetching }}
              disabled={offersQuery.isFetching}
              onPress={refreshOfferHistory}
              style={{ minHeight: 44, justifyContent: "center" }}
            >
              <Text style={{ color: colors.primary, fontWeight: "600" }}>
                {offersQuery.isFetching ? "Refreshing…" : offerHistoryUnavailable ? "Retry offer history" : "Refresh offer history"}
              </Text>
            </TouchableOpacity>
          )}
        </View>
        {viewedOfferId !== null && (
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 12 }}>
            <Text style={{ color: colors.muted }}>Offer #{viewedOfferId}</Text>
            {viewedOffer?.returnToSearch && (
              <TouchableOpacity
                accessibilityRole="button"
                onPress={() => {
                  setOfferToClose(null);
                  setViewedOffer(null);
                }}
                style={{ minHeight: 44, justifyContent: "center" }}
              >
                <Text style={{ color: colors.primary, fontWeight: "600" }}>Back to search results</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              accessibilityRole="button"
              onPress={showAllOffers}
              style={{ minHeight: 44, justifyContent: "center" }}
            >
              <Text style={{ color: colors.primary, fontWeight: "600" }}>Show all offers</Text>
            </TouchableOpacity>
          </View>
        )}
        {showOfferSearch && (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 8 }}>
            <TextInput
              accessibilityLabel="Search my community offers by number or title"
              placeholder="Offer number or title"
              placeholderTextColor={colors.muted}
              value={offerHistorySearch}
              onChangeText={changeOfferHistorySearch}
              returnKeyType="search"
              style={[inputStyle, { flex: 1 }]}
            />
            {!!offerHistorySearch && (
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Clear community offer search"
                onPress={() => changeOfferHistorySearch("")}
                style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 8 }}
              >
                <Text style={{ color: colors.primary, fontWeight: "600" }}>Clear</Text>
              </TouchableOpacity>
            )}
          </View>
        )}
        {offerHistoryUnavailable ? (
          <Text accessibilityLiveRegion="polite" style={{ color: colors.muted, marginBottom: 8 }}>
            Offer history could not be loaded.
          </Text>
        ) : offerHistoryChecking ? (
          <ActivityIndicator accessibilityLabel="Checking offer history" color={colors.primary} />
        ) : offerHistoryReady && visibleOffers.length === 0 ? (
          <Text accessibilityLiveRegion="polite" style={{ color: colors.muted }}>
            {viewedOfferId === null && offerSearch && ownOffers.length > 0
              ? "No community offers match your search."
              : viewedOfferId === null ? "No community offers yet." : "This offer is unavailable in your history."}
          </Text>
        ) : null}
        {visibleOffers.map(({ offer, canClose, expiry, submittedAt, decisionAt, attestedAt }) => (
          <View key={offer.id} style={{ backgroundColor: colors.surface, borderRadius: 12, padding: 12, marginBottom: 8 }}>
            <Text style={{ color: colors.foreground, fontWeight: "700" }}>{offer.title}</Text>
            <Text className="mt-1 text-sm font-semibold text-primary">
              {offer.id === recoveredListingId ? "Recovered submission · " : ""}Offer #{offer.id}
            </Text>
            <Text style={{ color: colors.muted, fontSize: 11, marginTop: 3 }}>
              {canClose && expiry?.expired ? "Expired" : OFFER_STATUS_LABELS[offer.status] ?? "Status unavailable"} • {offer.offerType.replace("_", " ")} • {offer.category || "legacy/unclassified"}
            </Text>
            {canClose && expiry?.expired && (
              <Text style={{ color: colors.muted, fontSize: 11, marginTop: 3 }}>
                Recorded moderation status: {OFFER_STATUS_LABELS[offer.status]}
              </Text>
            )}
            {viewedOfferId === offer.id ? (
              <View className="mt-2">
                <Text accessibilityRole="header" className="text-sm font-semibold text-foreground">Saved description</Text>
                <Text className="text-sm text-foreground">{offer.description?.trim() || "Unavailable"}</Text>
              </View>
            ) : (
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={`View details for offer #${offer.id}`}
                onPress={offerHistoryAction(offer.id, !!offerSearch).onPress}
                className="min-h-11 self-start justify-center"
              >
                <Text className="font-semibold text-primary">View offer details</Text>
              </TouchableOpacity>
            )}
            <Text className="mt-1 text-sm text-foreground">
              Item condition: {communityOfferConditionLabel(offer.itemCondition)}
            </Text>
            <Text style={{ color: colors.muted, marginTop: 4 }}>
              Submitted at: {submittedAt && Number.isFinite(submittedAt.getTime())
                ? submittedAt.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })
                : "Unavailable"}
            </Text>
            <Text style={{ color: colors.muted, marginTop: 4 }}>
              Accepted policy version: {offer.policyVersion?.trim() || "Unavailable"}
            </Text>
            <Text style={{ color: colors.muted, marginTop: 3 }}>
              Rules accepted at: {attestedAt && Number.isFinite(attestedAt.getTime())
                ? attestedAt.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })
                : "Unavailable"}
            </Text>
            {viewedOfferId === offer.id && (
              <View className="mt-2 gap-1">
                <Text accessibilityRole="header" className="text-sm font-semibold text-foreground">Saved posting declarations</Text>
                {MARKETPLACE_LISTING_DECLARATIONS.map(({ key, label }) => {
                  const value = offer.attestationData?.[key];
                  return (
                    <Text key={key} className="text-sm text-foreground">
                      {label}: {value === true ? "Confirmed" : value === false ? "Not confirmed" : "Not recorded"}
                    </Text>
                  );
                })}
              </View>
            )}
            {decisionAt && Number.isFinite(decisionAt.getTime()) && (
              <Text style={{ color: colors.muted, fontSize: 11, marginTop: 3 }}>
                Moderation decision: {decisionAt.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}
              </Text>
            )}
            {viewedOfferId === offer.id && offer.status === "rejected" && !!offer.rejectionReason && (
              <View className="mt-2">
                <Text accessibilityRole="header" className="text-sm font-semibold text-foreground">Rejection reason</Text>
                <Text className="text-sm text-foreground">{offer.rejectionReason}</Text>
              </View>
            )}
            <Text style={{ color: colors.muted, fontSize: 11, marginTop: 3 }}>
              {expiry
                ? `Offer expiry: ${formatCommunityOfferExpiry(expiry.date)}`
                : "Offer expiry unavailable"}
            </Text>
            {offer.offerType === "fixed_price" && (
              <Text style={{ color: colors.foreground, fontWeight: "600", marginTop: 4 }}>
                {formatStoredCommunityOfferPrice(offer.fixedPrice, offer.currency) ?? "Offer price unavailable"}
              </Text>
            )}
            {Array.isArray(offer.imageUrls) && offer.imageUrls.length > 0 ? (
              <OfferHistoryPhotos urls={offer.imageUrls} />
            ) : null}
            {getMarketplaceCategoryPolicy(offer.category ?? "")?.id === "food-groceries" && (
              <OfferHistoryFoodDeclarations declarations={offer.foodSafety} itemCondition={offer.itemCondition} />
            )}
            {canClose && (
              offerToClose?.listingId === offer.id && offerToClose.viewerId === offer.ownerId ? (
                <View style={{ marginTop: 8 }}>
                  <Text accessibilityLiveRegion="polite" style={{ color: colors.foreground }}>Close community offer #{offer.id}?</Text>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel={`Keep community offer #${offer.id}`}
                      onPress={() => setOfferToClose(null)}
                      style={{ minHeight: 44, justifyContent: "center" }}
                    >
                      <Text style={{ color: colors.primary, fontWeight: "600" }}>Keep offer</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel={`Confirm closure for community offer #${offer.id}`}
                      disabled={closeOffer.isPending}
                      onPress={() => void closeCommunityOffer(offer.id)}
                      style={{ minHeight: 44, justifyContent: "center" }}
                    >
                      <Text style={{ color: colors.error, fontWeight: "600" }}>Confirm closure</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ) : (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={`Close community offer #${offer.id}`}
                  accessibilityState={{ disabled: closeOffer.isPending, busy: closeOffer.isPending && closeOffer.variables?.listingId === offer.id }}
                  disabled={closeOffer.isPending}
                  onPress={() => setOfferToClose({ listingId: offer.id, viewerId: offer.ownerId })}
                  style={{ minHeight: 44, alignSelf: "flex-start", justifyContent: "center" }}
                >
                  <Text style={{ color: closeOffer.isPending ? colors.muted : colors.error, fontWeight: "600", fontSize: 12 }}>
                    {closeOffer.isPending && closeOffer.variables?.listingId === offer.id ? "Closing…" : "Close offer"}
                  </Text>
                </TouchableOpacity>
              )
            )}
          </View>
        ))}

        <View
          onLayout={(event) => { parcelFormTop.current = event.nativeEvent.layout.y; }}
          style={{ backgroundColor: colors.surface, borderRadius: 14, padding: 16, marginTop: 20, borderWidth: 0.5, borderColor: colors.border }}
        >
          <Text style={{ fontSize: 18, fontWeight: "700", color: colors.foreground }}>Private parcel</Text>
          <Text style={{ fontSize: 11, color: colors.muted, marginTop: 4 }}>Addresses stay private. This request never appears in public Marketplace discovery.</Text>
          {canAttachParcelLocation && (
            <Text style={{ fontSize: 12, color: colors.muted, marginTop: 6 }}>
              Enter the address first. Attach your current location only if you are at that address.
            </Text>
          )}
          <Text style={parcelLabelStyle}>Pickup address</Text>
          <TextInput accessibilityLabel="Pickup address" ref={pickupAddressInput} editable={!createParcel.isPending}
            value={pickupAddress} onChangeText={(value) => editParcelAddress("pickupAddress", value)}
            multiline style={{ ...parcelInputStyle, minHeight: 60 }} />
          {pickupAddressTooLong && (
            <Text accessibilityLiveRegion="polite" style={{ color: colors.error, fontSize: 12, marginTop: 4 }}>
              Pickup address must be {PRIVATE_PARCEL_ADDRESS_MAX_LENGTH} characters or fewer.
            </Text>
          )}
          {renderParcelLocation("pickupAddress", pickupAddress)}
          {canUseSavedAddresses && (
            <ParcelSavedAddressPicker key={`${token}:pickup`} userId={user.id} endpoint="pickup"
              disabled={createParcel.isPending} allowLocation={canAttachParcelLocation} draftAddress={pickupAddress} draftLocation={parcelDraft.pickupLocation}
              onUse={(address, location) => editParcelAddress("pickupAddress", address, { location })}
              onEnterManually={() => pickupAddressInput.current?.focus()} />
          )}
          <Text style={parcelLabelStyle}>Delivery address</Text>
          <TextInput accessibilityLabel="Delivery address" ref={deliveryAddressInput} editable={!createParcel.isPending}
            value={deliveryAddress} onChangeText={(value) => editParcelAddress("deliveryAddress", value)}
            multiline style={{ ...parcelInputStyle, minHeight: 60 }} />
          {deliveryAddressTooLong && (
            <Text accessibilityLiveRegion="polite" style={{ color: colors.error, fontSize: 12, marginTop: 4 }}>
              Delivery address must be {PRIVATE_PARCEL_ADDRESS_MAX_LENGTH} characters or fewer.
            </Text>
          )}
          {renderParcelLocation("deliveryAddress", deliveryAddress)}
          {canUseSavedAddresses && (
            <ParcelSavedAddressPicker key={`${token}:delivery`} userId={user.id} endpoint="delivery"
              disabled={createParcel.isPending} allowLocation={canAttachParcelLocation} draftAddress={deliveryAddress} draftLocation={parcelDraft.deliveryLocation}
              onUse={(address, location) => editParcelAddress("deliveryAddress", address, { location })}
              onEnterManually={() => deliveryAddressInput.current?.focus()} />
          )}
          <Text style={parcelLabelStyle}>Package description</Text>
          <TextInput accessibilityLabel="Package description" editable={!createParcel.isPending}
            value={packageDescription} onChangeText={setPackageDescription}
            multiline style={{ ...parcelInputStyle, minHeight: 60 }} />
          {parcelDescriptionTooLong && (
            <Text accessibilityLiveRegion="polite" style={{ color: colors.error, fontSize: 12, marginTop: 4 }}>
              Package description must be {PRIVATE_PARCEL_DESCRIPTION_MAX_LENGTH} characters or fewer.
            </Text>
          )}
          <Text style={parcelLabelStyle}>Weight in grams</Text>
          <TextInput accessibilityLabel="Weight in grams" editable={!createParcel.isPending}
            value={weightGrams} onChangeText={setWeightGrams}
            keyboardType="number-pad" style={parcelInputStyle} />
          <Text accessibilityLiveRegion="polite"
            style={{ color: hasInvalidParcelWeight ? colors.error : colors.muted, fontSize: 12, marginTop: 4 }}>
            {hasInvalidParcelWeight ? "Invalid weight. " : ""}{PARCEL_WEIGHT_GUIDANCE}
          </Text>
          {missingParcelFields.length > 0 && (
            <Text accessibilityLiveRegion="polite" style={{ color: colors.muted, fontSize: 12, marginTop: 8 }}>
              Still required: {missingParcelFields.join(", ")}.
            </Text>
          )}
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityState={{ busy: parcelSubmitBusy, disabled: parcelSubmitDisabled }}
            disabled={parcelSubmitDisabled}
            onPress={() => void submitParcel()}
            style={{ backgroundColor: colors.primary, borderRadius: 12, padding: 13, alignItems: "center", marginTop: 12, opacity: parcelSubmitDisabled ? 0.5 : 1 }}
          >
            <Text accessibilityLiveRegion="polite" style={{ color: "#fff", fontWeight: "700" }}>
              {createParcel.isPending ? "Sending request…"
                : capturingLocation === "pickupAddress" ? "Waiting for pickup location…"
                : capturingLocation === "deliveryAddress" ? "Waiting for delivery location…"
                : "Initiate private parcel"}
            </Text>
          </TouchableOpacity>
          {canCheckParcelReceipt && (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityState={{ busy: checkingParcelReceipt, disabled: createParcel.isPending || checkingParcelReceipt }}
              disabled={createParcel.isPending || checkingParcelReceipt}
              onPress={() => void checkParcelReceipt()}
              style={{ minHeight: 44, justifyContent: "center" }}
            >
              <Text style={{ color: colors.primary, fontWeight: "600" }}>
                {checkingParcelReceipt ? "Checking parcel submission…" : "Check parcel submission"}
              </Text>
            </TouchableOpacity>
          )}
        </View>

        <View
          onLayout={(event) => { parcelHistoryTop.current = event.nativeEvent.layout.y; }}
          style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 12, marginTop: 18, marginBottom: 6 }}
        >
          <Text accessibilityRole="header" style={{ color: colors.foreground, fontWeight: "700" }}>My private parcels</Text>
          {token !== null && (parcelHistoryReadOnOpen || parcelHistoryUnavailable) && (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityState={{ busy: parcelsQuery.isFetching, disabled: parcelsQuery.isFetching }}
              disabled={parcelsQuery.isFetching}
              onPress={refreshPrivateParcels}
              style={{ minHeight: 44, justifyContent: "center" }}
            >
              <Text style={{ color: colors.primary, fontWeight: "600" }}>
                {parcelsQuery.isFetching ? "Refreshing…" : parcelHistoryUnavailable ? "Retry private parcels" : "Refresh private parcels"}
              </Text>
            </TouchableOpacity>
          )}
        </View>
        {viewedParcelReceipt ? (
          <View>
            <Text style={{ color: colors.foreground, fontWeight: "600" }}>
              {`Viewing request ${viewedParcelReceipt.requestUid}`}
            </Text>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityState={{ disabled: cancellingParcelId !== null }}
              disabled={cancellingParcelId !== null}
              onPress={() => changeParcelHistorySearch("")}
              style={{ minHeight: 44, alignSelf: "flex-start", justifyContent: "center" }}
            >
              <Text style={{ color: colors.primary, fontWeight: "600" }}>Show all private parcels</Text>
            </TouchableOpacity>
          </View>
        ) : showParcelSearch && (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 8 }}>
            <TextInput
              accessibilityLabel="Search private parcels by reference"
              placeholder="Request reference"
              placeholderTextColor={colors.muted}
              value={parcelHistorySearch}
              onChangeText={changeParcelHistorySearch}
              editable={cancellingParcelId === null}
              autoCapitalize="characters"
              returnKeyType="search"
              style={[inputStyle, { flex: 1 }]}
            />
            {!!parcelHistorySearch && (
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Clear parcel reference search"
                disabled={cancellingParcelId !== null}
                onPress={() => changeParcelHistorySearch("")}
                style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 8 }}
              >
                <Text style={{ color: colors.primary, fontWeight: "600" }}>Clear</Text>
              </TouchableOpacity>
            )}
          </View>
        )}
        {parcelHistoryChecking && !parcelHistoryUnavailable && (
          <ActivityIndicator accessibilityLabel="Checking private parcels" color={colors.primary} />
        )}
        {parcelHistoryUnavailable && (
          <Text accessibilityLiveRegion="polite" style={{ color: colors.error }}>
            {token === null ? "Sign in to see private parcels." : "Private parcels could not be loaded."}
          </Text>
        )}
        {parcelHistoryReady && !viewedParcelReceipt && ownParcels.length === 0 && (
          <Text style={{ color: colors.muted }}>No private parcels yet.</Text>
        )}
        {parcelHistoryReady && visibleParcels.length === 0 && (viewedParcelReceipt || ownParcels.length > 0) && (
          <Text accessibilityLiveRegion="polite" style={{ color: colors.muted }}>
            {viewedParcelReceipt ? "This request is unavailable in your history." : "No private parcels match this reference."}
          </Text>
        )}
        {visibleParcels.map((parcel) => {
          const justSubmitted = recentParcel?.requestId === parcel.id && recentParcel.requestUid === parcel.requestUid;
          const expanded = expandedParcelId === parcel.id;
          const pickupPoint = expanded ? getReusableParcelPoints(parcel, "pickupAddress")?.pickupLocation : undefined;
          const deliveryPoint = expanded ? getReusableParcelPoints(parcel, "deliveryAddress")?.deliveryLocation : undefined;
          const createdAt = parcel.createdAt ? new Date(parcel.createdAt) : null;
          const submittedAt = createdAt && Number.isFinite(createdAt.getTime())
            ? createdAt.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })
            : null;
          const confirmingCancellation = parcelToCancel?.requestId === parcel.id
            && parcelToCancel.viewerId === parcel.ownerId;
          const cancelling = cancellingParcelId === parcel.id;
          return (
            <View key={parcel.id} style={{ backgroundColor: colors.surface, borderRadius: 12, padding: 12, marginBottom: 8 }}>
              <Text style={{ color: colors.foreground, fontWeight: "700" }}>{parcel.requestUid}</Text>
              {justSubmitted && <Text style={{ color: colors.primary, fontWeight: "600" }}>Last confirmed submission</Text>}
              <Text style={{ color: colors.muted, fontSize: 11, marginTop: 3 }}>{PARCEL_STATUS_LABELS[parcel.status] ?? "Status unavailable"} • {parcel.weightGrams} g • {parcel.zone}</Text>
              <Text style={{ color: colors.muted, fontSize: 12, marginTop: 4 }}>
                {submittedAt ? `Submitted ${submittedAt}` : "Submission time unavailable"}
              </Text>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityState={{ expanded }}
                onPress={() => {
                  setAddressReplacement(null);
                  setExpandedParcelId(expanded ? null : parcel.id);
                }}
                style={{ minHeight: 44, justifyContent: "center" }}
              >
                <Text style={{ color: colors.primary, fontWeight: "600" }}>
                  {expanded ? "Hide private addresses" : "View private addresses"}
                </Text>
              </TouchableOpacity>
              {expanded && (
                <View style={{ backgroundColor: colors.background, borderRadius: 10, padding: 10, gap: 4 }}>
                  {canUseSavedAddresses && !!parcel.packageDescription?.trim() && (
                    <View>
                      <Text style={{ color: colors.muted, fontSize: 12 }}>Package description</Text>
                      <Text style={{ color: colors.foreground }}>{parcel.packageDescription}</Text>
                    </View>
                  )}
                  <Text style={{ color: colors.muted, fontSize: 12 }}>Pickup address</Text>
                  <Text style={{ color: colors.foreground }}>{canReuseParcelAddresses(parcel, "pickupAddress") ? parcel.pickupAddress : "Not recorded"}</Text>
                  {canAttachParcelLocation && (
                    <Text style={{ color: colors.muted }}>
                      {pickupPoint
                        ? `Saved coordinates: ${pickupPoint.latitude.toFixed(5)}, ${pickupPoint.longitude.toFixed(5)}`
                        : "Saved GPS point unavailable"}
                    </Text>
                  )}
                  <Text style={{ color: colors.muted, fontSize: 12, marginTop: 4 }}>Delivery address</Text>
                  <Text style={{ color: colors.foreground }}>{canReuseParcelAddresses(parcel, "deliveryAddress") ? parcel.deliveryAddress : "Not recorded"}</Text>
                  {canAttachParcelLocation && (
                    <Text style={{ color: colors.muted }}>
                      {deliveryPoint
                        ? `Saved coordinates: ${deliveryPoint.latitude.toFixed(5)}, ${deliveryPoint.longitude.toFixed(5)}`
                        : "Saved GPS point unavailable"}
                    </Text>
                  )}
                  {addressReplacement?.requestId === parcel.id && canReuseParcelAddresses(parcel, addressReplacement.field) ? (
                    <View>
                      <Text accessibilityLiveRegion="polite" style={{ color: colors.foreground }}>
                        {addressReplacement.field === "pickupAddress" ? "Use the pickup address from this request?"
                          : addressReplacement.field === "deliveryAddress" ? "Use the delivery address from this request?"
                          : "Use both addresses from this request?"}
                        {addressReplacement.withLocation && !addressReplacement.field
                          ? " Both saved GPS points will be applied to your draft, replacing any points already there."
                          : addressReplacement.pointChange === "replace" ? " The saved GPS point will replace the one in your draft."
                          : addressReplacement.pointChange === "remove"
                            ? " This will remove the draft GPS points for the addresses you replace."
                            : addressReplacement.withLocation ? " The saved GPS point will also be attached." : ""}
                      </Text>
                      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
                        <TouchableOpacity accessibilityRole="button" onPress={() => setAddressReplacement(null)} style={{ minHeight: 44, justifyContent: "center" }}>
                          <Text style={{ color: colors.primary, fontWeight: "600" }}>Keep entered details</Text>
                        </TouchableOpacity>
                        <TouchableOpacity accessibilityRole="button" disabled={createParcel.isPending || capturingLocation !== null} onPress={() => reuseParcelAddresses(parcel, addressReplacement.field, true, addressReplacement.withLocation)} style={{ minHeight: 44, justifyContent: "center" }}>
                          <Text style={{ color: colors.primary, fontWeight: "600" }}>{addressReplacement.withLocation && !addressReplacement.field ? "Apply both addresses and points" : "Replace details"}</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  ) : PARCEL_ADDRESS_REUSE_OPTIONS.filter(({ field }) => canReuseParcelAddresses(parcel, field)).map(({ field, label }) => (
                    <View key={label}>
                      <TouchableOpacity
                        accessibilityRole="button"
                        disabled={createParcel.isPending || capturingLocation !== null}
                        onPress={() => reuseParcelAddresses(parcel, field)}
                        style={{ minHeight: 44, justifyContent: "center", opacity: createParcel.isPending ? 0.5 : 1 }}
                      >
                        <Text style={{ color: colors.primary, fontWeight: "600" }}>{label}</Text>
                      </TouchableOpacity>
                      {getReusableParcelPoints(parcel, field) && (
                        <TouchableOpacity
                          accessibilityRole="button"
                          disabled={createParcel.isPending || capturingLocation !== null}
                          onPress={() => reuseParcelAddresses(parcel, field, false, true)}
                          style={{ minHeight: 44, justifyContent: "center", opacity: createParcel.isPending ? 0.5 : 1 }}
                        >
                          <Text style={{ color: colors.primary, fontWeight: "600" }}>{field ? label + " and saved point" : "Use both addresses and saved points"}</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  ))}
                </View>
              )}
              {parcel.status === "initiated" && (
                confirmingCancellation ? (
                  <View>
                    <Text accessibilityLiveRegion="polite" style={{ color: colors.foreground }}>Cancel private parcel {parcel.requestUid}?</Text>
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
                      <TouchableOpacity
                        accessibilityRole="button"
                        onPress={() => setParcelToCancel(null)}
                        style={{ minHeight: 44, justifyContent: "center" }}
                      >
                        <Text style={{ color: colors.primary, fontWeight: "600" }}>Keep request</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        accessibilityRole="button"
                        accessibilityLabel={"Confirm cancellation for " + parcel.requestUid}
                        accessibilityState={{ disabled: cancellingParcelId !== null }}
                        disabled={cancellingParcelId !== null}
                        onPress={() => void cancelPrivateParcel(parcel.id)}
                        style={{ minHeight: 44, justifyContent: "center" }}
                      >
                        <Text style={{ color: colors.error, fontWeight: "600" }}>Confirm cancellation</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                ) : (
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel={(cancelling ? "Cancelling request " : "Cancel request ") + parcel.requestUid}
                    accessibilityState={{ disabled: cancellingParcelId !== null, busy: cancelling }}
                    disabled={cancellingParcelId !== null}
                    onPress={() => setParcelToCancel({ requestId: parcel.id, requestUid: parcel.requestUid, viewerId: parcel.ownerId })}
                    style={{ minHeight: 44, alignSelf: "flex-start", justifyContent: "center" }}
                  >
                    <Text style={{ color: cancellingParcelId !== null ? colors.muted : colors.error, fontWeight: "600", fontSize: 12 }}>
                      {cancelling ? "Cancelling…" : "Cancel request"}
                    </Text>
                  </TouchableOpacity>
                )
              )}
            </View>
          );
        })}
      </ScrollView>
    </ScreenContainer>
  );
}
