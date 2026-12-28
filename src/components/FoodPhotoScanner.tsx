"use client";

import { useRef, useState } from "react";

interface FoodPhotoScannerProps {
  accessToken: string | null;
}

interface FoodAnalysis {
  source: string;
  food?: {
    food_name: string;
    confidence: string;
    estimated_portion_g: number | null;
    kcal: number | null;
    assumptions: string[];
  };
  impact?: {
    score: number;
    tier: string;
    flags: string[];
  } | null;
  status?: string;
  explanation?: string;
  error?: string;
  quota?: {
    remaining: number | null;
    windowEnd: string;
  };
}

const MAX_SIZE = 4 * 1024 * 1024;

export function FoodPhotoScanner({
  accessToken,
}: FoodPhotoScannerProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  const [image, setImage] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<FoodAnalysis | null>(null);
  const [error, setError] = useState("");

  function selectImage(file?: File) {
    setError("");
    setResult(null);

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
      const formData = new FormData();
      formData.append("image", image);

      const response = await fetch("/api/scan", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
        body: formData,
      });

      const data = (await response.json()) as FoodAnalysis;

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
    }
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="mb-5">
        <h2 className="text-xl font-semibold text-slate-900">
          Scan Your Food
        </h2>

        <p className="mt-1 text-sm text-slate-600">
          Take a photo to identify your food and estimate
          its nutritional impact.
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
          {loading ? "Analysing food..." : "Analyse Food"}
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

      {result?.food && (
        <div
          aria-live="polite"
          className="mt-6 space-y-4 rounded-xl border border-emerald-200 bg-emerald-50 p-5"
        >
          <div>
            <p className="text-xs font-semibold uppercase text-emerald-700">
              Food identified
            </p>

            <h3 className="text-xl font-bold text-slate-900">
              {result.food.food_name}
            </h3>

            <p className="mt-1 text-sm text-slate-600">
              Confidence: {result.food.confidence}
            </p>
          </div>

          {result.food.kcal !== null && (
            <p className="text-sm text-slate-700">
              Estimated energy: {result.food.kcal} kcal
            </p>
          )}

          {result.impact ? (
            <div className="rounded-lg bg-white p-4">
              <p className="text-sm text-slate-600">
                Estimated Visceral Impact Score
              </p>

              <p className="text-3xl font-bold text-slate-900">
                {result.impact.score}/100
              </p>

              <p className="text-sm capitalize text-slate-600">
                {result.impact.tier}
              </p>
            </div>
          ) : (
            <p className="text-sm text-slate-700">
              Insufficient nutritional information for
              a reliable numerical score.
            </p>
          )}

          {result.explanation && (
            <p className="text-sm text-slate-600">
              {result.explanation}
            </p>
          )}

          {result.food.assumptions?.length > 0 && (
            <div>
              <h4 className="text-sm font-semibold text-slate-800">
                Analysis assumptions
              </h4>

              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-600">
                {result.food.assumptions.map((item, index) => (
                  <li key={index}>{item}</li>
                ))}
              </ul>
            </div>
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
        AI estimates may be inaccurate. Photos cannot
        reliably establish exact ingredients, portion
        sizes or nutritional values. This is not a
        medical assessment.
      </p>
    </section>
  );
}