import { isMarketplaceProductPhotoPath } from "../shared/marketplace-product-photo";

export function managedProductPhotoSource(images: unknown, apiBaseUrl: string, token: string | null, zone?: string) {
  if (!Array.isArray(images)) return null;
  const path = images.find(isMarketplaceProductPhotoPath);
  const base = apiBaseUrl.replace(/\/+$/, "");
  if (!path || !base) return null;
  return {
    uri: `${base}${path}${zone ? `?zone=${encodeURIComponent(zone)}` : ""}`,
    ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}),
  };
}

export function publicProductPhotoSource(images: unknown, apiBaseUrl: string, zone: string) {
  const managed = managedProductPhotoSource(images, apiBaseUrl, null, zone);
  if (managed) return managed;
  const legacy = Array.isArray(images) ? images[0] : null;
  return typeof legacy === "string" && /^https?:\/\//i.test(legacy) ? { uri: legacy } : null;
}
