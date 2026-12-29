import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, AppState, FlatList, Modal, ScrollView, Text, TouchableOpacity, View } from "react-native";
import { Image } from "expo-image";
import { useFocusEffect, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import type { inferRouterOutputs } from "@trpc/server";
import { ScreenContainer } from "@/components/screen-container";
import { MarketplaceReadError } from "@/components/marketplace-read-error";
import { CommunityFoodAcknowledgement } from "@/components/community-food-acknowledgement";
import { getApiBaseUrl } from "@/constants/oauth";
import { useColors } from "@/hooks/use-colors";
import { useDropiAuth } from "@/lib/auth-context";
import { formatStoredCommunityOfferPrice } from "@/lib/community-offer-pricing";
import { communityOfferConditionLabel, communityOfferExpiryLabel, communityOfferFoodFields, visibleCommunityOffers } from "@/lib/community-offer-visibility";
import { DELIVERY_MODE_INFO } from "@/lib/marketplace-data";
import { publicCommunityOfferPhotoUris } from "@/lib/p2p-media-url";
import { trpc } from "@/lib/trpc";
import type { AppRouter } from "@/server/routers";
import { getMarketplaceCategoryPolicy, MARKETPLACE_CATEGORY_POLICIES } from "@/shared/marketplace-policy";

type MarketplaceProduct = {
  id: number;
  storeId: number;
  name: string;
  price: string | number;
  currency: string;
  category: string;
  weight: string | number;
  zone: string;
  deliveryModes: unknown;
};

type CommunityOffer = inferRouterOutputs<AppRouter>["p2p"]["publicCommunityOffers"]["offers"][number];

function CommunityOfferPhoto({ uri, number }: { uri: string; number: number }) {
  const [failed, setFailed] = useState(false);
  return failed ? (
    <TouchableOpacity accessibilityRole="button" className="min-h-11 justify-center" onPress={() => setFailed(false)}>
      <Text className="font-semibold text-primary">Retry photo {number}</Text>
    </TouchableOpacity>
  ) : (
    <Image
      accessible
      accessibilityLabel={`Seller photo ${number}`}
      source={{ uri }}
      cachePolicy="none"
      contentFit="contain"
      style={{ height: 240, width: "100%", marginTop: 8 }}
      onError={() => setFailed(true)}
    />
  );
}

function CommunityOfferDetails({ listingId, offer, checking, unavailableMessage, onRetry, onClose, onRecheck }: {
  listingId: number;
  offer: CommunityOffer | undefined;
  checking: boolean;
  unavailableMessage: string;
  onRetry?: () => void;
  onClose: () => void;
  onRecheck: () => void;
}) {
  const colors = useColors();
  const { user, isDemo, isPhantom } = useDropiAuth();
  const category = offer?.category ? getMarketplaceCategoryPolicy(offer.category) : null;
  const isFood = category?.id === "food-groceries";
  const fields = communityOfferFoodFields(offer?.foodSafety, offer?.itemCondition);
  const hasMissingDeclarations = fields.some(({ value }) => !value);
  const photos = publicCommunityOfferPhotoUris(offer?.imageUrls, getApiBaseUrl());

  return (
    <Modal animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} accessibilityViewIsModal>
        <View className="flex-row items-center gap-4 border-b border-border px-5 py-3">
          <Text accessibilityRole="header" className="flex-1 text-lg font-bold text-foreground">Community offer details</Text>
          <TouchableOpacity accessibilityRole="button" onPress={onClose} className="min-h-11 justify-center px-2">
            <Text className="font-semibold text-primary">Close</Text>
          </TouchableOpacity>
        </View>
        <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 36 }}>
          <Text className="mb-2 text-sm text-muted">Offer #{listingId}</Text>
          {checking ? (
            <Text accessibilityLiveRegion="polite" className="text-sm text-muted">Checking offer availability…</Text>
          ) : offer ? (
            <>
              <Text accessibilityRole="header" className="text-xl font-bold text-foreground">{offer.title}</Text>
              {offer.offerType === "fixed_price" ? (
                <Text className="mt-1 font-semibold text-primary">
                  {formatStoredCommunityOfferPrice(offer.fixedPrice, offer.currency) ?? "Offer price unavailable"}
                </Text>
              ) : (
                <Text className="mt-1 text-sm text-muted">
                  {offer.offerType === "donation" ? "Donation" : "Free transfer"}
                </Text>
              )}
              <Text className="mt-1 text-sm text-muted">{communityOfferExpiryLabel(offer.expiresAt)}</Text>
              {category && <Text className="mt-1 text-sm text-muted">{category.label}</Text>}
              <View className="mt-3">
                <Text className="text-sm font-semibold text-foreground">Item condition</Text>
                <Text className="mt-1 text-sm text-foreground">{communityOfferConditionLabel(offer.itemCondition)}</Text>
              </View>
              {!!offer.description?.trim() && (
                <Text className="mt-3 text-sm text-foreground">{offer.description.trim()}</Text>
              )}
              {isFood && (
                <>
                  <Text accessibilityRole="header" className="mt-4 font-semibold text-foreground">Food declarations</Text>
                  <Text className="mt-2 text-sm text-muted">Food information provided by the seller.</Text>
                  {hasMissingDeclarations && (
                    <Text accessibilityLiveRegion="polite" className="mt-3 text-sm font-semibold text-foreground">
                      Some required food declarations are missing. Treat the missing details as unknown.
                    </Text>
                  )}
                  {fields.map(({ label, value }) => (
                    <View key={label} className="mt-4">
                      <Text className="text-sm font-semibold text-foreground">{label}</Text>
                      <Text className="mt-1 text-sm text-foreground">{value || "Not provided"}</Text>
                    </View>
                  ))}
                  {!isDemo && !isPhantom && user?.dropiRole === "customer" && user.channel === "C1"
                    && offer.foodDisclosureRevision && !hasMissingDeclarations && (
                      <CommunityFoodAcknowledgement
                        key={`${user.id}:${offer.zone}:${offer.id}:${offer.foodDisclosureRevision}`}
                        listingId={offer.id}
                        viewerId={user.id}
                        zone={offer.zone}
                        disclosureRevision={offer.foodDisclosureRevision}
                        onRecheck={onRecheck}
                      />
                    )}
                </>
              )}
              <Text accessibilityRole="header" className="mt-4 font-semibold text-foreground">Seller photos</Text>
              {photos.length === 0 && <Text className="mt-1 text-sm text-muted">No photos available.</Text>}
              {photos.map((uri, index) => <CommunityOfferPhoto key={uri} uri={uri} number={index + 1} />)}
            </>
          ) : (
            <View>
              <Text accessibilityLiveRegion="polite" className="text-sm text-muted">{unavailableMessage}</Text>
              {onRetry && (
                <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Retry offer #${listingId}`} className="mt-2 min-h-11 self-start justify-center" onPress={onRetry}>
                  <Text className="font-semibold text-primary">Retry offer details</Text>
                </TouchableOpacity>
              )}
            </View>
          )}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

function ProductCard({ product, onPress }: { product: MarketplaceProduct; onPress: () => void }) {
  const colors = useColors();
  const modes = Array.isArray(product.deliveryModes) ? product.deliveryModes.filter((mode): mode is string => typeof mode === "string") : [];
  return (
    <TouchableOpacity
      onPress={onPress}
      style={{ backgroundColor: colors.surface, borderRadius: 16, padding: 14, marginBottom: 12, borderWidth: 0.5, borderColor: colors.border }}
      activeOpacity={0.7}
    >
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <View style={{ width: 52, height: 52, borderRadius: 12, backgroundColor: colors.background, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ fontSize: 24 }}>📦</Text>
        </View>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={{ fontSize: 15, fontWeight: "700", color: colors.foreground }} numberOfLines={1}>{product.name}</Text>
          <Text style={{ fontSize: 12, color: colors.muted, marginTop: 2 }}>{product.category}</Text>
          <Text style={{ fontSize: 16, fontWeight: "700", color: colors.primary, marginTop: 4 }}>
            {product.currency} {Number(product.price).toFixed(2)}
          </Text>
        </View>
      </View>
      {modes.length > 0 && (
        <View style={{ marginTop: 10 }}>
          <Text style={{ fontSize: 10, color: colors.muted, fontWeight: "600" }}>Possible delivery modes</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 4 }}>
            {modes.map((mode) => {
              const modeInfo = DELIVERY_MODE_INFO[mode as keyof typeof DELIVERY_MODE_INFO];
              return (
                <View key={mode} style={{ backgroundColor: colors.background, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4, marginRight: 6, marginTop: 4 }}>
                  <Text style={{ fontSize: 10, color: colors.muted }}>
                    {modeInfo ? `${modeInfo.icon} ${modeInfo.label}` : mode}
                  </Text>
                </View>
              );
            })}
          </View>
          <Text style={{ fontSize: 9, color: colors.muted, marginTop: 6 }}>
            Final delivery method is confirmed only after DROPi validates operational eligibility.
          </Text>
        </View>
      )}
    </TouchableOpacity>
  );
}

const COMMUNITY_PAGE_SIZE = 10;
const PRODUCT_PAGE_SIZE = 50;

export default function MarketplaceScreen() {
  const colors = useColors();
  const router = useRouter();
  const { user } = useDropiAuth();
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [productPage, setProductPage] = useState<{ zone: string; viewerId: number | undefined; offset: number } | null>(null);
  const [offerSelection, setOfferSelection] = useState<{ id: number; zone: string; viewerId: number } | null>(null);
  const [offerClock, setOfferClock] = useState(Date.now);
  const [offerPage, setOfferPage] = useState<{ zone: string; viewerId: number | undefined; offset: number } | null>(null);
  const zone = user?.zone?.trim() || "";
  const viewerId = user?.id;

  const productOffset = productPage?.zone === zone && productPage.viewerId === viewerId ? productPage.offset : 0;
  const productsQuery = trpc.product.listActive.useQuery(
    { zone, category: selectedCategory || undefined, limit: PRODUCT_PAGE_SIZE, offset: productOffset },
    { enabled: Boolean(zone) },
  );
  const { refetch: refetchProducts } = productsQuery;
  const communityOffset = offerPage?.zone === zone && offerPage.viewerId === viewerId ? offerPage.offset : 0;
  const communityQuery = trpc.p2p.publicCommunityOffers.useQuery(
    { zone, limit: COMMUNITY_PAGE_SIZE, offset: communityOffset },
    { enabled: Boolean(zone) },
  );
  const { refetch: refetchCommunityOffers } = communityQuery;
  const openOfferId = offerSelection?.zone === zone && offerSelection.viewerId === viewerId
    ? offerSelection.id
    : null;
  const offerDetailQuery = trpc.p2p.publicCommunityOffers.useQuery(
    { zone, listingId: openOfferId ?? undefined, limit: 1, offset: 0 },
    { enabled: Boolean(zone) && openOfferId !== null, refetchOnMount: "always", staleTime: 0 },
  );
  const { refetch: refetchOfferDetail } = offerDetailQuery;
  const communityUnavailable = communityQuery.isError || communityQuery.isPaused;
  const communityRefreshing = communityQuery.isFetching;
  const hasNextCommunityPage = communityQuery.isSuccess && !communityUnavailable && !communityRefreshing
    && communityOffset + COMMUNITY_PAGE_SIZE < communityQuery.data.total;
  const offerDetailUnavailable = offerDetailQuery.isError || offerDetailQuery.isPaused;
  const checkingOfferDetail = !offerDetailQuery.isPaused && (
    offerDetailQuery.isFetching || (!offerDetailQuery.isError && !offerDetailQuery.isFetchedAfterMount)
  );

  const productsUnavailable = productsQuery.isError || productsQuery.isPaused;
  const catalogue = productsQuery.isSuccess && !productsUnavailable ? productsQuery.data : undefined;
  const productPageOutOfRange = !!catalogue && productOffset > 0 && productOffset >= catalogue.total;
  const hasNextProductPage = !!catalogue && !productsQuery.isFetching
    && productOffset + PRODUCT_PAGE_SIZE < catalogue.total;
  const products: MarketplaceProduct[] = catalogue?.products ?? [];
  const { offers: communityOffers, nextExpiry: listExpiry } = visibleCommunityOffers(
    communityQuery.isSuccess && !communityUnavailable ? communityQuery.data.offers : [],
    Math.max(offerClock, communityQuery.dataUpdatedAt),
  );
  const { offers: [selectedOffer], nextExpiry: panelExpiry } = visibleCommunityOffers(
    offerDetailQuery.isSuccess && !offerDetailUnavailable
      ? offerDetailQuery.data.offers.filter((offer) => offer.id === openOfferId)
      : [],
    Math.max(offerClock, offerDetailQuery.dataUpdatedAt),
  );
  const nextExpiry = Math.min(listExpiry ?? Infinity, panelExpiry ?? Infinity);

  useEffect(() => {
    if (!Number.isFinite(nextExpiry)) return;
    // Native and web timers use a signed 32-bit millisecond delay.
    const delay = Math.min(2_147_483_647, Math.max(0, nextExpiry - Date.now()));
    const timer = setTimeout(() => setOfferClock(Date.now()), delay);
    return () => clearTimeout(timer);
  }, [nextExpiry, offerClock]);

  useFocusEffect(useCallback(() => {
    if (!zone || viewerId == null) return;
    setOfferClock(Date.now());
    void refetchCommunityOffers({ cancelRefetch: false });
    void refetchProducts({ cancelRefetch: false });
    // The selection belongs to this visit and to the account and zone it opened in.
    return () => setOfferSelection(null);
  }, [zone, viewerId, refetchCommunityOffers, refetchProducts]));

  useFocusEffect(useCallback(() => {
    if (!zone) return;
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") return;
      setOfferClock(Date.now());
      if (openOfferId !== null) {
        void refetchOfferDetail({ cancelRefetch: false });
      } else {
        void refetchCommunityOffers({ cancelRefetch: false });
      }
      void refetchProducts({ cancelRefetch: false });
    });
    return () => subscription.remove();
  }, [zone, openOfferId, refetchCommunityOffers, refetchOfferDetail, refetchProducts]));

  function closeOfferDetails() {
    setOfferClock(Date.now());
    void refetchCommunityOffers({ cancelRefetch: false });
    setOfferSelection(null);
  }

  function selectProductCategory(category: string | null) {
    setSelectedCategory(category);
    setProductPage(null);
  }

  return (
    <ScreenContainer>
      <View style={{ flex: 1 }}>
        <View style={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: 12 }}>
          <Text style={{ fontSize: 28, fontWeight: "800", color: colors.foreground }}>Marketplace</Text>
          <Text style={{ fontSize: 13, color: colors.muted, marginTop: 4 }}>Controlled C1 public offer layer</Text>
        </View>

        {!zone ? (
          <View style={{ marginHorizontal: 20, backgroundColor: colors.surface, borderRadius: 12, padding: 16, borderWidth: 0.5, borderColor: colors.border }}>
            <Text style={{ color: colors.foreground, fontWeight: "700" }}>Operating zone required</Text>
            <Text style={{ color: colors.muted, marginTop: 6 }}>Set a C1 operating zone on your account before browsing Marketplace availability.</Text>
          </View>
        ) : (
          <>
            <View style={{ paddingHorizontal: 20, marginBottom: 12 }}>
              <View style={{ flexDirection: "row", alignItems: "center", backgroundColor: colors.primary + "10", borderRadius: 10, padding: 10 }}>
                <Text style={{ fontSize: 14 }}>📍</Text>
                <Text style={{ fontSize: 12, color: colors.primary, fontWeight: "600", marginLeft: 6 }}>{zone}</Text>
                {catalogue && !productsQuery.isFetching && (
                  <Text style={{ fontSize: 11, color: colors.muted, marginLeft: 8 }}>• {catalogue.total} available products</Text>
                )}
              </View>
            </View>

            <View style={{ marginBottom: 12 }}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 20 }}>
                <TouchableOpacity
                  onPress={() => selectProductCategory(null)}
                  style={{ backgroundColor: selectedCategory === null ? colors.primary : colors.surface, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 8, marginRight: 8 }}
                >
                  <Text style={{ color: selectedCategory === null ? "#fff" : colors.foreground, fontSize: 12, fontWeight: "600" }}>All</Text>
                </TouchableOpacity>
                {MARKETPLACE_CATEGORY_POLICIES.map((category) => (
                  <TouchableOpacity
                    key={category.id}
                    onPress={() => selectProductCategory(selectedCategory === category.label ? null : category.label)}
                    style={{ backgroundColor: selectedCategory === category.label ? colors.primary : colors.surface, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 8, marginRight: 8 }}
                  >
                    <Text style={{ color: selectedCategory === category.label ? "#fff" : colors.foreground, fontSize: 12, fontWeight: "600" }}>{category.label}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>

            <View style={{ paddingHorizontal: 20, marginBottom: 12, flexDirection: "row", gap: 8 }}>
              <TouchableOpacity onPress={() => router.push("/cart" as any)} style={{ flex: 1, backgroundColor: colors.surface, borderRadius: 12, paddingVertical: 11, alignItems: "center", borderWidth: 0.5, borderColor: colors.border }}>
                <Text style={{ color: colors.foreground, fontWeight: "700" }}>🛒 Cart</Text>
              </TouchableOpacity>
              {user?.dropiRole === "customer" && (
                <TouchableOpacity onPress={() => router.push("/p2p" as any)} style={{ flex: 1, backgroundColor: colors.surface, borderRadius: 12, paddingVertical: 11, alignItems: "center", borderWidth: 0.5, borderColor: colors.border }}>
                  <Text style={{ color: colors.foreground, fontWeight: "700" }}>🤝 P2P</Text>
                </TouchableOpacity>
              )}
            </View>

            <FlatList
              data={products}
              keyExtractor={(item) => String(item.id)}
              contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 24 }}
              renderItem={({ item }) => <ProductCard product={item} onPress={() => router.push(`/product/${item.id}` as any)} />}
              refreshing={productsQuery.isFetching || communityQuery.isFetching}
              onRefresh={() => { void productsQuery.refetch(); void communityQuery.refetch(); }}
              ListHeaderComponent={(
                <View style={{ marginBottom: 14 }}>
                  <Text accessibilityRole="header" style={{ fontSize: 15, fontWeight: "700", color: colors.foreground, marginBottom: 8 }}>Community offers</Text>
                  {(communityOffset > 0 || hasNextCommunityPage) && (
                    <View className="mb-2 flex-row flex-wrap items-center gap-x-3">
                      {communityOffset > 0 && (
                        <TouchableOpacity accessibilityRole="button" className="min-h-11 justify-center"
                          onPress={() => setOfferPage({ zone, viewerId, offset: communityOffset - COMMUNITY_PAGE_SIZE })}>
                          <Text className="font-semibold text-primary">Previous offers</Text>
                        </TouchableOpacity>
                      )}
                      <Text accessibilityLiveRegion="polite" className="text-sm text-muted">
                        Page {communityOffset / COMMUNITY_PAGE_SIZE + 1}
                      </Text>
                      {hasNextCommunityPage && (
                        <TouchableOpacity accessibilityRole="button" className="min-h-11 justify-center"
                          onPress={() => setOfferPage({ zone, viewerId, offset: communityOffset + COMMUNITY_PAGE_SIZE })}>
                          <Text className="font-semibold text-primary">Next offers</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  )}
                  {communityUnavailable ? (
                    <View className="bg-surface border border-border rounded-xl px-3 py-2">
                      <Text accessibilityLiveRegion="polite" className="text-sm text-muted">Community offers could not be loaded.</Text>
                      <TouchableOpacity
                        accessibilityRole="button"
                        accessibilityState={{ disabled: communityQuery.isFetching }}
                        disabled={communityQuery.isFetching}
                        onPress={() => void communityQuery.refetch()}
                        className="min-h-11 self-start justify-center"
                      >
                        <Text className="font-semibold text-primary">
                          {communityQuery.isFetching ? "Retrying…" : "Retry community offers"}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  ) : communityQuery.isPending || communityRefreshing ? (
                    <ActivityIndicator accessibilityLabel="Loading community offers" color={colors.primary} />
                  ) : communityOffers.length === 0 ? (
                    <Text className="text-sm text-muted">
                      {communityOffset === 0 ? "No current community offers to show." : "No current offers on this page."}
                    </Text>
                  ) : null}
                  {!communityRefreshing && communityOffers.map((offer) => (
                    <View key={offer.id} style={{ backgroundColor: colors.surface, borderRadius: 12, padding: 12, marginBottom: 8, borderWidth: 0.5, borderColor: colors.border }}>
                      <Text style={{ color: colors.foreground, fontWeight: "700" }}>{offer.title}</Text>
                      <Text className="mt-1 text-xs text-muted">Offer #{offer.id}</Text>
                      <Text style={{ color: colors.muted, fontSize: 11, marginTop: 3 }}>{offer.offerType.replace("_", " ")} • {communityOfferExpiryLabel(offer.expiresAt)}</Text>
                      {offer.offerType === "fixed_price" && (
                        <Text style={{ color: colors.primary, fontWeight: "700", marginTop: 4 }}>{formatStoredCommunityOfferPrice(offer.fixedPrice, offer.currency) ?? "Offer price unavailable"}</Text>
                      )}
                      <TouchableOpacity
                        accessibilityRole="button"
                        accessibilityLabel={`View offer details for ${offer.title}, offer #${offer.id}`}
                        onPress={() => {
                          if (viewerId == null) return;
                          setOfferClock(Date.now());
                          setOfferSelection({ id: offer.id, zone, viewerId });
                        }}
                        className="mt-2 min-h-11 self-start justify-center"
                      >
                        <Text className="text-sm font-semibold text-primary">View offer details</Text>
                      </TouchableOpacity>
                    </View>
                  ))}
                  {!productPageOutOfRange && (productOffset > 0 || hasNextProductPage) && (
                    <View className="mt-3 flex-row flex-wrap items-center gap-x-3">
                      {productOffset > 0 && (
                        <TouchableOpacity accessibilityRole="button" className="min-h-11 justify-center"
                          onPress={() => setProductPage({ zone, viewerId, offset: productOffset - PRODUCT_PAGE_SIZE })}>
                          <Text className="font-semibold text-primary">Previous products</Text>
                        </TouchableOpacity>
                      )}
                      <Text accessibilityLiveRegion="polite" className="text-sm text-muted">
                        Product page {productOffset / PRODUCT_PAGE_SIZE + 1}
                      </Text>
                      {hasNextProductPage && (
                        <TouchableOpacity accessibilityRole="button" className="min-h-11 justify-center"
                          onPress={() => setProductPage({ zone, viewerId, offset: productOffset + PRODUCT_PAGE_SIZE })}>
                          <Text className="font-semibold text-primary">Next products</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  )}
                </View>
              )}
              ListEmptyComponent={productsUnavailable ? (
                <MarketplaceReadError
                  message="Marketplace products could not be loaded."
                  retryLabel="Retry products"
                  retrying={productsQuery.isFetching}
                  onRetry={() => void productsQuery.refetch({ cancelRefetch: false })}
                />
              ) : productsQuery.isPending || productsQuery.isFetching ? (
                <ActivityIndicator accessibilityLabel="Loading products" style={{ marginTop: 30 }} />
              ) : (
                <View style={{ alignItems: "center", paddingTop: 40 }}>
                  <Text style={{ fontSize: 36 }}>🔍</Text>
                  <Text accessibilityLiveRegion="polite" style={{ fontSize: 14, color: colors.muted, marginTop: 8 }}>
                    {productPageOutOfRange
                      ? "This product page is no longer available."
                      : "No eligible products match the current selection."}
                  </Text>
                  {productPageOutOfRange && (
                    <TouchableOpacity accessibilityRole="button" className="min-h-11 justify-center"
                      onPress={() => setProductPage(null)}>
                      <Text className="font-semibold text-primary">Back to first product page</Text>
                    </TouchableOpacity>
                  )}
                </View>
              )}
            />
          </>
        )}
      </View>
      {zone && openOfferId !== null && (
        <CommunityOfferDetails
          listingId={openOfferId}
          offer={selectedOffer}
          checking={checkingOfferDetail}
          unavailableMessage={offerDetailUnavailable ? "This offer could not be checked." : "This offer is no longer available."}
          onRetry={offerDetailUnavailable ? () => void refetchOfferDetail({ cancelRefetch: false }) : undefined}
          onClose={closeOfferDetails}
          onRecheck={() => void refetchOfferDetail({ cancelRefetch: false })}
        />
      )}
    </ScreenContainer>
  );
}
