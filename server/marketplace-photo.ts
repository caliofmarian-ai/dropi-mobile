import sharp from "sharp";

export async function renderMarketplacePhoto(buffer: Buffer): Promise<Buffer> {
  const image = sharp(buffer, { limitInputPixels: 40_000_000, autoOrient: true });
  const { format } = await image.metadata();
  if (format !== "jpeg" && format !== "png" && format !== "webp") {
    throw new Error("Unsupported Marketplace photo format");
  }
  // Re-encode the oriented pixels with Sharp's metadata-free output defaults.
  return image.resize({ width: 2048, height: 2048, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 90 })
    .timeout({ seconds: 5 })
    .toBuffer();
}
