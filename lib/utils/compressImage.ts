/**
 * Lightweight client-side image compression using HTML5 <canvas>.
 * - Only processes JPEG, PNG, and WebP (skips GIFs to preserve animation and SVGs).
 * - Caps the longest dimension at maxDimension (default 2048px) to preserve medical detail.
 * - Keeps the original file if the compressed output isn't smaller or if anything fails.
 */
export async function compressImageIfNeeded(
  file: File,
  options: { maxDimension?: number; quality?: number; minSizeBytes?: number } = {}
): Promise<File> {
  const {
    maxDimension = 2048,
    quality = 0.85,
    minSizeBytes = 150 * 1024, // Skip files <= 150 KB
  } = options;

  const compressibleTypes = ["image/jpeg", "image/jpg", "image/png", "image/webp"];
  if (!compressibleTypes.includes((file.type || "").toLowerCase())) {
    return file;
  }

  if (file.size <= minSizeBytes) {
    return file;
  }

  if (typeof window === "undefined" || typeof document === "undefined") {
    return file;
  }

  try {
    const objectUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const image = new window.Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error("Failed to decode image"));
        image.src = objectUrl;
      });

      const { naturalWidth: width, naturalHeight: height } = img;
      if (!width || !height) return file;

      let targetWidth = width;
      let targetHeight = height;
      const longest = Math.max(width, height);
      if (longest > maxDimension) {
        const ratio = maxDimension / longest;
        targetWidth = Math.round(width * ratio);
        targetHeight = Math.round(height * ratio);
      }

      const canvas = document.createElement("canvas");
      canvas.width = targetWidth;
      canvas.height = targetHeight;

      const ctx = canvas.getContext("2d");
      if (!ctx) return file;

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

      // Prefer WebP for great quality-to-size ratio; keep JPEG if input was JPEG
      const outputType =
        file.type.toLowerCase() === "image/jpeg" ||
        file.type.toLowerCase() === "image/jpg"
          ? "image/jpeg"
          : "image/webp";

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, outputType, quality)
      );

      if (!blob || blob.size >= file.size) {
        return file;
      }

      const ext = outputType === "image/webp" ? ".webp" : ".jpg";
      const baseName = file.name.replace(/\.[^/.]+$/, "");
      return new File([blob], `${baseName}${ext}`, {
        type: outputType,
        lastModified: file.lastModified,
      });
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  } catch (err) {
    console.warn("Image compression skipped due to error:", err);
    return file;
  }
}
