import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, Modal, RefreshControl, ScrollView, Text, TextInput, TouchableOpacity, View } from "react-native";
import { Image } from "expo-image";
import { useIsFocused } from "@react-navigation/native";
import { useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { TRPCClientError } from "@trpc/client";
import { getQueryKey } from "@trpc/react-query";
import { ScreenContainer } from "@/components/screen-container";
import { useColors } from "@/hooks/use-colors";
import { useRefreshOnForeground } from "@/hooks/use-refresh-on-foreground";
import { useDropiAuth } from "@/lib/auth-context";
import { formatStoredCommunityOfferPrice } from "@/lib/community-offer-pricing";
import { communityOfferFoodFields } from "@/lib/community-offer-visibility";
import { getApiBaseUrl } from "@/constants/oauth";
import { communityOfferPhotoLabel, p2pMediaSource } from "@/lib/p2p-media-url";
import { safeGoBack } from "@/lib/safe-back";
import { trpc } from "@/lib/trpc";
import {
  COMMUNITY_OFFER_MODERATION_NOTE_MAX_LENGTH,
  MARKETPLACE_LISTING_DECLARATIONS,
  communityOfferApprovalBlock,
  getMarketplaceCategoryPolicy,
} from "@/shared/marketplace-policy";

const MODERATOR_ROLES = ["system_administrator", "security_officer", "audit_manager", "configuration_manager", "analytics_manager"];

type ModerationPhoto = { url: string; token: string | null; apiBaseUrl: string; number: number };
type PhotoPreview = { listingId: number; url: string; number: number; token: string | null };

function ModerationPhotoThumbnail({ url, token, apiBaseUrl, number, onOpen }: ModerationPhoto & { onOpen: () => void }) {
  const colors = useColors();
  const source = useMemo(() => p2pMediaSource(url, token, apiBaseUrl), [url, token, apiBaseUrl]);
  const [failed, setFailed] = useState(false);
  const frame = { width: 130, height: 130, borderRadius: 10 };
  const label = communityOfferPhotoLabel(number);

  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={source && !failed ? `Open ${label.toLowerCase()}` : `${label} unavailable`}
      accessibilityState={{ disabled: !source }}
      disabled={!source}
      onPress={onOpen}
      accessibilityHint={source && failed ? "Opens the photo preview, where you can retry it." : undefined}
      style={{ width: frame.width, marginRight: 8 }}
    >
      <View style={{ ...frame, backgroundColor: colors.background, justifyContent: "center" }}>
        {source && !failed ? (
          <Image source={source} cachePolicy="none" style={frame} onError={() => setFailed(true)} />
        ) : (
          <Text style={{ color: colors.muted, textAlign: "center" }}>Photo unavailable</Text>
        )}
      </View>
      <Text style={{ color: colors.foreground, fontWeight: number === 1 ? "700" : "500", marginTop: 4 }}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

function ModerationPreviewImage({ url, token, apiBaseUrl, number }: ModerationPhoto) {
  const colors = useColors();
  const source = useMemo(() => p2pMediaSource(url, token, apiBaseUrl), [url, token, apiBaseUrl]);
  const [loadState, setLoadState] = useState<"loading" | "loaded" | "failed">("loading");
  const label = communityOfferPhotoLabel(number);

  if (!source || loadState === "failed") {
    return (
      <View style={{ paddingVertical: 16 }}>
        <Text accessibilityLiveRegion="polite" style={{ color: colors.muted }}>
          Photo unavailable
        </Text>
        {source && (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={`Retry ${label.toLowerCase()}`}
            onPress={() => setLoadState("loading")}
            style={{ minHeight: 44, alignSelf: "flex-start", justifyContent: "center" }}
          >
            <Text style={{ color: colors.primary, fontWeight: "600" }}>Retry photo</Text>
          </TouchableOpacity>
        )}
      </View>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      {loadState === "loading" && (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 12 }}>
          <ActivityIndicator color={colors.primary} />
          <Text accessibilityLiveRegion="polite" style={{ color: colors.muted }}>Loading photo…</Text>
        </View>
      )}
      <Image
        accessible={loadState === "loaded"}
        accessibilityLabel={label}
        source={source}
        cachePolicy="none"
        contentFit="contain"
        onLoad={() => setLoadState("loaded")}
        onError={() => setLoadState("failed")}
        style={{ flex: 1, width: "100%" }}
      />
    </View>
  );
}

function ModerationPhotoPreview({ listingId, url, token, apiBaseUrl, number, total, onPhotoChange, onClose }: ModerationPhoto & {
  listingId: number;
  total: number;
  onPhotoChange: (number: number) => void;
  onClose: () => void;
}) {
  const colors = useColors();
  const label = communityOfferPhotoLabel(number);

  return (
    <Modal animationType="fade" onRequestClose={onClose}>
      <ScreenContainer edges={["top", "bottom", "left", "right"]}>
        <View accessibilityViewIsModal style={{ flex: 1, padding: 16 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <View style={{ flex: 1 }}>
              <Text accessibilityRole="header" style={{ color: colors.foreground, fontWeight: "700" }}>
                Offer #{listingId}
              </Text>
              <Text style={{ color: colors.muted }}>
                {total > 1 ? `${label} · ${number}/${total}` : label}
              </Text>
            </View>
            <TouchableOpacity accessibilityRole="button" onPress={onClose} style={{ padding: 12 }}>
              <Text style={{ color: colors.primary }}>Close</Text>
            </TouchableOpacity>
          </View>
          <ModerationPreviewImage key={`${number}:${url}`} url={url} token={token} apiBaseUrl={apiBaseUrl} number={number} />
          {total > 1 && (
            <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityState={{ disabled: number <= 1 }}
                disabled={number <= 1}
                onPress={() => onPhotoChange(number - 1)}
                style={{ padding: 12 }}
              >
                <Text style={{ color: number <= 1 ? colors.muted : colors.primary }}>Previous photo</Text>
              </TouchableOpacity>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityState={{ disabled: number >= total }}
                disabled={number >= total}
                onPress={() => onPhotoChange(number + 1)}
                style={{ padding: 12 }}
              >
                <Text style={{ color: number >= total ? colors.muted : colors.primary }}>Next photo</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      </ScreenContainer>
    </Modal>
  );
}

export default function P2pModerationScreen() {
  const colors = useColors();
  const router = useRouter();
  const { user, token } = useDropiAuth();

  if (!user || !token || !MODERATOR_ROLES.includes(user.dropiRole)) {
    return <ScreenContainer className="p-6"><TouchableOpacity onPress={() => safeGoBack(router)}><Text style={{ color: colors.primary }}>← Back</Text></TouchableOpacity><Text style={{ color: colors.error, fontWeight: "800", fontSize: 20, marginTop: 24 }}>Access denied</Text><Text style={{ color: colors.muted, marginTop: 8 }}>P2P Marketplace moderation is restricted to authorized administration roles.</Text></ScreenContainer>;
  }

  return <ModerationQueue key={user.id} viewerId={user.id} token={token} />;
}

function ModerationQueue({ viewerId, token }: { viewerId: number; token: string | null }) {
  const colors = useColors();
  const router = useRouter();
  const queryClient = useQueryClient();
  const utils = trpc.useUtils();
  const { isCurrentSession } = useDropiAuth();
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const pending = trpc.p2p.pendingCommunityOffers.useQuery({ viewerId }, {
    gcTime: 0,
    staleTime: 0,
    refetchOnMount: "always",
    networkMode: "always",
    retry: false,
    trpc: { abortOnUnmount: true },
  });
  const { refetch: refetchPending } = pending;
  const moderate = trpc.p2p.moderateCommunityOffer.useMutation({ networkMode: "always", retry: false });
  const isFocused = useIsFocused();
  const [approvalConfirmation, setApprovalConfirmation] = useState<{
    listingId: number;
    queueUpdatedAt: number;
    token: string | null;
  } | null>(null);
  const [rejectionDraft, setRejectionDraft] = useState<{ listingId: number; note: string; shareWithSeller: boolean } | null>(null);
  const decisionInFlight = useRef(false);
  const [decidingOfferId, setDecidingOfferId] = useState<number | null>(null);
  const [offerIdNeedingRefresh, setOfferIdNeedingRefresh] = useState<number | null>(null);
  const isDeciding = decidingOfferId !== null;
  const [preview, setPreview] = useState<PhotoPreview | null>(null);
  const [expandedDeclarationsId, setExpandedDeclarationsId] = useState<number | null>(null);
  const [offerSearch, setOfferSearch] = useState("");
  const [clock, setClock] = useState(Date.now);
  const queueUnavailable = pending.isError || pending.isPaused || offerIdNeedingRefresh !== null;
  const queueChecking = pending.isPending || pending.isFetching || !pending.isFetchedAfterMount;
  const queueReady = pending.isSuccess && !queueUnavailable && !queueChecking;
  const offers = queueReady ? pending.data : [];
  const hasOffers = offers.length > 0;
  const showOfferSearch = hasOffers || !!offerSearch;
  const search = offerSearch.trim().toLowerCase();
  const reference = /^(?:offer\s+)?#?(\d+)$/.exec(search)?.[1];
  const visibleOffers = search ? offers.filter((listing) => reference !== undefined
    ? String(listing.id) === reference
    : listing.title.toLowerCase().includes(search)) : offers;
  const previewImages = offers.find((listing) => listing.id === preview?.listingId)?.imageUrls ?? [];
  const previewAvailable = preview !== null && preview.token === token && previewImages[preview.number - 1] === preview.url;
  const reviewTime = new Date(Math.max(clock, pending.dataUpdatedAt));
  const nextExpiry = offers.reduce((next, listing) => {
    const expiry = new Date(listing.expiresAt).getTime();
    return expiry > reviewTime.getTime() ? Math.min(next, expiry) : next;
  }, Infinity);
  const apiBaseUrl = getApiBaseUrl();

  useEffect(() => {
    if (!isFocused || !queueReady) setApprovalConfirmation(null);
  }, [isFocused, queueReady]);

  useEffect(() => {
    if (!hasOffers) return;
    const delay = Math.min(15_000, Math.max(0, nextExpiry - Date.now()));
    const timer = setTimeout(() => setClock(Date.now()), delay);
    return () => clearTimeout(timer);
  }, [clock, hasOffers, nextExpiry]);

  useEffect(() => {
    if (!previewAvailable) setPreview(null);
  }, [previewAvailable]);

  function showPreviewPhoto(number: number) {
    if (!preview || !previewAvailable || !mounted.current || !isCurrentSession(token)) return;
    const url = previewImages[number - 1];
    if (url) setPreview({ ...preview, url, number });
  }

  function changeOfferSearch(value: string) {
    if (decisionInFlight.current) return;
    setApprovalConfirmation(null);
    setOfferSearch(value);
  }

  const refreshQueue = useCallback(() => {
    const canApplyRefresh = () => mounted.current && isCurrentSession(token);
    if (!canApplyRefresh()) return;
    setApprovalConfirmation(null);
    setClock(Date.now());
    // Start a new read so an older request cannot resolve an uncertain decision.
    void refetchPending({ cancelRefetch: true }).then((result) => {
      if (!canApplyRefresh() || !result.isSuccess || result.isPaused || result.isFetching) return;
      setOfferIdNeedingRefresh(null);
      setRejectionDraft((current) =>
        current && result.data.some((listing) => listing.id === current.listingId) ? current : null,
      );
    });
  }, [isCurrentSession, refetchPending, token]);
  useRefreshOnForeground(token !== null, refreshQueue);

  async function moderateListing(listingId: number, action: "approve" | "reject") {
    if (decisionInFlight.current || !queueReady) return;
    const canShowDecision = () => mounted.current && isCurrentSession(token);
    if (!canShowDecision()) return;
    const rejectNote = rejectionDraft?.listingId === listingId ? rejectionDraft.note.trim() : "";
    const shareReasonWithSeller = action === "reject" && rejectionDraft?.listingId === listingId
      && rejectionDraft.shareWithSeller === true
      && pending.data?.some((listing) => listing.id === listingId && typeof listing.shareRejectionReason === "boolean") === true;
    if (action === "reject") {
      if (!rejectNote) return Alert.alert("Rejection reason required");
      if (rejectNote.length > COMMUNITY_OFFER_MODERATION_NOTE_MAX_LENGTH) {
        return Alert.alert("Shorten the rejection reason", `Use at most ${COMMUNITY_OFFER_MODERATION_NOTE_MAX_LENGTH} characters.`);
      }
    }
    decisionInFlight.current = true;
    setDecidingOfferId(listingId);
    try {
      await moderate.mutateAsync({
        viewerId, listingId, action, note: action === "reject" ? rejectNote : "Approved after governed review",
        ...(action === "reject" ? { shareReasonWithSeller } : {}),
      });
      if (!canShowDecision()) return;
      setRejectionDraft((current) => current?.listingId === listingId ? null : current);
      await queryClient.invalidateQueries({
        queryKey: getQueryKey(trpc.p2p.pendingCommunityOffers, { viewerId }, "query"),
        exact: true,
      });
      if (canShowDecision()) Alert.alert(action === "approve" ? "Offer approved" : "Offer rejected");
    } catch (error) {
      if (!canShowDecision()) return;
      const code = error instanceof TRPCClientError ? error.data?.code : undefined;
      if (code === "CONFLICT") {
        setRejectionDraft((current) => current?.listingId === listingId ? null : current);
      }
      setOfferIdNeedingRefresh(listingId);
      refreshQueue();
      if (error instanceof TRPCClientError && (code === "BAD_REQUEST" || code === "FORBIDDEN" || code === "UNAUTHORIZED" || code === "CONFLICT" || code === "NOT_FOUND")) {
        Alert.alert("Moderation blocked", error.message);
        return;
      }
      if (action === "approve") {
        const approval = await utils.client.p2p.myCommunityOfferApproval.query({ viewerId, listingId }).catch(() => null);
        if (!canShowDecision()) return;
        if (approval) {
          Alert.alert("Approval recorded");
          return;
        }
      } else {
        const rejection = await utils.client.p2p.myCommunityOfferRejection.query({ viewerId, listingId }).catch(() => null);
        if (!canShowDecision()) return;
        if (rejection?.reason === rejectNote && Boolean(rejection.sharedWithSeller) === shareReasonWithSeller) {
          setRejectionDraft((current) => current?.listingId === listingId ? null : current);
          Alert.alert("Rejection recorded");
          return;
        }
      }
      Alert.alert("Decision could not be confirmed", "Review the refreshed queue before trying again.");
    } finally {
      decisionInFlight.current = false;
      if (mounted.current) setDecidingOfferId(null);
    }
  }

  return (
    <ScreenContainer edges={["top", "left", "right"]}>
      <ScrollView
        contentContainerStyle={{ padding: 20, paddingBottom: 60, flexGrow: 1 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={pending.isFetching} onRefresh={refreshQueue} />}
      >
        <TouchableOpacity onPress={() => safeGoBack(router)}><Text style={{ color: colors.primary, fontWeight: "600" }}>← Marketplace moderation</Text></TouchableOpacity>
        <Text style={{ color: colors.foreground, fontSize: 25, fontWeight: "800", marginTop: 14 }}>P2P Community Moderation</Text>
        <Text style={{ color: colors.muted, marginTop: 5 }}>Review item evidence, classification, declarations and category-specific safety information before approval.</Text>

        {queueReady && (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityState={{ disabled: isDeciding }}
            disabled={isDeciding}
            onPress={() => {
              if (!decisionInFlight.current) refreshQueue();
            }}
            style={{ minHeight: 44, alignSelf: "flex-start", justifyContent: "center" }}
          >
            <Text style={{ color: isDeciding ? colors.muted : colors.primary, fontWeight: "600" }}>Refresh queue</Text>
          </TouchableOpacity>
        )}
        {decidingOfferId !== null && (
          <Text accessibilityLiveRegion="polite" style={{ color: colors.foreground, marginTop: 12 }}>
            Checking moderation decision for offer #{decidingOfferId}…
          </Text>
        )}
        {queueChecking && !queueUnavailable ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 30 }}>
            <ActivityIndicator color={colors.primary} />
            <Text accessibilityLiveRegion="polite" style={{ color: colors.muted }}>Checking moderation queue…</Text>
          </View>
        ) : null}
        {queueUnavailable && (
          <View style={{ marginTop: 28, alignItems: "center" }}>
            <Text accessibilityLiveRegion="polite" style={{ color: colors.error, fontWeight: "700" }}>
              {offerIdNeedingRefresh !== null
                ? `Refresh the queue to check the decision for offer #${offerIdNeedingRefresh}`
                : "Moderation queue unavailable"}
            </Text>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityState={{ disabled: pending.isFetching }}
              disabled={pending.isFetching}
              onPress={refreshQueue}
              style={{ padding: 12 }}
            >
              <Text style={{ color: colors.primary }}>{pending.isFetching ? "Retrying…" : "Retry"}</Text>
            </TouchableOpacity>
          </View>
        )}
        {queueReady && !hasOffers ? <View style={{ marginTop: 28, alignItems: "center" }}><Text style={{ color: colors.foreground, fontWeight: "700" }}>Queue empty</Text><Text style={{ color: colors.muted, marginTop: 4 }}>No P2P community offers are waiting for review.</Text></View> : null}

        {showOfferSearch && (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 8 }}>
            <TextInput
              accessibilityLabel="Search pending offers by number or title"
              placeholder="Offer number or title"
              placeholderTextColor={colors.muted}
              value={offerSearch}
              onChangeText={changeOfferSearch}
              editable={!isDeciding}
              autoCapitalize="none"
              returnKeyType="search"
              style={{ flex: 1, minHeight: 44, color: colors.foreground, borderColor: colors.border, borderWidth: 1, borderRadius: 8, paddingHorizontal: 10 }}
            />
            {!!offerSearch && (
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Clear offer search"
                disabled={isDeciding}
                onPress={() => changeOfferSearch("")}
                style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 8, opacity: isDeciding ? 0.45 : 1 }}
              >
                <Text style={{ color: colors.primary, fontWeight: "600" }}>Clear</Text>
              </TouchableOpacity>
            )}
          </View>
        )}
        {queueReady && hasOffers && visibleOffers.length === 0 && (
          <Text accessibilityLiveRegion="polite" style={{ color: colors.muted, marginTop: 14 }}>
            No pending offers match your search.
          </Text>
        )}

        {visibleOffers.map((listing) => {
          const images = Array.isArray(listing.imageUrls) ? listing.imageUrls : [];
          const operatingZone = listing.zone?.trim();
          const recordedPrice = listing.offerType === "fixed_price"
            ? formatStoredCommunityOfferPrice(listing.fixedPrice, listing.currency)
            : undefined;
          const approvalBlock = communityOfferApprovalBlock(listing, reviewTime);
          const approveDisabled = isDeciding || approvalBlock !== null;
          const confirmingApproval = isFocused && !approvalBlock && approvalConfirmation?.listingId === listing.id
            && approvalConfirmation.queueUpdatedAt === pending.dataUpdatedAt && approvalConfirmation.token === token;
          const expiresAt = new Date(listing.expiresAt);
          const attestedAt = listing.attestedAt ? new Date(listing.attestedAt) : null;
          const hasAttestationTime = attestedAt !== null && Number.isFinite(attestedAt.getTime());
          const declarationsExpanded = expandedDeclarationsId === listing.id;
          const foodFields = getMarketplaceCategoryPolicy(listing.category ?? "")?.id === "food-groceries" || listing.foodSafety
            ? communityOfferFoodFields(listing.foodSafety, listing.itemCondition)
            : [];
          const draft = rejectionDraft?.listingId === listing.id ? rejectionDraft : null;
          const reasonLength = draft?.note.trim().length ?? 0;
          const reasonTooLong = reasonLength > COMMUNITY_OFFER_MODERATION_NOTE_MAX_LENGTH;
          const rejectDisabled = isDeciding || reasonLength === 0 || reasonTooLong;
          return (
            <View key={listing.id} style={{ backgroundColor: colors.surface, borderWidth: 0.5, borderColor: colors.border, borderRadius: 14, padding: 14, marginTop: 14 }}>
              <Text style={{ color: colors.foreground, fontWeight: "800", fontSize: 17 }}>{listing.title}</Text>
              <Text style={{ color: colors.muted, fontSize: 12, marginTop: 3 }}>Offer #{listing.id}</Text>
              <Text style={{ color: colors.muted, fontSize: 12, marginTop: 3 }}>Operating zone: {operatingZone || "Unavailable"}</Text>
              <Text style={{ color: colors.muted, fontSize: 12, marginTop: 3 }}>{listing.offerType.replace("_", " ")} · {listing.category || "LEGACY / UNCLASSIFIED"} · {listing.itemCondition || "condition missing"}</Text>
              {listing.offerType === "fixed_price" && (
                <Text style={{ color: colors.foreground, fontWeight: "600", marginTop: 4 }}>
                  {recordedPrice ? `Original price: ${recordedPrice}` : "Offer price unavailable"}
                </Text>
              )}
              {listing.description ? <Text style={{ color: colors.foreground, marginTop: 8 }}>{listing.description}</Text> : null}

              <Text style={{ color: colors.muted, fontSize: 12, marginTop: 10 }}>
                {images.length > 0
                  ? `Item photos on record: ${images.length}`
                  : "No item photos are recorded."}
              </Text>
              {images.length > 0 && (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 6 }}>
                  {images.map((url, index) => (
                    <ModerationPhotoThumbnail
                      key={`${url}-${index}`}
                      url={url}
                      token={token}
                      apiBaseUrl={apiBaseUrl}
                      number={index + 1}
                      onOpen={() => setPreview({ listingId: listing.id, url, number: index + 1, token })}
                    />
                  ))}
                </ScrollView>
              )}
              {approvalBlock && (
                <Text style={{ color: colors.error, fontWeight: "700", fontSize: 12, marginTop: 8 }}>
                  {approvalBlock}
                </Text>
              )}
              <Text style={{ color: colors.muted, fontSize: 11, marginTop: 3 }}>
                {Number.isFinite(expiresAt.getTime()) ? `Offer expiry: ${expiresAt.toLocaleString()}` : "Offer expiry unavailable"}
              </Text>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityState={{ expanded: declarationsExpanded }}
                onPress={() => setExpandedDeclarationsId(declarationsExpanded ? null : listing.id)}
                style={{ minHeight: 44, justifyContent: "center" }}
              >
                <Text style={{ color: colors.primary, fontWeight: "600" }}>
                  {declarationsExpanded ? "Hide seller declarations" : "View seller declarations"}
                </Text>
              </TouchableOpacity>
              {declarationsExpanded && (
                <View style={{ backgroundColor: colors.background, borderRadius: 10, padding: 10, gap: 5 }}>
                  <Text style={{ color: colors.muted, fontSize: 11 }}>
                    Policy version: {listing.policyVersion || "Unavailable"}
                  </Text>
                  <Text style={{ color: colors.muted, fontSize: 11 }}>
                    Poster attestation time: {hasAttestationTime ? attestedAt.toLocaleString() : "Unavailable"}
                  </Text>
                  {MARKETPLACE_LISTING_DECLARATIONS.map(({ key, label }) => {
                    const value = listing.attestationData?.[key];
                    return (
                      <Text key={key} style={{ color: value === true ? colors.foreground : colors.error, fontSize: 12 }}>
                        {label}: {value === true ? "Confirmed" : value === false ? "Not confirmed" : "Not recorded"}
                      </Text>
                    );
                  })}
                </View>
              )}

              {foodFields.length > 0 && (
                <View style={{ backgroundColor: colors.background, borderRadius: 10, padding: 10, marginTop: 10 }}>
                  <Text style={{ color: colors.foreground, fontWeight: "700" }}>Food / consumption declarations</Text>
                  {foodFields.map(({ label, value }) => (
                    <Text key={label} style={{ color: value ? colors.foreground : colors.error, fontSize: 12, marginTop: 4 }}>
                      {label}: {value || "Not recorded"}
                    </Text>
                  ))}
                </View>
              )}

              {confirmingApproval && (
                <Text accessibilityLiveRegion="polite" style={{ color: colors.foreground, marginTop: 12 }}>
                  Approving offer #{listing.id} makes it available to eligible Marketplace buyers in {operatingZone || "its operating zone"}.
                </Text>
              )}

              {draft ? (
                <View style={{ marginTop: 12 }}>
                  <TextInput
                    accessibilityLabel="Rejection reason"
                    value={draft.note}
                    editable={!isDeciding}
                    onChangeText={(note) => {
                      if (decisionInFlight.current) return;
                      setRejectionDraft((current) => current?.listingId === listing.id ? { ...current, note } : current);
                    }}
                    placeholder="Required rejection reason"
                    placeholderTextColor={colors.muted}
                    multiline
                    style={{ backgroundColor: colors.background, color: colors.foreground, borderRadius: 10, padding: 11, minHeight: 65, textAlignVertical: "top" }}
                  />
                  <Text style={{ color: colors.muted, fontSize: 12, marginTop: 4 }}>
                    {reasonLength}/{COMMUNITY_OFFER_MODERATION_NOTE_MAX_LENGTH} characters
                  </Text>
                  {reasonTooLong && (
                    <Text accessibilityLiveRegion="polite" style={{ color: colors.error, fontSize: 12 }}>
                      Shorten the reason to continue.
                    </Text>
                  )}
                  {typeof listing.shareRejectionReason === "boolean" && (
                    <TouchableOpacity
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: draft.shareWithSeller === true, disabled: isDeciding }}
                      disabled={isDeciding}
                      onPress={() => setRejectionDraft((current) => !decisionInFlight.current && current?.listingId === listing.id
                        ? { ...current, shareWithSeller: !current.shareWithSeller } : current)}
                      style={{ minHeight: 44, justifyContent: "center" }}
                    >
                      <Text style={{ color: colors.primary }}>
                        {draft.shareWithSeller ? "✓ " : "○ "}Share this reason with the seller
                      </Text>
                    </TouchableOpacity>
                  )}
                  <View style={{ flexDirection: "row", marginTop: 8 }}>
                    <TouchableOpacity accessibilityRole="button" disabled={isDeciding}
                      onPress={() => { if (!decisionInFlight.current) setRejectionDraft(null); }}
                      style={{ flex: 1, padding: 11, alignItems: "center" }}>
                      <Text style={{ color: colors.muted }}>Cancel</Text>
                    </TouchableOpacity>
                    <TouchableOpacity accessibilityRole="button" accessibilityState={{ disabled: rejectDisabled }}
                      disabled={rejectDisabled} onPress={() => void moderateListing(listing.id, "reject")}
                      style={{ flex: 1, backgroundColor: colors.error, borderRadius: 10, padding: 11, alignItems: "center", opacity: rejectDisabled ? 0.45 : 1 }}>
                      <Text style={{ color: "#fff", fontWeight: "700" }}>Confirm rejection</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ) : (
                <View style={{ flexDirection: "row", marginTop: 12 }}>
                  <TouchableOpacity
                    accessibilityRole="button"
                    disabled={isDeciding}
                    onPress={() => {
                      if (decisionInFlight.current) return;
                      setApprovalConfirmation(null);
                      if (!confirmingApproval) setRejectionDraft({ listingId: listing.id, note: "", shareWithSeller: false });
                    }}
                    style={{ flex: 1, borderWidth: 1, borderColor: confirmingApproval ? colors.border : colors.error, borderRadius: 10, padding: 11, alignItems: "center", marginRight: 8 }}
                  >
                    <Text style={{ color: confirmingApproval ? colors.foreground : colors.error, fontWeight: "700" }}>
                      {confirmingApproval ? "Cancel approval" : "Reject"}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityState={{ disabled: approveDisabled }}
                    disabled={approveDisabled}
                    onPress={() => {
                      if (!isFocused || !queueReady || !isCurrentSession(token) || decisionInFlight.current) return;
                      const block = communityOfferApprovalBlock(listing);
                      if (block) {
                        setClock(Date.now());
                        return Alert.alert("Moderation blocked", block);
                      }
                      if (!confirmingApproval) {
                        setApprovalConfirmation({ listingId: listing.id, queueUpdatedAt: pending.dataUpdatedAt, token });
                        return;
                      }
                      setApprovalConfirmation(null);
                      void moderateListing(listing.id, "approve");
                    }}
                    style={{ flex: 1, backgroundColor: colors.success, borderRadius: 10, padding: 11, alignItems: "center", opacity: approveDisabled ? 0.45 : 1 }}
                  >
                    <Text style={{ color: "#fff", fontWeight: "700" }}>
                      {confirmingApproval ? "Confirm approval" : "Approve"}
                    </Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          );
        })}
      </ScrollView>
      {preview && previewAvailable && (
        <ModerationPhotoPreview
          url={preview.url}
          token={token}
          apiBaseUrl={apiBaseUrl}
          listingId={preview.listingId}
          number={preview.number}
          total={previewImages.length}
          onPhotoChange={showPreviewPhoto}
          onClose={() => setPreview(null)}
        />
      )}
    </ScreenContainer>
  );
}
