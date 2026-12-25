/**
 * New Product Screen
 * 
 * Allows merchants to create a new product with all required fields per
 * DROPi marketplace regulations.
 * 
 * API contract (product.create):
 * - name: string (2-300)
 * - description?: string
 * - price: positive amount with up to two decimals
 * - currency: selected fiat currency
 * - images?: string[]
 * - category: string (1-100)
 * - subcategory?: string
 * - weight: number (grams, positive)
 * - dimensions?: { l, w, h } (cm)
 * - stock?: number (int >= 0)
 * - zone: string (1-100)
 * - isFragile?: boolean
 * - requiresSpecialPackaging?: boolean
 * - cancellationPolicy?: any
 * 
 * Delivery modes are auto-calculated server-side from weight/dimensions.
 * Product is created as "draft" — must be submitted separately via product.submitForReview.
 */
import { useState } from "react";
import { Text, View, TouchableOpacity, ScrollView, TextInput, ActivityIndicator, Alert, Switch } from "react-native";
import { useRouter } from "expo-router";
import { ScreenContainer } from "@/components/screen-container";
import { FiatCurrencyChoices } from "@/components/display-currency-picker";
import { trpc } from "@/lib/trpc";
import { safeGoBack } from "@/lib/safe-back";
import { parseFixedPrice, type FiatCurrency } from "@/shared/fiat-currency";
import {
  MARKETPLACE_CATEGORY_POLICIES,
  MARKETPLACE_DRONE_PARCEL_LIMITS,
  MARKETPLACE_PRODUCT_STOCK_ERROR,
  getMarketplaceDroneParcelFit,
  parseMarketplaceParcelInputs,
  parseMarketplaceProductStock,
} from "@/shared/marketplace-policy";

const PARCEL_FIT_LABELS = {
  unavailable: "Enter weight and all three dimensions",
  within_limits: "Within the drone parcel limits",
  outside_limits: "Outside the drone parcel limits",
};

export default function ProductNewScreen() {
  const router = useRouter();
  const createMutation = trpc.product.create.useMutation();
  const submitMutation = trpc.product.submitForReview.useMutation();
  const storeQuery = trpc.store.getMyStore.useQuery();
  const utils = trpc.useUtils();

  // Form state
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [currency, setCurrency] = useState<FiatCurrency | null>(null);
  const [weight, setWeight] = useState(""); // grams
  const [dimL, setDimL] = useState("");
  const [dimW, setDimW] = useState("");
  const [dimH, setDimH] = useState("");
  const [category, setCategory] = useState("");
  const [subcategory, setSubcategory] = useState("");
  const [showCategories, setShowCategories] = useState(false);
  const [stock, setStock] = useState("");
  const [isFragile, setIsFragile] = useState(false);
  const [requiresSpecialPackaging, setRequiresSpecialPackaging] = useState(false);
  const [saving, setSaving] = useState(false);

  const { weight: weightGrams, storedWeight, dimensions, invalidDimensions } = parseMarketplaceParcelInputs({
    weight, l: dimL, w: dimW, h: dimH,
  });
  const parcelFit = getMarketplaceDroneParcelFit(storedWeight, dimensions);
  const stockQuantity = parseMarketplaceProductStock(stock);
  const { weightGrams: maxDroneWeight, sideCm: maxDroneSide } = MARKETPLACE_DRONE_PARCEL_LIMITS;

  const selectCurrency = (value: FiatCurrency | null) => {
    if (!value || value === currency) return;
    if (!currency || !price.trim()) {
      setCurrency(value);
      return;
    }
    Alert.alert("Change price currency?", `The amount will be cleared so you can enter the price in ${value}.`, [
      { text: "Keep price", style: "cancel" },
      { text: "Change currency", onPress: () => { setCurrency(value); setPrice(""); } },
    ]);
  };

  const handleSubmit = async (submitForReview: boolean) => {
    // Validation
    if (!name.trim()) { Alert.alert("Error", "Product name is required"); return; }
    if (!currency) { Alert.alert("Price currency required", "Choose PHP, EUR, USD or RON."); return; }
    const amount = parseFixedPrice(price);
    if (amount === undefined) { Alert.alert("Invalid price", "Enter a positive price with up to eight whole digits and two decimals."); return; }
    if (!category) { Alert.alert("Error", "Please select a category"); return; }
    if (!Number.isFinite(storedWeight)) {
      Alert.alert("Invalid weight", "Enter a positive weight below 1,000,000 grams.");
      return;
    }
    if (invalidDimensions) {
      Alert.alert("Incomplete dimensions", "Enter a positive length, width and height in centimetres, or leave all three fields blank.");
      return;
    }

    if (stockQuantity === null) {
      Alert.alert("Invalid stock", MARKETPLACE_PRODUCT_STOCK_ERROR);
      return;
    }

    setSaving(true);
    let createdProductId: number | undefined;
    try {
      const result = await createMutation.mutateAsync({
        name: name.trim(),
        description: description.trim() || undefined,
        price: amount,
        currency,
        category,
        subcategory: subcategory.trim() || undefined,
        weight: weightGrams,
        dimensions: dimensions ?? undefined,
        stock: stockQuantity,
        isFragile,
        requiresSpecialPackaging,
      });
      createdProductId = result.productId;

      // If user wants to submit for review immediately
      if (submitForReview && result.productId) {
        const modResult = await submitMutation.mutateAsync({ productId: result.productId });

        // Show auto-moderation feedback
        if (modResult.autoModerated && modResult.action === "approved") {
          Alert.alert(
            "✓ Auto-Approved!",
            "Your product passed all checks and has been automatically approved. It is now live in the marketplace.",
            [{ text: "Great!", onPress: () => safeGoBack(router) }]
          );
        } else if (modResult.autoModerated && modResult.action === "rejected") {
          Alert.alert(
            "⚠️ Auto-Rejected",
            `Your product was automatically rejected:\n\n${modResult.reason}\n\nPlease fix the issues and resubmit.`,
            [{ text: "OK", onPress: () => safeGoBack(router) }]
          );
        } else {
          // Pending manual review
          const warnings = modResult.violations?.length || 0;
          Alert.alert(
            "Submitted for Review",
            warnings > 0
              ? `Product submitted. ${warnings} warning(s) detected — our team will review within 24h.`
              : "Product submitted for review! Our team will check it within 24h.",
            [{ text: "OK", onPress: () => safeGoBack(router) }]
          );
        }
      } else {
        Alert.alert(
          "Saved",
          "Product saved as draft. Open it to submit it for review.",
          [{ text: "View product", onPress: () => router.replace(`/merchant/product/${result.productId}`) }]
        );
      }
    } catch (err: any) {
      if (createdProductId) {
        Alert.alert(
          "Product saved",
          "Open the saved product to check its review status.",
          [{ text: "View product", onPress: () => router.replace(`/merchant/product/${createdProductId}`) }],
        );
      } else {
        Alert.alert("Error", err.message || "Failed to create product");
      }
    } finally {
      if (createdProductId) void utils.product.myProducts.invalidate();
      setSaving(false);
    }
  };

  return (
    <ScreenContainer edges={["top", "left", "right", "bottom"]} className="px-4 pt-4">
      <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 40 }}>
        {/* Header */}
        <View className="flex-row items-center mb-6">
          <TouchableOpacity onPress={() => safeGoBack(router)} style={{ marginRight: 12 }}>
            <Text style={{ fontSize: 24 }}>←</Text>
          </TouchableOpacity>
          <Text className="text-2xl font-bold text-foreground">New Product</Text>
        </View>

        {/* Product Name */}
        <Text className="text-sm font-semibold text-foreground mb-2">Product Name *</Text>
        <TextInput
          className="bg-surface border border-border rounded-xl px-4 py-3 text-foreground mb-4"
          value={name}
          onChangeText={setName}
          placeholder="e.g., Organic Honey 500g"
          placeholderTextColor="#9BA1A6"
          returnKeyType="next"
        />

        {/* Description */}
        <Text className="text-sm font-semibold text-foreground mb-2">Description</Text>
        <TextInput
          className="bg-surface border border-border rounded-xl px-4 py-3 text-foreground mb-4"
          value={description}
          onChangeText={setDescription}
          placeholder="Detailed product description..."
          placeholderTextColor="#9BA1A6"
          multiline
          numberOfLines={4}
          style={{ minHeight: 100, textAlignVertical: "top" }}
        />

        {/* Category */}
        <Text className="text-sm font-semibold text-foreground mb-2">Category *</Text>
        <TouchableOpacity
          className="bg-surface border border-border rounded-xl px-4 py-3 mb-1"
          activeOpacity={0.7}
          onPress={() => setShowCategories(!showCategories)}
        >
          <Text className={category ? "text-foreground" : "text-muted"}>
            {category || "Select a category..."}
          </Text>
        </TouchableOpacity>
        {showCategories && (
          <View className="bg-surface border border-border rounded-xl mb-4 overflow-hidden">
            {MARKETPLACE_CATEGORY_POLICIES.map((policy) => (
              <TouchableOpacity
                key={policy.id}
                className={`px-4 py-3 border-b border-border ${category === policy.label ? "bg-primary/10" : ""}`}
                onPress={() => { setCategory(policy.label); setShowCategories(false); }}
              >
                <Text className={`text-sm ${category === policy.label ? "text-primary font-semibold" : "text-foreground"}`}>{policy.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
        {!showCategories && <View className="mb-3" />}

        {/* Subcategory */}
        <Text className="text-sm font-semibold text-foreground mb-2">Subcategory (optional)</Text>
        <TextInput
          className="bg-surface border border-border rounded-xl px-4 py-3 text-foreground mb-4"
          value={subcategory}
          onChangeText={setSubcategory}
          placeholder="e.g., Organic, Imported"
          placeholderTextColor="#9BA1A6"
        />

        {/* Price, Stock, Zone */}
        <View className="mb-4">
          <Text className="text-sm font-semibold text-foreground">Price currency *</Text>
          <FiatCurrencyChoices label="Price currency" value={currency} onChange={selectCurrency} disabled={saving} />
        </View>
        <View className="flex-row gap-3 mb-4">
          <View className="flex-1">
            <Text className="text-sm font-semibold text-foreground mb-2">{currency ? `Price (${currency}) *` : "Price *"}</Text>
            <TextInput
              className="bg-surface border border-border rounded-xl px-4 py-3 text-foreground"
              accessibilityLabel={currency ? `Price in ${currency}` : "Price"}
              editable={!saving}
              value={price}
              onChangeText={setPrice}
              placeholder="0.00"
              placeholderTextColor="#9BA1A6"
              keyboardType="decimal-pad"
            />
          </View>
          <View className="flex-1">
            <Text className="text-sm font-semibold text-foreground mb-2">Stock (units)</Text>
            <TextInput
              className="bg-surface border border-border rounded-xl px-4 py-3 text-foreground"
              accessibilityLabel="Stock (units)"
              editable={!saving}
              value={stock}
              onChangeText={setStock}
              placeholder="Optional"
              placeholderTextColor="#9BA1A6"
              keyboardType="number-pad"
            />
            {stockQuantity === null && (
              <Text className="mt-1 text-xs text-error" accessibilityLiveRegion="polite">
                {MARKETPLACE_PRODUCT_STOCK_ERROR}
              </Text>
            )}
          </View>
        </View>

        <Text className="text-sm font-semibold text-foreground mb-2">Listing Zone</Text>
        <View className="bg-surface border border-border rounded-xl px-4 py-3 mb-4">
          <Text className="text-foreground">{storeQuery.data?.zone || "Set the store operating zone first"}</Text>
          <Text className="text-xs text-muted mt-1">Product listings inherit the store zone and cannot override it.</Text>
        </View>

        {/* Weight & Dimensions */}
        <Text className="text-lg font-semibold text-foreground mb-3 mt-2">Physical Properties</Text>
        <Text className="text-xs text-muted mb-3">Weight is required. Add all three dimensions to check the parcel limits.</Text>

        <View className="flex-row gap-3 mb-3">
          <View className="flex-1">
            <Text className="text-xs text-muted mb-1">Weight (grams) *</Text>
            <TextInput
              className="bg-surface border border-border rounded-xl px-4 py-3 text-foreground"
              accessibilityLabel="Weight (grams)"
              value={weight}
              onChangeText={setWeight}
              placeholder="0"
              placeholderTextColor="#9BA1A6"
              keyboardType="decimal-pad"
            />
          </View>
          <View className="flex-1">
            <Text className="text-xs text-muted mb-1">Length (cm)</Text>
            <TextInput
              className="bg-surface border border-border rounded-xl px-4 py-3 text-foreground"
              value={dimL}
              onChangeText={setDimL}
              placeholder="0"
              placeholderTextColor="#9BA1A6"
              keyboardType="decimal-pad"
            />
          </View>
        </View>
        <View className="flex-row gap-3 mb-4">
          <View className="flex-1">
            <Text className="text-xs text-muted mb-1">Width (cm)</Text>
            <TextInput
              className="bg-surface border border-border rounded-xl px-4 py-3 text-foreground"
              value={dimW}
              onChangeText={setDimW}
              placeholder="0"
              placeholderTextColor="#9BA1A6"
              keyboardType="decimal-pad"
            />
          </View>
          <View className="flex-1">
            <Text className="text-xs text-muted mb-1">Height (cm)</Text>
            <TextInput
              className="bg-surface border border-border rounded-xl px-4 py-3 text-foreground"
              value={dimH}
              onChangeText={setDimH}
              placeholder="0"
              placeholderTextColor="#9BA1A6"
              keyboardType="decimal-pad"
            />
          </View>
        </View>

        {/* Special Properties */}
        <View className="flex-row items-center justify-between bg-surface border border-border rounded-xl px-4 py-3 mb-2">
          <View>
            <Text className="text-sm text-foreground">Fragile Product</Text>
            <Text className="text-xs text-muted">Requires careful handling</Text>
          </View>
          <Switch value={isFragile} onValueChange={setIsFragile} />
        </View>
        <View className="flex-row items-center justify-between bg-surface border border-border rounded-xl px-4 py-3 mb-4">
          <View>
            <Text className="text-sm text-foreground">Special Packaging</Text>
            <Text className="text-xs text-muted">Requires non-standard packaging</Text>
          </View>
          <Switch value={requiresSpecialPackaging} onValueChange={setRequiresSpecialPackaging} />
        </View>

        <View className="bg-surface border border-border rounded-xl p-4 mb-6">
          <Text className="text-sm font-semibold text-foreground mb-1">Drone parcel size and weight</Text>
          <Text className="text-sm text-foreground" accessibilityLiveRegion="polite">
            {PARCEL_FIT_LABELS[parcelFit]}
          </Text>
          <Text className="text-xs text-muted mt-1">
            Up to {maxDroneWeight / 1000} kg and {maxDroneSide} cm per side. DROPi checks delivery availability for each order.
          </Text>
        </View>

        {/* Marketplace Regulations Notice */}
        <View className="bg-primary/5 border border-primary/20 rounded-xl p-4 mb-6">
          <Text className="text-sm font-semibold text-primary mb-1">Publication Rules</Text>
          <Text className="text-xs text-muted leading-relaxed">
            • Product must have accurate description and real photos{"\n"}
            • Price must include all taxes (final consumer price){"\n"}
            • Weight and dimensions must be accurate for delivery calculation{"\n"}
            • Prohibited items: weapons, drugs, counterfeit goods, hazardous materials{"\n"}
            • Products are reviewed within 24h before going live
          </Text>
        </View>

        {/* Action Buttons */}
        <View className="gap-3">
          <TouchableOpacity
            className="bg-primary rounded-2xl py-4 items-center"
            activeOpacity={0.8}
            onPress={() => handleSubmit(true)}
            disabled={saving}
          >
            {saving ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text className="text-background font-semibold text-base">Submit for Review</Text>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            className="bg-surface border border-border rounded-2xl py-4 items-center"
            activeOpacity={0.7}
            onPress={() => handleSubmit(false)}
            disabled={saving}
          >
            <Text className="text-foreground font-semibold text-base">Save as Draft</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </ScreenContainer>
  );
}
