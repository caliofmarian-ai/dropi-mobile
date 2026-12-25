/**
 * Merchant Product Detail Screen
 * 
 * Shows listing details and allows the owner to prepare or correct a product before review.
 */
import { useCallback, useRef, useState } from "react";
import { Text, View, TouchableOpacity, ScrollView, ActivityIndicator, Alert, TextInput } from "react-native";
import { useFocusEffect, useRouter, useLocalSearchParams } from "expo-router";
import { MarketplaceProductPhoto } from "@/components/marketplace-product-photo";
import { MarketplaceReadError } from "@/components/marketplace-read-error";
import { getApiBaseUrl } from "@/constants/oauth";
import { managedProductPhotoSource } from "@/lib/marketplace-product-photo-source";
import { ScreenContainer } from "@/components/screen-container";
import { useRefreshOnForeground } from "@/hooks/use-refresh-on-foreground";
import { trpc } from "@/lib/trpc";
import { safeGoBack } from "@/lib/safe-back";
import { useDropiAuth } from "@/lib/auth-context";
import { TRPCClientError } from "@trpc/client";
import { parseFixedPrice } from "@/shared/fiat-currency";
import {
  getMarketplaceDroneParcelFit, isMarketplaceReviewableProductStatus, MARKETPLACE_CATEGORY_POLICIES,
  MARKETPLACE_MAX_IMAGE_BYTES, parseMarketplaceParcelInputs, type MarketplaceReviewableProductStatus,
} from "@/shared/marketplace-policy";

const STATUS_COLORS: Record<string, string> = {
  approved: "#10B981",
  pending_review: "#F59E0B",
  draft: "#6B7280",
  rejected: "#EF4444",
  suspended: "#DC2626",
};

const STATUS_LABELS: Record<string, string> = {
  approved: "Live",
  pending_review: "In Review",
  draft: "Draft",
  rejected: "Rejected",
  suspended: "Suspended",
};

const DELIVERY_ICONS: Record<string, { icon: string; color: string; label: string }> = {
  terrestrial: { icon: "🚗", color: "#3B82F6", label: "Ground" },
  drone: { icon: "🚁", color: "#8B5CF6", label: "Drone parcel limits" },
  multimodal: { icon: "🔄", color: "#10B981", label: "Ground and drone" },
};

const PARCEL_FIELDS = [
  ["weight", "Weight (grams)"],
  ["l", "Length (cm)"],
  ["w", "Width (cm)"],
  ["h", "Height (cm)"],
] as const;

type ParcelEdit = {
  viewerId: number;
  productId: number;
  status: MarketplaceReviewableProductStatus;
  listing?: { name: string; description: string; price: string; category: string };
  fields: Record<(typeof PARCEL_FIELDS)[number][0], string>;
};

export default function MerchantProductDetailScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user, loading, token, isCurrentSession } = useDropiAuth();
  const productId = Number(id);
  const viewerId = user?.id;
  const canReadProduct = !loading && viewerId !== undefined && Number.isSafeInteger(productId) && productId > 0;
  const [deleting, setDeleting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const submissionInFlight = useRef(false);
  const savingMeasurements = useRef(false);
  const [parcelEdit, setParcelEdit] = useState<ParcelEdit | null>(null);
  const photoInFlight = useRef(false);
  const [savingPhoto, setSavingPhoto] = useState(false);

  const utils = trpc.useUtils();
  const productQuery = trpc.product.getOwnedById.useQuery(
    { id: productId, viewerId },
    { enabled: canReadProduct, refetchOnMount: "always", staleTime: 0, retry: false },
  );
  const { refetch: refetchProduct } = productQuery;
  const refreshProduct = useCallback(() => {
    void refetchProduct({ cancelRefetch: false });
  }, [refetchProduct]);
  useFocusEffect(useCallback(() => {
    if (canReadProduct) refreshProduct();
  }, [canReadProduct, productId, refreshProduct, viewerId]));
  useRefreshOnForeground(canReadProduct, refreshProduct);
  const submitMutation = trpc.product.submitForReview.useMutation();
  const removeMutation = trpc.product.remove.useMutation();
  const updateMutation = trpc.product.update.useMutation();
  const draftPhotoMutation = trpc.product.saveDraftPhoto.useMutation();

  const product = canReadProduct && productQuery.isSuccess ? productQuery.data : undefined;
  const checking = canReadProduct && !productQuery.isPaused && (productQuery.isFetching || !productQuery.isFetchedAfterMount);
  const back = (
    <TouchableOpacity accessibilityRole="button" className="min-h-11 justify-center" onPress={() => safeGoBack(router)}>
      <Text className="text-primary font-medium">Go Back</Text>
    </TouchableOpacity>
  );

  if (loading || checking) {
    return (
      <ScreenContainer className="items-center justify-center gap-3 px-6">
        <ActivityIndicator size="large" accessibilityLabel="Checking product" />
        {back}
      </ScreenContainer>
    );
  }

  if (!canReadProduct) {
    return (
      <ScreenContainer className="items-center justify-center gap-3 px-6">
        <Text className="text-muted">{viewerId === undefined ? "Sign in to view this product." : "Invalid product reference."}</Text>
        {back}
      </ScreenContainer>
    );
  }

  if (productQuery.isError || productQuery.isPaused || product === undefined) {
    return (
      <ScreenContainer className="justify-center gap-3 px-6">
        <MarketplaceReadError
          message="Product status unavailable"
          retryLabel="Retry product"
          retrying={productQuery.isFetching}
          onRetry={refreshProduct}
        />
        {back}
      </ScreenContainer>
    );
  }

  if (product === null) {
    return (
      <ScreenContainer className="items-center justify-center px-6">
        <Text style={{ fontSize: 48, marginBottom: 12 }}>🔍</Text>
        <Text className="text-lg font-semibold text-foreground">Product Not Found</Text>
        {back}
      </ScreenContainer>
    );
  }

  const editableStatus = isMarketplaceReviewableProductStatus(product.status) ? product.status : null;
  const editing = parcelEdit && parcelEdit.status === editableStatus && parcelEdit.viewerId === viewerId &&
    parcelEdit.productId === product.id ? parcelEdit : null;
  const listingEdit = editing?.listing;
  const rejected = editableStatus === "rejected";
  const busy = submitting || deleting || productQuery.isFetching || updateMutation.isPending || savingPhoto;
  const photoSource = managedProductPhotoSource(product.images, getApiBaseUrl(), token);
  const canEditPhoto = Boolean(viewerId && token && editableStatus);

  const handleSubmitForReview = async () => {
    if (!viewerId || !token || !editableStatus || busy || editing || photoInFlight.current ||
      savingMeasurements.current || submissionInFlight.current) return;
    submissionInFlight.current = true;
    setSubmitting(true);

    try {
      let rejectionReason: string | undefined;
      let errorMessage: string | undefined;
      try {
        const result = await submitMutation.mutateAsync({ productId: product.id, viewerId, expectedStatus: editableStatus });
        if (result.action === "rejected") rejectionReason = result.reason;
      } catch (error) {
        // Reload in case the submission committed before the response was lost.
        errorMessage = error instanceof TRPCClientError ? error.message : "Refresh the product before trying again.";
      }

      if (!isCurrentSession(token)) return;
      const current = await productQuery.refetch();
      void utils.product.myProducts.invalidate();
      void utils.store.portfolioSummary.invalidate();
      if (!isCurrentSession(token) || current.isError) return;
      if (current.data?.status === "rejected" && rejectionReason) {
        Alert.alert("Review checks did not pass", rejectionReason);
      } else if (current.data?.status === editableStatus && errorMessage) {
        Alert.alert("Submission unconfirmed", errorMessage);
      }
    } finally {
      submissionInFlight.current = false;
      setSubmitting(false);
    }
  };

  const handleDelete = () => {
    if (busy || editing || photoInFlight.current || savingMeasurements.current || submissionInFlight.current) return;
    Alert.alert(
      "Delete Product",
      `Are you sure you want to delete "${product.name}"? This will deactivate the product.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            setDeleting(true);
            try {
              await removeMutation.mutateAsync({ productId: product.id });
              Alert.alert("Deleted", "Product has been deactivated.", [
                { text: "OK", onPress: () => safeGoBack(router) },
              ]);
            } catch (err: any) {
              Alert.alert("Error", err.message || "Failed to delete");
            } finally {
              setDeleting(false);
            }
          },
        },
      ]
    );
  };

  const statusColor = STATUS_COLORS[product.status] || "#6B7280";

  // Dimensions from product (stored as { l, w, h })
  const dims = product.dimensions as { l: number; w: number; h: number } | null;

  const saveProductPhoto = async (remove: boolean) => {
    if (!viewerId || !token || !editableStatus || !canEditPhoto || busy || editing || photoInFlight.current ||
      savingMeasurements.current || submissionInFlight.current) return;
    photoInFlight.current = true;
    setSavingPhoto(true);
    try {
      let fileBase64: string | null = null;
      if (!remove) {
        const ImagePicker = require("expo-image-picker") as typeof import("expo-image-picker");
        const selected = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], base64: true, quality: 0.7 });
        if (selected.canceled || !isCurrentSession(token)) return;
        const asset = selected.assets[0];
        if (!asset?.base64) {
          Alert.alert("Photo unavailable", "Choose another photo from the library.");
          return;
        }
        if (asset.base64.length > 4 * Math.ceil(MARKETPLACE_MAX_IMAGE_BYTES / 3)) {
          Alert.alert("Photo is too large", "Choose a photo up to 2 MB.");
          return;
        }
        fileBase64 = asset.base64;
      }

      await draftPhotoMutation.mutateAsync({ productId: product.id, viewerId, expectedStatus: editableStatus, fileBase64 });
      if (!isCurrentSession(token)) return;
      await productQuery.refetch();
      void utils.product.myProducts.invalidate();
    } catch (error) {
      if (!isCurrentSession(token)) return;
      Alert.alert("Could not confirm the photo change", error instanceof TRPCClientError ? error.message : "Try again.");
      await productQuery.refetch();
    } finally {
      photoInFlight.current = false;
      setSavingPhoto(false);
    }
  };

  const saveParcelMeasurements = async () => {
    if (!editing || busy || photoInFlight.current || savingMeasurements.current || submissionInFlight.current) return;
    const { weight, storedWeight, dimensions, invalidDimensions } = parseMarketplaceParcelInputs(editing.fields);
    if (!Number.isFinite(storedWeight)) {
      Alert.alert("Invalid weight", "Enter a positive weight below 1,000,000 grams.");
      return;
    }
    if (invalidDimensions) {
      Alert.alert("Incomplete dimensions", "Enter all three positive dimensions or leave all three blank.");
      return;
    }

    const listing = editing.listing;
    const price = listing ? parseFixedPrice(listing.price) : undefined;
    if (listing && (listing.name.trim().length < 2 || !listing.category || price === undefined)) {
      Alert.alert("Check listing details", "Enter a product name, select a category and provide a valid price.");
      return;
    }

    savingMeasurements.current = true;
    try {
      await updateMutation.mutateAsync({
        productId: editing.productId, viewerId: editing.viewerId, expectedStatus: editing.status, weight, dimensions,
        ...(listing && { name: listing.name.trim(), description: listing.description.trim(), category: listing.category, price }),
      });
      await productQuery.refetch();
      void utils.product.myProducts.invalidate();
      setParcelEdit((current) => current === editing ? null : current);
    } catch (error) {
      if (error instanceof TRPCClientError && error.data?.code === "CONFLICT") {
        await productQuery.refetch();
        setParcelEdit((current) => current === editing ? null : current);
        Alert.alert("Product changed", "Check the latest status before editing again.");
      } else {
        Alert.alert("Could not confirm the save", "Your measurements are still in the form. You can try again.");
      }
    } finally {
      savingMeasurements.current = false;
    }
  };

  function changeListingField(field: keyof NonNullable<ParcelEdit["listing"]>, value: string) {
    setParcelEdit((current) => current?.listing ? { ...current, listing: { ...current.listing, [field]: value } } : current);
  }

  // Delivery badges from the joined relation
  const badges = product.deliveryBadges || [];
  const parcelFit = getMarketplaceDroneParcelFit(Number(product.weight), product.dimensions);

  return (
    <ScreenContainer edges={["top", "left", "right", "bottom"]} className="px-4 pt-4">
      <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 40 }}>
        {/* Header */}
        <View className="flex-row items-center mb-6">
          <TouchableOpacity onPress={() => safeGoBack(router)} style={{ marginRight: 12 }}>
            <Text style={{ fontSize: 24 }}>←</Text>
          </TouchableOpacity>
          <View className="flex-1">
            <Text className="text-xl font-bold text-foreground" numberOfLines={2}>{product.name}</Text>
          </View>
        </View>

        {/* Status Card */}
        <View className="bg-surface border border-border rounded-2xl p-4 mb-4">
          <View className="flex-row items-center justify-between">
            <View>
              <Text className="text-xs text-muted">Status</Text>
              <View className="flex-row items-center mt-1">
                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: statusColor, marginRight: 8 }} />
                <Text style={{ color: statusColor, fontSize: 16, fontWeight: "700" }}>
                  {STATUS_LABELS[product.status] || product.status}
                </Text>
              </View>
            </View>
            <View className="items-end">
              <Text className="text-xs text-muted">Price</Text>
              <Text className="text-xl font-bold text-foreground">{product.currency} {product.price}</Text>
            </View>
          </View>
          {product.moderationNote && (
            <View className="mt-3 bg-error/10 rounded-lg px-3 py-2">
              <Text className="text-xs font-semibold" style={{ color: "#EF4444" }}>Moderation Note:</Text>
              <Text className="text-xs text-muted mt-0.5">{product.moderationNote}</Text>
            </View>
          )}
        </View>

        {/* Product Info */}
        <View className="bg-surface border border-border rounded-2xl p-4 mb-4">
          <Text className="text-sm font-semibold text-foreground mb-2">Details</Text>
          {product.description && (
            <Text className="text-sm text-muted mb-3 leading-relaxed">{product.description}</Text>
          )}
          <View className="gap-2">
            <InfoRow label="Category" value={product.category} />
            {product.subcategory && <InfoRow label="Subcategory" value={product.subcategory} />}
            <InfoRow label="Weight" value={`${product.weight} g`} />
            {dims && (
              <InfoRow label="Dimensions" value={`${dims.l} × ${dims.w} × ${dims.h} cm`} />
            )}
            {product.stock !== null && product.stock !== undefined && (
              <InfoRow label="Stock" value={`${product.stock} units`} />
            )}
            <InfoRow label="Zone" value={product.zone} />
            <InfoRow label="Fragile" value={product.isFragile ? "Yes" : "No"} />
            <InfoRow label="Special Packaging" value={product.requiresSpecialPackaging ? "Required" : "Not needed"} />
          </View>
        </View>

        {editableStatus && viewerId !== undefined && (editing ? (
          <View className="bg-surface border border-border rounded-2xl p-4 mb-4 gap-3">
            <Text className="font-semibold text-foreground">{listingEdit ? "Correct listing" : "Edit parcel measurements"}</Text>
            {listingEdit && (
              <View className="gap-3">
                <TextInput className="border border-border rounded-xl px-4 py-3 text-foreground"
                  accessibilityLabel="Product name" placeholder="Product name" maxLength={300}
                  editable={!busy} value={listingEdit.name} onChangeText={(value) => changeListingField("name", value)} />
                <TextInput className="border border-border rounded-xl px-4 py-3 text-foreground"
                  accessibilityLabel="Description" placeholder="Description" multiline
                  editable={!busy} value={listingEdit.description} onChangeText={(value) => changeListingField("description", value)} />
                <Text className="text-sm text-muted">Price ({product.currency})</Text>
                <TextInput className="border border-border rounded-xl px-4 py-3 text-foreground"
                  accessibilityLabel={`Price (${product.currency})`} keyboardType="decimal-pad"
                  editable={!busy} value={listingEdit.price} onChangeText={(value) => changeListingField("price", value)} />
                <Text className="text-sm text-muted">Category</Text>
                <View className="flex-row flex-wrap gap-2">
                  {MARKETPLACE_CATEGORY_POLICIES.map(({ label }) => (
                    <TouchableOpacity key={label} accessibilityRole="button"
                      accessibilityState={{ selected: listingEdit.category === label }}
                      className={`px-3 py-2 rounded-full border ${listingEdit.category === label ? "border-primary" : "border-border"}`}
                      disabled={busy} onPress={() => changeListingField("category", label)}>
                      <Text className="text-foreground text-xs">{label}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            )}
            <Text className="text-sm text-muted">Weight is required. Leave all three sides blank to remove the dimensions.</Text>
            {PARCEL_FIELDS.map(([key, label]) => (
              <View key={key}>
                <Text className="text-sm text-muted mb-1">{label}</Text>
                <TextInput
                  className="border border-border rounded-xl px-4 py-3 text-foreground"
                  accessibilityLabel={label}
                  keyboardType="decimal-pad"
                  editable={!busy}
                  value={editing.fields[key]}
                  onChangeText={(value) => setParcelEdit((current) => current && {
                    ...current, fields: { ...current.fields, [key]: value },
                  })}
                />
              </View>
            ))}
            <TouchableOpacity accessibilityRole="button" className="bg-primary rounded-xl py-3 items-center"
              disabled={busy} onPress={() => void saveParcelMeasurements()}>
              <Text className="font-semibold text-background">{busy ? "Saving…" : listingEdit ? "Save corrections" : "Save measurements"}</Text>
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" className="py-2 items-center"
              disabled={busy} onPress={() => setParcelEdit(null)}>
              <Text className="font-semibold text-primary">Cancel</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <TouchableOpacity accessibilityRole="button" className="border border-border rounded-xl py-3 items-center mb-4"
            disabled={busy} onPress={() => {
              if (photoInFlight.current) return;
              setParcelEdit({
                viewerId, productId: product.id, status: editableStatus,
                listing: rejected ? {
                  name: product.name, description: product.description ?? "", price: product.price, category: product.category,
                } : undefined,
                fields: { weight: product.weight, l: String(dims?.l ?? ""), w: String(dims?.w ?? ""), h: String(dims?.h ?? "") },
              });
            }}>
            <Text className="font-semibold text-primary">{rejected ? "Correct listing" : "Edit parcel measurements"}</Text>
          </TouchableOpacity>
        ))}

        {(canEditPhoto || photoSource) && (
          <View className="bg-surface border border-border rounded-2xl p-4 mb-4 gap-3">
            <Text className="font-semibold text-foreground">Product photo</Text>
            {photoSource ? (
              <MarketplaceProductPhoto key={photoSource.uri} source={photoSource} label="Primary product photo" />
            ) : (
              <Text className="text-sm text-muted">Add a real photo for moderation.</Text>
            )}
            {canEditPhoto && (
              <View className="gap-2">
                <TouchableOpacity accessibilityRole="button" className="border border-border rounded-xl py-3 items-center"
                  disabled={busy || Boolean(editing)} onPress={() => void saveProductPhoto(false)}>
                  <Text className="font-semibold text-primary">
                    {savingPhoto ? "Saving photo…" : photoSource ? "Replace photo" : "Add product photo"}
                  </Text>
                </TouchableOpacity>
                {photoSource && (
                  <TouchableOpacity accessibilityRole="button" className="py-2 items-center"
                    disabled={busy || Boolean(editing)} onPress={() => void saveProductPhoto(true)}>
                    <Text className="font-semibold text-error">Remove photo</Text>
                  </TouchableOpacity>
                )}
              </View>
            )}
          </View>
        )}

        {/* Delivery Badges */}
        <View className="bg-surface border border-border rounded-2xl p-4 mb-4">
          <Text className="text-sm font-semibold text-foreground mb-1">Catalogue delivery checks</Text>
          <Text className="text-xs text-muted mb-3">DROPi checks delivery availability for each order.</Text>
          {badges.length === 0 && <Text className="text-xs text-muted">Catalogue checks unavailable.</Text>}
          <View className="gap-2">
            {badges.map((badge) => {
              const info = DELIVERY_ICONS[badge.mode];
              if (!info) return null;
              const usesDrone = badge.mode === "drone" || badge.mode === "multimodal";
              const passed = badge.isEligible && (!usesDrone || parcelFit === "within_limits");
              const result = usesDrone && parcelFit === "unavailable"
                ? "Measurements unavailable"
                : passed ? "Meets check" : "Outside limits";
              return (
                <View key={badge.id} className="flex-row items-center">
                  <View style={{ backgroundColor: info.color + "15", width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", marginRight: 12 }}>
                    <Text style={{ fontSize: 18 }}>{info.icon}</Text>
                  </View>
                  <View className="flex-1">
                    <Text className="text-sm text-foreground">{info.label}</Text>
                    {badge.conditions && <Text className="text-xs text-muted">{badge.conditions}</Text>}
                  </View>
                  <Text className="text-xs text-muted ml-2">{result}</Text>
                </View>
              );
            })}
          </View>
        </View>

        {/* Reviews Summary */}
        {product.reviews && product.reviews.length > 0 && (
          <View className="bg-surface border border-border rounded-2xl p-4 mb-4">
            <Text className="text-sm font-semibold text-foreground mb-2">Recent Reviews ({product.reviews.length})</Text>
            {product.reviews.slice(0, 3).map((review) => (
              <View key={review.id} className="py-2 border-b border-border">
                <View className="flex-row items-center justify-between">
                  <View className="flex-row">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <Text key={star} style={{ fontSize: 12, color: star <= review.overallRating ? "#F59E0B" : "#E5E7EB" }}>★</Text>
                    ))}
                  </View>
                  <Text className="text-xs text-muted">{new Date(review.createdAt).toLocaleDateString()}</Text>
                </View>
                {review.comment && <Text className="text-xs text-muted mt-1">{review.comment}</Text>}
              </View>
            ))}
          </View>
        )}

        {/* Timestamps */}
        <View className="bg-surface border border-border rounded-2xl p-4 mb-6">
          <Text className="text-sm font-semibold text-foreground mb-2">Timeline</Text>
          <InfoRow label="Created" value={new Date(product.createdAt).toLocaleDateString()} />
          <InfoRow label="Last Updated" value={new Date(product.updatedAt).toLocaleDateString()} />
          {product.moderatedAt && <InfoRow label="Moderated" value={new Date(product.moderatedAt).toLocaleDateString()} />}
        </View>

        {/* Actions */}
        <View className="gap-3">
          {editableStatus && (
            <TouchableOpacity
              className="bg-primary rounded-2xl py-4 items-center"
              activeOpacity={0.8}
              onPress={() => void handleSubmitForReview()}
              disabled={busy || Boolean(editing)}
            >
              <Text className="text-background font-semibold text-base">
                {submitting ? "Checking review status…" : rejected ? "Resubmit for Review" : "Submit for Review"}
              </Text>
            </TouchableOpacity>
          )}

          <TouchableOpacity
            className="bg-error/10 border border-error/30 rounded-2xl py-4 items-center"
            activeOpacity={0.7}
            onPress={handleDelete}
            disabled={busy || Boolean(editing)}
          >
            {deleting ? (
              <ActivityIndicator color="#EF4444" />
            ) : (
              <Text className="font-semibold text-base" style={{ color: "#EF4444" }}>Delete Product</Text>
            )}
          </TouchableOpacity>
        </View>
      </ScrollView>
    </ScreenContainer>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <View className="flex-row justify-between items-center py-1">
      <Text className="text-xs text-muted">{label}</Text>
      <Text className="text-sm text-foreground font-medium">{value}</Text>
    </View>
  );
}
