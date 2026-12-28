"use client";

import { useMemo, useState } from "react";
import { computeWaistToHeightRatio } from "@/lib/scoring/visceral";

type SexForAssessment = "male" | "female" | "unspecified";

const BADGE_STYLES = {
  underweight_or_low:
    "bg-slate-50 text-slate-800 border-slate-200",

  healthy:
    "bg-emerald-50 text-emerald-800 border-emerald-200",

  increased_risk:
    "bg-amber-50 text-amber-900 border-amber-200",

  high_risk:
    "bg-red-50 text-red-800 border-red-200",
} as const;

const WAIST_THRESHOLDS = {
  male: 94,
  female: 80,
} as const;

export function WaistCalculator() {
  const [waistCm, setWaistCm] = useState("86");
  const [heightCm, setHeightCm] = useState("175");

  const [sex, setSex] =
    useState<SexForAssessment>("unspecified");

  const result = useMemo(() => {
    const waist = Number(waistCm);
    const height = Number(heightCm);

    if (
      waistCm.trim() === "" ||
      heightCm.trim() === "" ||
      !Number.isFinite(waist) ||
      !Number.isFinite(height) ||
      waist < 30 ||
      waist > 250 ||
      height < 80 ||
      height > 250
    ) {
      return null;
    }

    return computeWaistToHeightRatio(
      waist,
      height
    );
  }, [waistCm, heightCm]);

  const waistAssessment = useMemo(() => {
    if (!result || sex === "unspecified") {
      return null;
    }

    const waist = Number(waistCm);

    const threshold = WAIST_THRESHOLDS[sex];

    return {
      threshold,
      aboveThreshold: waist > threshold,
    };
  }, [result, waistCm, sex]);

  const resultMessage = useMemo(() => {
    if (!result) return "";

    switch (result.category) {
      case "healthy":
        return (
          "Your waist-to-height ratio is within " +
          "the commonly recommended range."
        );

      case "increased_risk":
        return (
          "Your waist-to-height ratio indicates " +
          "increased central adiposity. Consider " +
          "reviewing your overall cardiometabolic health."
        );

      case "high_risk":
        return (
          "Your waist-to-height ratio indicates " +
          "high central adiposity. Consider discussing " +
          "your results with a healthcare professional."
        );

      case "underweight_or_low":
        return (
          "Your ratio is below the usual reference " +
          "range. This measurement alone cannot " +
          "determine whether your weight is healthy."
        );

      default:
        return "";
    }
  }, [result]);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      {/* Header */}

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Free Waist & Height Health Check
          </h2>

          <p className="mt-1 text-sm text-slate-600">
            No sign-up required. Understand your
            waist-to-height ratio and waist circumference.
          </p>
        </div>

        <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700">
          Zero-cost check
        </span>
      </div>

      {/* Inputs */}

      <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <label className="block text-sm font-medium text-slate-700">
          Waist (cm)

          <input
            type="number"
            min={30}
            max={250}
            step={0.5}
            value={waistCm}
            onChange={(e) =>
              setWaistCm(e.target.value)
            }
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
            onChange={(e) =>
              setHeightCm(e.target.value)
            }
            className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2 text-slate-900 focus:border-emerald-600 focus:outline-none"
          />
        </label>
      </div>

      {/* Sex selection */}

      <div className="mt-5">
        <label
          htmlFor="sex-assessment"
          className="block text-sm font-medium text-slate-700"
        >
          Sex for waist-circumference assessment
        </label>

        <select
          id="sex-assessment"
          value={sex}
          onChange={(e) =>
            setSex(
              e.target.value as SexForAssessment
            )
          }
          className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 focus:border-emerald-600 focus:outline-none"
        >
          <option value="unspecified">
            Prefer not to specify
          </option>

          <option value="male">
            Male
          </option>

          <option value="female">
            Female
          </option>
        </select>

        <p className="mt-1.5 text-xs text-slate-500">
          Optional. Waist-to-height ratio uses the
          same formula regardless of sex. This
          selection only affects the additional
          waist-circumference assessment.
        </p>
      </div>

      {/* Invalid input */}

      {!result && (
        <p
          role="alert"
          className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"
        >
          Enter a waist measurement between 30 and
          250 cm and a height between 80 and 250 cm.
        </p>
      )}

      {/* Waist-to-height result */}

      {result && (
        <div
          className={`mt-5 rounded-xl border p-4 ${
            BADGE_STYLES[result.category]
          }`}
          aria-live="polite"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide">
              WHtR: {result.ratio.toFixed(2)}
            </span>

            <span className="text-xs font-medium">
              Reference waist at 0.5:{" "}
              {result.targetMaxWaistCm} cm
            </span>
          </div>

          <p className="mt-2 text-sm font-medium">
            {resultMessage}
          </p>

          <p className="mt-2 text-xs opacity-80">
            General guidance is to keep waist
            circumference below half your height.
          </p>
        </div>
      )}

      {/* Sex-specific waist assessment */}

      {waistAssessment && (
        <div
          className={`mt-4 rounded-xl border p-4 ${
            waistAssessment.aboveThreshold
              ? "border-amber-200 bg-amber-50 text-amber-900"
              : "border-emerald-200 bg-emerald-50 text-emerald-800"
          }`}
        >
          <h3 className="text-sm font-semibold">
            Waist Circumference Assessment
          </h3>

          <div className="mt-2 flex flex-wrap justify-between gap-2 text-sm">
            <span>
              Your waist: {waistCm} cm
            </span>

            <span>
              Reference threshold:{" "}
              {waistAssessment.threshold} cm
            </span>
          </div>

          <p className="mt-2 text-sm">
            {waistAssessment.aboveThreshold
              ? (
                "Your waist circumference exceeds " +
                "the selected reference threshold. " +
                "This may indicate increased " +
                "cardiometabolic risk."
              )
              : (
                "Your waist circumference is not " +
                "above the selected reference threshold. " +
                "This does not rule out other health risks."
              )}
          </p>
        </div>
      )}

      {/* Limitations */}

      <div className="mt-5 rounded-xl bg-slate-50 p-4">
        <h3 className="text-sm font-semibold text-slate-800">
          Important to know
        </h3>

        <ul className="mt-2 list-disc space-y-1 pl-5 text-xs leading-relaxed text-slate-600">
          <li>
            These measurements estimate central
            adiposity; they do not directly measure
            visceral fat.
          </li>

          <li>
            Waist-to-height ratio is a screening
            indicator, not a medical diagnosis.
          </li>

          <li>
            Waist-circumference thresholds may not
            be appropriate for every population
            or medical circumstance.
          </li>

          <li>
            Pregnancy and certain medical conditions
            can affect the interpretation.
          </li>

          <li>
            Consult a qualified healthcare
            professional for individual risk
            assessment.
          </li>
        </ul>
      </div>
    </section>
  );
}