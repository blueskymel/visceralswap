
"use client";

import { useRef, useState } from "react";

interface FoodAnalysis {
  source: string;

  food?: {
    food_name: string;
    confidence: string;
    estimated_portion_g: number | null;
    kcal: number | null;
    assumptions: string[];
  };

  name?: string;
  barcode?: string;

  macros?: {
    kcal: number;
    added_sugar_g: number;
    fiber_g: number;
    sat_fat_g: number;
    protein_g: number;
    alcohol_g: number;
    nova_group: number;
    is_liquid: boolean;
  };

  impact?: {
    score: number;
    tier: string;
    flags: string[];
    scoring_version?: number;
  } | null;

  warnings?: string[];
  status?: string;
  explanation?: string;
  error?: string;

  quota?: {
    remaining: number | null;
    windowEnd: string;
  };
}

const MAX_SIZE = 4 * 1024 * 1024;

function isProductBarcode(value: string): boolean {
  return /^\d{8,14}$/.test(value);
}

/**
 * Attempt to decode a product barcode directly
 * from the selected image.
 *
 * This runs locally in the browser.
 */
async function detectBarcode(
  file: File
): Promise<string | null> {
  const imageUrl = URL.createObjectURL(file);

  try {
    const image = new Image();
    image.src = imageUrl;

    await image.decode();

    const { BrowserMultiFormatReader } =
      await import("@zxing/browser");

    const reader = new BrowserMultiFormatReader();

    try {
      const result =
        await reader.decodeFromImageElement(image);

      const barcode = result
        .getText()
        .replace(/\s+/g, "");

      return isProductBarcode(barcode)
        ? barcode
        : null;
    } catch {
      // No readable barcode: continue with Gemini.
      return null;
    }
  } catch {
    // Barcode decoding unavailable or unsuccessful.
    return null;
  } finally {
    URL.revokeObjectURL(imageUrl);
  }
}

export function FoodPhotoScanner({
  accessToken,
}: {
  accessToken: string | null;
}) {
  const inputRef = useRef<HTMLInputElement>(null);

  const [image, setImage] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState("");
  const [result, setResult] = useState<FoodAnalysis | null>(null);
  const [error, setError] = useState("");

  function selectImage(file?: File) {
    setError("");
    setResult(null);
    setStatus("");

    if (preview) {
      URL.revokeObjectURL(preview);
    }

    setPreview(null);
    setImage(null);

    if (!file) return;

    if (
      !["image/jpeg", "image/png", "image/webp"].includes(
        file.type
      )
    ) {
      setError("Please select a JPEG, PNG or WebP image.");
      return;
    }

    if (file.size === 0 || file.size > MAX_SIZE) {
      setError("Image must be smaller than 4 MB.");
      return;
    }

    setImage(file);
    setPreview(URL.createObjectURL(file));
  }

  async function scanFood() {
    if (!image || !accessToken || loading) return;

    setLoading(true);
    setError("");
    setResult(null);

    try {
      // -------------------------------------------------
      // 1. Check for a barcode before using Gemini.
      // -------------------------------------------------

      setStatus("Checking photo for a barcode...");

      const barcode = await detectBarcode(image);

      // -------------------------------------------------
      // 2. Barcode found: use Open Food Facts.
      // -------------------------------------------------

      if (barcode) {
        setStatus(
          `Barcode ${barcode} detected. Looking up product...`
        );

        const response = await fetch("/api/scan", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ barcode }),
        });

        const data =
          (await response.json()) as FoodAnalysis;

        if (response.status === 404) {
          throw new Error(
            `Barcode ${barcode} was detected, but the product was not found in Open Food Facts. Try another photo or check the barcode.`
          );
        }

        if (!response.ok) {
          throw new Error(
            data.error ||
              "The product database is temporarily unavailable."
          );
        }

        setResult(data);
        return;
      }

      // -------------------------------------------------
      // 3. No barcode: use existing Gemini workflow.
      // -------------------------------------------------

      setStatus(
        "No barcode found. Analysing food with AI..."
      );

      const formData = new FormData();
      formData.append("image", image);

      const response = await fetch("/api/scan", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
        body: formData,
      });

      const data =
        (await response.json()) as FoodAnalysis;

      if (!response.ok) {
        throw new Error(
          data.error || `Scan failed (${response.status})`
        );
      }

      setResult(data);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to analyse food."
      );
    } finally {
      setLoading(false);
      setStatus("");
    }
  }

  const productName =
    result?.food?.food_name ?? result?.name;

  const isBarcodeResult =
    result?.source === "open_food_facts";

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="mb-5">
        <h2 className="text-xl font-semibold text-slate-900">
          Scan Your Food
        </h2>

        <p className="mt-1 text-sm text-slate-600">
          Take a photo of your food or packaged product.
          Barcodes are checked first, followed by AI food
          recognition when no barcode is detected.
        </p>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          selectImage(e.target.files?.[0]);
          e.target.value = "";
        }}
      />

      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        className="w-full rounded-xl bg-emerald-600 px-5 py-4 font-semibold text-white hover:bg-emerald-700"
      >
        📷 Take or Upload Food Photo
      </button>

      {preview && (
        <div className="mt-5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={preview}
            alt="Selected food"
            className="max-h-72 w-full rounded-xl object-contain"
          />
        </div>
      )}

      {!accessToken && (
        <p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
          Sign in to analyse food photos.
        </p>
      )}

      {image && (
        <button
          type="button"
          disabled={loading || !accessToken}
          onClick={scanFood}
          className="mt-4 w-full rounded-xl bg-slate-900 px-5 py-3 font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading ? status || "Processing..." : "Analyse Food"}
        </button>
      )}

      {error && (
        <p
          role="alert"
          className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800"
        >
          {error}
        </p>
      )}

      {result && productName && (
        <div
          aria-live="polite"
          className="mt-6 space-y-4 rounded-xl border border-emerald-200 bg-emerald-50 p-5"
        >
          <div>
            <p className="text-xs font-semibold uppercase text-emerald-700">
              {isBarcodeResult
                ? "Product identified by barcode"
                : "Food identified"}
            </p>

            <h3 className="text-xl font-bold text-slate-900">
              {productName}
            </h3>

            {isBarcodeResult && result.barcode && (
              <p className="mt-1 text-sm text-slate-600">
                Barcode: {result.barcode}
              </p>
            )}

            {result.food && (
              <p className="mt-1 text-sm text-slate-600">
                Confidence: {result.food.confidence}
              </p>
            )}
          </div>

          {isBarcodeResult && result.macros && (
            <div className="rounded-lg bg-white p-4">
              <h4 className="mb-3 text-sm font-semibold text-slate-800">
                Product nutrition per 100g
              </h4>

              <div className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <p className="text-slate-500">Energy</p>
                  <p className="font-semibold">
                    {result.macros.kcal} kcal
                  </p>
                </div>

                <div>
                  <p className="text-slate-500">Sugars</p>
                  <p className="font-semibold">
                    {result.macros.added_sugar_g} g
                  </p>
                </div>

                <div>
                  <p className="text-slate-500">Fibre</p>
                  <p className="font-semibold">
                    {result.macros.fiber_g} g
                  </p>
                </div>

                <div>
                  <p className="text-slate-500">
                    Saturated fat
                  </p>
                  <p className="font-semibold">
                    {result.macros.sat_fat_g} g
                  </p>
                </div>

                <div>
                  <p className="text-slate-500">Protein</p>
                  <p className="font-semibold">
                    {result.macros.protein_g} g
                  </p>
                </div>

                <div>
                  <p className="text-slate-500">Alcohol</p>
                  <p className="font-semibold">
                    {result.macros.alcohol_g} g
                  </p>
                </div>
              </div>
            </div>
          )}

          {result.food?.kcal !== null &&
            result.food?.kcal !== undefined && (
              <p className="text-sm text-slate-700">
                Estimated energy: {result.food.kcal} kcal
              </p>
            )}

          {result.impact && (
            <div className="rounded-lg bg-white p-4">
              <p className="text-sm text-slate-600">
                {isBarcodeResult
                  ? "Visceral Impact Score (per 100g)"
                  : "Estimated Visceral Impact Score"}
              </p>

              <p className="text-3xl font-bold text-slate-900">
                {result.impact.score}/100
              </p>

              <p className="text-sm capitalize text-slate-600">
                {result.impact.tier}
              </p>
            </div>
          )}

          {result.food?.assumptions &&
            result.food.assumptions.length > 0 && (
              <div>
                <h4 className="text-sm font-semibold text-slate-800">
                  Analysis assumptions
                </h4>

                <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-600">
                  {result.food.assumptions.map(
                    (item, index) => (
                      <li key={index}>{item}</li>
                    )
                  )}
                </ul>
              </div>
            )}

          {result.warnings &&
            result.warnings.length > 0 && (
              <div>
                <h4 className="text-sm font-semibold text-slate-800">
                  Data notes
                </h4>

                <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-600">
                  {result.warnings.map(
                    (item, index) => (
                      <li key={index}>{item}</li>
                    )
                  )}
                </ul>
              </div>
            )}

          {result.explanation && (
            <p className="text-sm text-slate-600">
              {result.explanation}
            </p>
          )}

          {result.quota && (
            <p className="text-xs text-slate-500">
              Scans remaining:{" "}
              {result.quota.remaining ?? "Unlimited"}
            </p>
          )}
        </div>
      )}

      <p className="mt-4 text-xs leading-relaxed text-slate-500">
        AI estimates and product database information may
        be incomplete or inaccurate. Barcode nutrition
        values are generally reported per 100g. This is
        not a medical assessment.
      </p>
    </section>
  );
}
