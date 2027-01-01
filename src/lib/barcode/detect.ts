import { normaliseProductCode } from "./gtin";
import { drawToCanvas, loadImage } from "@/lib/image/prepare";
import type { DrawableImage } from "@/lib/image/prepare";

const NATIVE_FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e"];

interface NativeBarcode {
  rawValue: string;
  format: string;
}

interface NativeBarcodeDetector {
  detect(source: ImageBitmapSource): Promise<NativeBarcode[]>;
}

interface NativeBarcodeDetectorConstructor {
  new (options?: { formats: string[] }): NativeBarcodeDetector;
  getSupportedFormats(): Promise<string[]>;
}

function nativeDetectorClass(): NativeBarcodeDetectorConstructor | null {
  const candidate = (globalThis as { BarcodeDetector?: unknown })
    .BarcodeDetector;
  return typeof candidate === "function"
    ? (candidate as NativeBarcodeDetectorConstructor)
    : null;
}

async function detectNative(image: DrawableImage): Promise<string | null> {
  const Detector = nativeDetectorClass();
  if (!Detector) return null;

  try {
    const supported = await Detector.getSupportedFormats();
    const formats = NATIVE_FORMATS.filter((format) =>
      supported.includes(format)
    );
    if (formats.length === 0) return null;

    const results = await new Detector({ formats }).detect(image);

    for (const result of results) {
      const code = normaliseProductCode(result.rawValue, result.format);
      if (code) return code;
    }
  } catch {
    // Native detection is best-effort; ZXing is the fallback.
  }

  return null;
}

export async function createProductReader() {
  const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] =
    await Promise.all([import("@zxing/browser"), import("@zxing/library")]);

  const hints = new Map();
  hints.set(DecodeHintType.POSSIBLE_FORMATS, [
    BarcodeFormat.EAN_13,
    BarcodeFormat.EAN_8,
    BarcodeFormat.UPC_A,
    BarcodeFormat.UPC_E,
  ]);
  hints.set(DecodeHintType.TRY_HARDER, true);

  return {
    reader: new BrowserMultiFormatReader(hints),
    upcEFormat: BarcodeFormat.UPC_E,
  };
}

async function detectZxing(image: DrawableImage): Promise<string | null> {
  const { reader, upcEFormat } = await createProductReader();

  // Barcodes are often small in a full photo; try a few scales and
  // centre crops rather than one full-resolution pass.
  const attempts: Array<[number, number]> = [
    [1200, 1],
    [800, 1],
    [1200, 0.6],
    [1600, 1],
    [1000, 0.4],
  ];

  for (const [maxDimension, crop] of attempts) {
    try {
      const result = reader.decodeFromCanvas(
        drawToCanvas(image, maxDimension, crop)
      );
      const code = normaliseProductCode(
        result.getText(),
        result.getBarcodeFormat() === upcEFormat ? "upc_e" : undefined
      );
      if (code) return code;
    } catch {
      // Not found at this scale; try the next one.
    }
  }

  return null;
}

/** Find a retail product barcode in a photo, entirely in the browser. */
export async function detectBarcodeInImage(
  file: Blob
): Promise<string | null> {
  try {
    const image = await loadImage(file);
    return (await detectNative(image)) ?? (await detectZxing(image));
  } catch {
    return null;
  }
}
