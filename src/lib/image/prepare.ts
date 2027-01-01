const UPLOAD_MAX_DIMENSION = 1600;
const UPLOAD_QUALITY = 0.85;

export type DrawableImage = ImageBitmap | HTMLImageElement;

export async function loadImage(file: Blob): Promise<DrawableImage> {
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(file, {
        imageOrientation: "from-image",
      });
    } catch {
      // Fall back to an <img> element for formats createImageBitmap rejects.
    }
  }

  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function imageSize(image: DrawableImage) {
  return image instanceof HTMLImageElement
    ? { width: image.naturalWidth, height: image.naturalHeight }
    : { width: image.width, height: image.height };
}

/** Draw a (optionally cropped) region of the image onto a canvas. */
export function drawToCanvas(
  image: DrawableImage,
  maxDimension: number,
  crop = 1
): HTMLCanvasElement {
  const { width, height } = imageSize(image);
  const sw = width * crop;
  const sh = height * crop;
  const sx = (width - sw) / 2;
  const sy = (height - sh) / 2;
  const scale = Math.min(1, maxDimension / Math.max(sw, sh));

  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(sw * scale));
  canvas.height = Math.max(1, Math.round(sh * scale));

  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Canvas is not supported");
  context.drawImage(image, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);

  return canvas;
}

/**
 * Resize and re-encode a photo as JPEG so large phone photos (often 5-12 MB,
 * sometimes HEIC) upload quickly and stay under the server's 4 MB limit.
 */
export async function prepareUploadImage(file: File): Promise<File> {
  const image = await loadImage(file);
  const canvas = drawToCanvas(image, UPLOAD_MAX_DIMENSION);

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", UPLOAD_QUALITY)
  );

  if (!blob) throw new Error("Could not process this image");

  return new File([blob], "food.jpg", { type: "image/jpeg" });
}
