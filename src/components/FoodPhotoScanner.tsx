"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";

import { LiveBarcodeScanner } from "@/components/LiveBarcodeScanner";
import { ScanResultCard } from "@/components/ScanResultCard";
import { detectBarcodeInImage } from "@/lib/barcode/detect";
import { hasValidCheckDigit } from "@/lib/barcode/gtin";
import type { FoodLogRequest } from "@/lib/foodlog/validate";
import { prepareUploadImage } from "@/lib/image/prepare";
import type { ScanAssessment } from "@/lib/scoring/assessment";

type Mode = "photo" | "live" | "manual";

class BarcodeNotFoundError extends Error {}

async function lookupBarcode(barcode: string): Promise<ScanAssessment> {
  const response = await fetch("/api/scan", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ barcode }),
  });

  const data = (await response.json()) as ScanAssessment & { error?: string };

  if (response.status === 404) {
    throw new BarcodeNotFoundError(
      `Barcode ${barcode} isn't in the Open Food Facts database yet.`
    );
  }

  if (!response.ok) {
    throw new Error(data.error || "The product database is temporarily unavailable.");
  }

  return data;
}

export function FoodPhotoScanner({
  accessToken,
}: {
  accessToken: string | null;
}) {
  const inputRef = useRef<HTMLInputElement>(null);

  const [mode, setMode] = useState<Mode>("photo");
  const [image, setImage] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState("");
  const [result, setResult] = useState<ScanAssessment | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  function reset() {
    setError("");
    setNotice("");
    setResult(null);
    setStatus("");
  }

  function selectImage(file?: File) {
    reset();
    setImage(null);
    setPreview(null);

    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setError("Please choose a photo.");
      return;
    }

    setImage(file);
    setPreview(URL.createObjectURL(file));
  }

  const runBarcodeLookup = useCallback(async (barcode: string) => {
    setLoading(true);
    setError("");
    setNotice("");
    setResult(null);
    setStatus(`Looking up barcode ${barcode}…`);

    try {
      setResult(await lookupBarcode(barcode));
    } catch (err) {
      setError(
        err instanceof BarcodeNotFoundError
          ? `${err.message} Take a photo of the product or its nutrition panel and we'll estimate it with AI instead.`
          : err instanceof Error
            ? err.message
            : "Unable to look up this barcode."
      );
    } finally {
      setLoading(false);
      setStatus("");
    }
  }, []);

  const onLiveDetected = useCallback(
    (barcode: string) => {
      setMode("photo");
      void runBarcodeLookup(barcode);
    },
    [runBarcodeLookup]
  );

  async function analysePhoto() {
    if (!image || !accessToken || loading) return;

    setLoading(true);
    reset();

    try {
      setStatus("Checking photo for a barcode…");
      const barcode = await detectBarcodeInImage(image);

      if (barcode) {
        setStatus(`Barcode ${barcode} found. Looking up product…`);
        try {
          setResult(await lookupBarcode(barcode));
          return;
        } catch (err) {
          if (!(err instanceof BarcodeNotFoundError)) throw err;
          setNotice(
            `Barcode ${barcode} isn't in the product database yet, so the photo was analysed with AI instead.`
          );
        }
      }

      setStatus("Analysing your food with AI…");

      const upload = await prepareUploadImage(image);
      const formData = new FormData();
      formData.append("image", upload);

      const response = await fetch("/api/scan", {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}` },
        body: formData,
      });

      const data = (await response.json()) as ScanAssessment & { error?: string };

      if (response.status === 429) {
        throw new Error("You've used all your AI scans for now. Barcode lookups are still unlimited.");
      }

      if (!response.ok) {
        throw new Error(data.error || `Scan failed (${response.status})`);
      }

      setResult(data);
    } catch (err) {
      setNotice("");
      setError(err instanceof Error ? err.message : "Unable to analyse food.");
    } finally {
      setLoading(false);
      setStatus("");
    }
  }

  async function logFood(entry: FoodLogRequest) {
    const response = await fetch("/api/food-log", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(entry),
    });

    if (!response.ok) {
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      throw new Error(data.error || "Couldn't save to your food log.");
    }
  }

  function submitManualCode(event: FormEvent) {
    event.preventDefault();
    const code = manualCode.replace(/\D/g, "");

    if (!/^\d{8,14}$/.test(code)) {
      setError("Enter the 8 to 14 digit number printed under the barcode.");
      return;
    }

    if (!hasValidCheckDigit(code)) {
      setError("That number doesn't look like a valid barcode. Please check the digits.");
      return;
    }

    void runBarcodeLookup(code);
  }

  const tabs: Array<{ id: Mode; label: string }> = [
    { id: "photo", label: "📷 Photo" },
    { id: "live", label: "▥ Scan barcode" },
    { id: "manual", label: "⌨️ Type barcode" },
  ];

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
      <div className="mb-4">
        <h2 className="text-xl font-semibold text-slate-900">Scan Your Food</h2>
        <p className="mt-1 text-sm text-slate-600">
          Snap any meal, drink or package to get a Visceral Impact Score and healthier swaps.
        </p>
      </div>

      <div role="tablist" className="mb-4 grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 text-sm">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={mode === tab.id}
            onClick={() => {
              setMode(tab.id);
              setError("");
            }}
            className={`rounded-lg px-2 py-2 font-medium ${
              mode === tab.id ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {mode === "photo" && (
        <>
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(event) => {
              selectImage(event.target.files?.[0]);
              event.target.value = "";
            }}
          />

          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="w-full rounded-xl bg-emerald-600 px-5 py-4 font-semibold text-white hover:bg-emerald-700"
          >
            {image ? "📷 Use a different photo" : "📷 Take or upload a food photo"}
          </button>

          {preview && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview} alt="Selected food" className="mt-4 max-h-72 w-full rounded-xl object-contain" />
          )}

          {!accessToken && (
            <p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Sign in to analyse food photos.</p>
          )}

          {image && (
            <button
              type="button"
              disabled={loading || !accessToken}
              onClick={analysePhoto}
              className="mt-4 w-full rounded-xl bg-slate-900 px-5 py-3 font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading ? status || "Processing…" : "Analyse food"}
            </button>
          )}

          <p className="mt-3 text-xs text-slate-500">
            Tip: for packaged food, include the barcode or nutrition panel in the photo for the most accurate score.
          </p>
        </>
      )}

      {mode === "live" && (
        <LiveBarcodeScanner onDetected={onLiveDetected} onClose={() => setMode("photo")} />
      )}

      {mode === "manual" && (
        <form onSubmit={submitManualCode} className="flex gap-2">
          <input
            inputMode="numeric"
            autoComplete="off"
            placeholder="Number under the barcode"
            value={manualCode}
            onChange={(event) => setManualCode(event.target.value)}
            className="min-w-0 flex-1 rounded-xl border border-slate-300 px-4 py-3 text-lg tracking-wider"
            aria-label="Barcode number"
          />
          <button
            type="submit"
            disabled={loading}
            className="rounded-xl bg-slate-900 px-5 py-3 font-semibold text-white disabled:opacity-50"
          >
            Look up
          </button>
        </form>
      )}

      {loading && !(mode === "photo" && image) && (
        <p className="mt-4 animate-pulse text-sm text-slate-600">{status || "Processing…"}</p>
      )}

      {notice && <p className="mt-4 rounded-xl bg-sky-50 p-3 text-sm text-sky-900">{notice}</p>}

      {error && (
        <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">
          {error}
        </p>
      )}

      {result && (
        <ScanResultCard
          key={`${result.source}-${result.barcode ?? result.name}`}
          result={result}
          onLookupBarcode={(barcode) => {
            window.scrollTo({ top: 0, behavior: "smooth" });
            void runBarcodeLookup(barcode);
          }}
          onLog={accessToken ? logFood : undefined}
        />
      )}

      <p className="mt-4 text-xs leading-relaxed text-slate-500">
        Scores are estimates from AI and product databases and may be inaccurate. This is a dietary guide, not a
        medical assessment.
      </p>
    </section>
  );
}
