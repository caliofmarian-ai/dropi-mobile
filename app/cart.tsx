import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, ScrollView, Text, TextInput, TouchableOpacity, View } from "react-native";
import { useRouter } from "expo-router";
import { TRPCClientError } from "@trpc/client";
import { ScreenContainer } from "@/components/screen-container";
import { useColors } from "@/hooks/use-colors";
import { useDropiAuth } from "@/lib/auth-context";
import {
  clearMarketplaceCart,
  finishMarketplaceCheckoutAttempt,
  getMarketplaceCheckoutAttempt,
  readMarketplaceCheckoutAttempt,
  refreshMarketplaceCartPrices,
  setMarketplaceCartQuantity,
  useMarketplaceCart,
} from "@/lib/marketplace-cart";
import { safeGoBack } from "@/lib/safe-back";
import { trpc } from "@/lib/trpc";
import { getMarketplaceDeliveryAddressError, normalizeMarketplaceZone } from "@/shared/marketplace-policy";

export default function CartScreen() {
  const colors = useColors();
  const router = useRouter();
  const cart = useMarketplaceCart();
  const { user, loading, token, isDemo, isPhantom, isCurrentSession } = useDropiAuth();
  const viewerId = !loading && token && !isDemo && !isPhantom && user?.channel === "C1" && user.dropiRole === "customer"
    ? user.id
    : undefined;
  const currentViewer = useRef(viewerId);
  const cartActionInFlight = useRef(false);
  const [checkoutAttempt, setCheckoutAttempt] = useState<{ viewerId: number; available: boolean } | null>(null);
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [isCheckingOut, setIsCheckingOut] = useState(false);
  const [isCheckingReceipt, setIsCheckingReceipt] = useState(false);
  const [isRefreshingCart, setIsRefreshingCart] = useState(false);
  useLayoutEffect(() => {
    currentViewer.current = viewerId;
    let active = true;
    if (viewerId != null) {
      const showAttempt = (available: boolean) => {
        if (active && !cartActionInFlight.current && isCurrentSession(token)) {
          setCheckoutAttempt({ viewerId, available });
        }
      };
      void readMarketplaceCheckoutAttempt(viewerId)
        .then((id) => showAttempt(id !== null), () => showAttempt(true));
    }
    return () => {
      active = false;
      currentViewer.current = undefined;
    };
  }, [isCurrentSession, token, viewerId]);
  const placeOrder = trpc.operations.placeOrderWithRecovery.useMutation();
  const utils = trpc.useUtils();

  const first = cart.items[0];
  const cartBusy = isCheckingOut || isCheckingReceipt || isRefreshingCart;
  const hasUnavailableItems = cart.items.some((item) => item.unavailable === true);
  const needsStockCorrection = cart.items.some((item) => item.stock !== null && item.quantity > item.stock);
  const deliveryAddressError = getMarketplaceDeliveryAddressError(deliveryAddress);
  const oneCurrency = cart.items.every((item) => item.currency.toUpperCase() === first?.currency.toUpperCase());
  const displaySubtotal = useMemo(
    () => cart.items.reduce((sum, item) => sum + item.unitPriceDisplay * item.quantity, 0),
    [cart.items],
  );

  function isCurrentCheckoutSession() {
    return viewerId != null && currentViewer.current === viewerId && isCurrentSession(token);
  }

  function openCheckoutOrder(orderId: number) {
    if (isCurrentCheckoutSession()) router.replace(`/order/${orderId}`);
  }

  async function handleCheckPreviousOrder() {
    if (viewerId == null || cartActionInFlight.current || !isCurrentCheckoutSession()) return;
    cartActionInFlight.current = true;
    setIsCheckingReceipt(true);
    try {
      const id = await readMarketplaceCheckoutAttempt(viewerId);
      if (!isCurrentCheckoutSession()) return;
      if (id === null) {
        setCheckoutAttempt({ viewerId, available: false });
        Alert.alert("No checkout to check", "There is no saved checkout attempt for this account on this device.");
        return;
      }
      const receipt = await utils.operations.myMarketplaceCheckoutReceipt.fetch(
        { id, viewerId },
        { staleTime: 0, retry: false, networkMode: "always" },
      );
      if (!isCurrentCheckoutSession()) return;
      if (receipt === null) {
        Alert.alert("No order confirmed yet", "Check again shortly or use Place order to retry the same checkout.");
        return;
      }
      Alert.alert("Previous order found", "Open the saved order to see its current status.", [
        { text: "View order", onPress: () => openCheckoutOrder(receipt.orderId) },
      ]);
    } catch {
      if (isCurrentCheckoutSession()) {
        Alert.alert("Could not check previous order", "Tap Check previous order to try again.");
      }
    } finally {
      cartActionInFlight.current = false;
      setIsCheckingReceipt(false);
    }
  }

  async function refreshCurrentCart() {
    const refreshedItems = await Promise.all(cart.items.map(async (item) => {
      const zone = normalizeMarketplaceZone(item.zone);
      const product = await utils.product.getById.fetch(
        { id: item.productId, zone },
        { staleTime: 0, retry: false, networkMode: "always" },
      );
      if (!product || product.storeId !== item.storeId) {
        return { ...item, unavailable: true };
      }
      return { ...item, unavailable: false, zone, currency: product.currency, unitPriceDisplay: Number(product.price), stock: product.stock };
    }));
    if (!isCurrentCheckoutSession()) return;
    await refreshMarketplaceCartPrices(cart.items, refreshedItems);
    if (!isCurrentCheckoutSession()) return;
    return refreshedItems;
  }

  async function handleRefreshCart() {
    if (!first || cartActionInFlight.current || !isCurrentCheckoutSession()) return;
    cartActionInFlight.current = true;
    setIsRefreshingCart(true);
    try {
      await refreshCurrentCart();
    } catch (error) {
      if (isCurrentCheckoutSession()) {
        Alert.alert("Cart could not be refreshed", error instanceof Error ? error.message : "Try again.");
      }
    } finally {
      cartActionInFlight.current = false;
      setIsRefreshingCart(false);
    }
  }

  async function changeQuantity(productId: number, quantity: number) {
    if (cartActionInFlight.current) return;
    try {
      await setMarketplaceCartQuantity(productId, quantity);
    } catch (error) {
      Alert.alert("Quantity unavailable", error instanceof Error ? error.message : "Cannot update quantity.");
    }
  }

  async function handleCheckout() {
    if (!first || hasUnavailableItems || needsStockCorrection || cartActionInFlight.current || viewerId == null || !isCurrentCheckoutSession()) return;
    if (deliveryAddressError) {
      Alert.alert("Check delivery address", deliveryAddressError);
      return;
    }
    cartActionInFlight.current = true;
    setIsCheckingOut(true);
    try {
      const attemptId = await getMarketplaceCheckoutAttempt(viewerId);
      if (!isCurrentCheckoutSession()) return;
      setCheckoutAttempt({ viewerId, available: true });
      const result = await placeOrder.mutateAsync({
        checkoutAttempt: { id: attemptId, viewerId },
        storeId: first.storeId,
        zone: first.zone,
        deliveryAddress: deliveryAddress.trim(),
        items: cart.items.map((item) => ({
          productId: item.productId,
          quantity: item.quantity,
          acceptedPrice: { minor: Math.round(item.unitPriceDisplay * 100), currency: item.currency },
        })),
      });
      if (!isCurrentCheckoutSession()) return;

      let cartKept = true;
      try {
        if (!result.recovery || result.recovery.cartMatches) {
          cartKept = !await clearMarketplaceCart(cart.items);
        }
        await finishMarketplaceCheckoutAttempt(viewerId, attemptId);
        if (isCurrentCheckoutSession()) setCheckoutAttempt({ viewerId, available: false });
      } catch {
        // Keep the durable attempt if local cleanup fails after a saved order.
      }
      if (!isCurrentCheckoutSession()) return;
      Alert.alert(
        result.recovery ? "Previous order confirmed" : "Order placed",
        cartKept
          ? "Your current cart was kept. Open the saved order to check its status."
          : "Open the saved order to check its status.",
        [{ text: "View order", onPress: () => openCheckoutOrder(result.orderId) }],
      );
    } catch (error) {
      if (!isCurrentCheckoutSession()) return;
      if (!(error instanceof TRPCClientError) || error.data?.code !== "CONFLICT") {
        if (error instanceof TRPCClientError && error.data?.code === "NOT_FOUND") {
          Alert.alert("Checkout temporarily unavailable", "Try placing the order again shortly.");
        } else if (error instanceof TRPCClientError && (!error.data?.code || error.data.code === "INTERNAL_SERVER_ERROR")) {
          Alert.alert("Checkout not confirmed", "Use Check previous order to see whether it was saved.");
        } else {
          Alert.alert("Order could not be placed", error instanceof Error ? error.message : "Checkout failed.");
        }
        return;
      }
      try {
        const refreshedItems = await refreshCurrentCart();
        if (!refreshedItems) return;
        if (refreshedItems.some((item) => item.unavailable === true)) {
          Alert.alert("Some items are unavailable", "Remove the unavailable items or refresh prices and stock to check again.");
        } else if (refreshedItems.some((item) => item.stock !== null && item.quantity > item.stock)) {
          Alert.alert("Stock changed", "Review the updated prices and reduce the highlighted quantities before placing your order.");
        } else {
          Alert.alert("Prices updated", "Review the updated prices in your cart, then tap Place order again.");
        }
      } catch (refreshError) {
        if (!isCurrentCheckoutSession()) return;
        Alert.alert("Prices could not be refreshed", refreshError instanceof Error ? refreshError.message : "Try again.");
      }
    } finally {
      cartActionInFlight.current = false;
      setIsCheckingOut(false);
    }
  }

  const checkoutDisabled = cartBusy || viewerId == null || !oneCurrency || hasUnavailableItems || needsStockCorrection || deliveryAddressError !== null;

  return (
    <ScreenContainer edges={["top", "left", "right"]}>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 140 }}>
        <View style={{ paddingHorizontal: 20, paddingTop: 16, flexDirection: "row", alignItems: "center" }}>
          <TouchableOpacity onPress={() => safeGoBack(router)}>
            <Text style={{ color: colors.primary, fontSize: 15, fontWeight: "600" }}>← Back</Text>
          </TouchableOpacity>
          <Text style={{ fontSize: 22, fontWeight: "800", color: colors.foreground, marginLeft: 16 }}>Cart ({cart.items.length})</Text>
        </View>

        {viewerId != null && checkoutAttempt?.viewerId === viewerId && checkoutAttempt.available && (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityState={{ busy: isCheckingReceipt, disabled: cartBusy }}
            disabled={cartBusy}
            onPress={() => void handleCheckPreviousOrder()}
            style={{ marginHorizontal: 20, marginTop: 16, minHeight: 44, justifyContent: "center" }}
          >
            <Text style={{ color: colors.primary, fontWeight: "600" }}>
              {isCheckingReceipt ? "Checking previous order…" : "Check previous order"}
            </Text>
          </TouchableOpacity>
        )}

        {!cart.hydrated ? (
          <ActivityIndicator style={{ marginTop: 40 }} />
        ) : cart.items.length === 0 ? (
          <View style={{ alignItems: "center", padding: 40 }}>
            <Text style={{ fontSize: 40 }}>🛒</Text>
            <Text style={{ color: colors.foreground, fontWeight: "700", marginTop: 12 }}>Your cart is empty</Text>
            <TouchableOpacity onPress={() => router.replace("/(tabs)/marketplace" as any)} style={{ marginTop: 16 }}>
              <Text style={{ color: colors.primary, fontWeight: "600" }}>Browse Marketplace</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            <View style={{ paddingHorizontal: 20, marginTop: 20 }}>
              {viewerId != null && (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityState={{ busy: isRefreshingCart, disabled: cartBusy }}
                  disabled={cartBusy}
                  onPress={() => void handleRefreshCart()}
                  className="mb-2 min-h-11 self-start justify-center"
                >
                  <Text className="font-semibold text-primary">
                    {isRefreshingCart ? "Refreshing prices and stock…" : "Refresh prices and stock"}
                  </Text>
                </TouchableOpacity>
              )}
              {cart.items.map((item) => {
                const stock = item.stock;
                const unavailable = item.unavailable === true;
                const quantityExceedsStock = !unavailable && stock !== null && item.quantity > stock;
                return (
                  <View key={item.productId} style={{ backgroundColor: colors.surface, borderRadius: 14, padding: 14, marginBottom: 10, borderWidth: 0.5, borderColor: colors.border }}>
                    <View style={{ flexDirection: "row", alignItems: "center" }}>
                      <Text style={{ fontSize: 26 }}>📦</Text>
                      <View style={{ flex: 1, marginLeft: 12 }}>
                        <Text style={{ fontSize: 14, fontWeight: "700", color: colors.foreground }} numberOfLines={2}>{item.name}</Text>
                        {unavailable ? (
                          <Text accessibilityLiveRegion="polite" className="mt-1 text-sm text-foreground">
                            This item is currently unavailable. Remove it or refresh prices and stock.
                          </Text>
                        ) : (
                          <>
                            <Text style={{ fontSize: 12, color: colors.primary, marginTop: 3 }}>{item.currency} {item.unitPriceDisplay.toFixed(2)} each</Text>
                            <Text style={{ fontSize: 10, color: colors.muted, marginTop: 3 }}>Displayed price only; server revalidates price and stock at checkout.</Text>
                          </>
                        )}
                      </View>
                      <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Remove ${item.name}`} disabled={cartBusy} onPress={() => void changeQuantity(item.productId, 0)}>
                        <Text style={{ fontSize: 18, color: colors.error }}>✕</Text>
                      </TouchableOpacity>
                    </View>
                    <View style={{ flexDirection: "row", alignItems: "center", marginTop: 12 }}>
                      <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Decrease quantity of ${item.name}`} disabled={cartBusy || unavailable} onPress={() => void changeQuantity(item.productId, item.quantity - 1)} style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: colors.background, alignItems: "center", justifyContent: "center" }}>
                        <Text style={{ color: colors.foreground, fontSize: 18 }}>−</Text>
                      </TouchableOpacity>
                      <Text style={{ color: colors.foreground, fontWeight: "700", fontSize: 16, marginHorizontal: 14 }}>{item.quantity}</Text>
                      <TouchableOpacity
                        accessibilityRole="button"
                        accessibilityLabel={`Increase quantity of ${item.name}`}
                        disabled={cartBusy || unavailable || (stock !== null && item.quantity >= stock)}
                        onPress={() => void changeQuantity(item.productId, item.quantity + 1)}
                        style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: colors.background, alignItems: "center", justifyContent: "center" }}
                      >
                        <Text style={{ color: colors.foreground, fontSize: 18 }}>+</Text>
                      </TouchableOpacity>
                    </View>
                    {quantityExceedsStock && (
                      <View className="mt-2">
                        <Text accessibilityLiveRegion="polite" className="text-sm text-foreground">
                          {stock === 0 ? "This item is out of stock. Remove it to continue." : `Only ${stock} available. Reduce the quantity to continue.`}
                        </Text>
                        {stock !== null && stock > 0 && (
                          <TouchableOpacity accessibilityRole="button" disabled={cartBusy}
                            onPress={() => void changeQuantity(item.productId, stock)}
                            className="min-h-11 self-start justify-center">
                            <Text className="font-semibold text-primary">Use available quantity</Text>
                          </TouchableOpacity>
                        )}
                      </View>
                    )}
                  </View>
                );
              })}
            </View>

            <View style={{ paddingHorizontal: 20, marginTop: 14 }}>
              <Text style={{ fontSize: 16, fontWeight: "700", color: colors.foreground, marginBottom: 8 }}>Delivery address</Text>
              <TextInput
                accessibilityLabel="Delivery address"
                value={deliveryAddress}
                onChangeText={setDeliveryAddress}
                placeholder="Enter the actual delivery address"
                placeholderTextColor={colors.muted}
                multiline
                style={{ backgroundColor: colors.surface, borderRadius: 12, borderWidth: 0.5, borderColor: colors.border, color: colors.foreground, padding: 14, minHeight: 90, textAlignVertical: "top" }}
              />
              {deliveryAddress.length > 0 && deliveryAddressError && (
                <Text accessibilityLiveRegion="polite" style={{ color: colors.foreground, fontSize: 13, marginTop: 6 }}>
                  {deliveryAddressError}
                </Text>
              )}
              <Text style={{ color: colors.muted, fontSize: 11, marginTop: 6 }}>Marketplace initiates the request. DROPi validates availability and decides the final delivery execution method.</Text>
            </View>

            <View style={{ paddingHorizontal: 20, marginTop: 20 }}>
              <View style={{ backgroundColor: colors.surface, borderRadius: 14, padding: 16, borderWidth: 0.5, borderColor: colors.border }}>
                <Text style={{ fontSize: 14, fontWeight: "700", color: colors.foreground }}>Order summary</Text>
                <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 10 }}>
                  <Text style={{ fontSize: 13, color: colors.muted }}>Displayed product subtotal</Text>
                  <Text style={{ fontSize: 13, color: colors.foreground }}>
                    {hasUnavailableItems ? "Review unavailable items" : oneCurrency && first ? `${first.currency} ${displaySubtotal.toFixed(2)}` : "Use one currency per order"}
                  </Text>
                </View>
                <Text style={{ fontSize: 11, color: colors.muted, marginTop: 10 }}>No delivery fee or delivery time is invented in the cart. The canonical order service calculates authoritative product totals from current database values.</Text>
              </View>
            </View>
          </>
        )}
      </ScrollView>

      {cart.hydrated && cart.items.length > 0 && (
        <View style={{ position: "absolute", bottom: 0, left: 0, right: 0, backgroundColor: colors.background, borderTopWidth: 0.5, borderTopColor: colors.border, paddingHorizontal: 20, paddingVertical: 16, paddingBottom: 34 }}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityState={{ disabled: checkoutDisabled, busy: isCheckingOut }}
            onPress={() => void handleCheckout()}
            disabled={checkoutDisabled}
            style={{ backgroundColor: colors.primary, borderRadius: 14, paddingVertical: 16, alignItems: "center", opacity: checkoutDisabled ? 0.5 : 1 }}
          >
            {isCheckingOut ? <ActivityIndicator color="#fff" /> : <Text style={{ color: "#FFFFFF", fontWeight: "800", fontSize: 16 }}>Place order</Text>}
          </TouchableOpacity>
          {viewerId == null && <Text style={{ color: colors.muted, textAlign: "center", marginTop: 8 }}>Sign in as a customer to place orders.</Text>}
        </View>
      )}
    </ScreenContainer>
  );
}
