"use client";

import { useMemo, useState } from "react";
import { computeWaistToHeightRatio } from "@/lib/scoring/visceral";

const BADGE_STYLES = {
  underweight_or_low: "bg-emerald-50 text-emerald-800 border-emerald-200",
  healthy: "bg-emerald-50 text-emerald-800 border-emerald-200",
  increased_risk: "bg-amber-50 text-amber-900 border-amber-200",
  high_risk: "bg-red-50 text-red-800 border-red-200",
} as const;

export function WaistCalculator() {
  const [waistCm, setWaistCm] = useState("86");
  const [heightCm, setHeightCm] = useState("175");

  const result = useMemo(() => {
    const w = Number(waistCm);
    const h = Number(heightCm);
    if (!(w > 0) || !(h > 0)) return null;
    return computeWaistToHeightRatio(w, h);
  }, [waistCm, heightCm]);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Free Waist-to-Height Risk Check
          </h2>
          <p className="text-sm text-slate-600">
            No sign-up required. Keep waist under half your height.
          </p>
        </div>
        <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700">
          Zero-cost check
        </span>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-4">
        <label className="block text-sm font-medium text-slate-700">
          Waist (cm)
          <input
            type="number"
            min={30}
            max={250}
            step={0.5}
            value={waistCm}
            onChange={(e) => setWaistCm(e.target.value)}
            className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2 text-slate-900 focus:border-emerald-600 focus:outline-none"
          />
        </label>
        <label className="block text-sm font-medium text-slate-700">
          Height (cm)
          <input
            type="number"
            min={80}
            max={250}
            step={0.5}
            value={heightCm}
            onChange={(e) => setHeightCm(e.target.value)}
            className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2 text-slate-900 focus:border-emerald-600 focus:outline-none"
          />
        </label>
      </div>

      {result && (
        <div
          className={`mt-5 rounded-xl border p-4 ${BADGE_STYLES[result.category]}`}
        >
          <div className="flex items-baseline justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide">
              WHtR: {result.ratio.toFixed(2)}
            </span>
            <span className="text-xs font-medium">
              Target max waist: {result.targetMaxWaistCm} cm
            </span>
          </div>
          <p className="mt-1 text-sm font-medium">
            {result.category === "healthy"
              ? "In the lower-risk range. Focus on preserving lean mass and low-fructose habits."
              : result.category === "increased_risk"
                ? "Elevated visceral signal. Swapping sugary drinks and ultra-processed snacks helps most."
                : result.category === "high_risk"
                  ? "High visceral risk zone. Prioritizing alcohol/fructose cuts and daily walks has strong ROI."
                  : "Below typical reference range."}
          </p>
        </div>
      )}
    </section>
  );
}