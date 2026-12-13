const PRODUCT_PHOTO_KEY = "marketplace-product-photos/";
const PRODUCT_PHOTO_PATH = /^\/api\/dropi-media\/product\/[0-9a-f-]{36}\/[0-9a-f]{64}$/i;

export function marketplaceProductPhotoKey(productId: number) {
  return `${PRODUCT_PHOTO_KEY}${productId}/primary.webp`;
}

export function isMarketplaceProductPhotoKey(sourceKey: string) {
  return sourceKey.startsWith(PRODUCT_PHOTO_KEY);
}

export function marketplaceProductPhotoId(sourceKey: string) {
  const match = /^marketplace-product-photos\/([1-9]\d*)\/primary\.webp$/.exec(sourceKey);
  const id = Number(match?.[1]);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

export function marketplaceProductPhotoPath(uid: string, hash: string) {
  return `/api/dropi-media/product/${uid}/${hash}`;
}

export function isMarketplaceProductPhotoPath(value: unknown): value is string {
  return typeof value === "string" && PRODUCT_PHOTO_PATH.test(value);
}
