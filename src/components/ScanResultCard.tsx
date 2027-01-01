"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";

import { ImpactScale } from "@/components/ImpactScale";

import type { FoodLogRequest } from "@/lib/foodlog/validate";

import {
  asHomeCooked,
  interpretImpactScore,
  lowestConfidence,
  mealSwaps,
  scoreMeal,
} from "@/lib/scoring/assessment";
import type {
  ScanAssessment,
  ScoredFood,
} from "@/lib/scoring/assessment";
import { combineMacros } from "@/lib/scoring/estimate";
import { SWAP_THRESHOLD } from "@/lib/scoring/swaps";
import type { SwapSuggestion } from "@/lib/scoring/swaps";
import type {
  ScoreDriver,
  VisceralScoringInput,
} from "@/lib/scoring/types";
import { getImpactDisplay } from "@/lib/vision/impact-display";

const NOVA_LABELS: Record<number, string> = {
  1: "Unprocessed",
  2: "Culinary ingredient",
  3: "Processed",
  4: "Ultra-processed",
};

const CONFIDENCE_STYLES = {
  high: "bg-emerald-100 text-emerald-800",
  medium: "bg-amber-100 text-amber-800",
  low: "bg-slate-200 text-slate-700",
};

function ScoreGauge({ score }: { score: number }) {
  const display = getImpactDisplay(score);
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const filled = (Math.max(0, Math.min(100, score)) / 100) * circumference;

  return (
    <div className="relative h-36 w-36 shrink-0">
      <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
        <circle cx="60" cy="60" r={radius} fill="none" stroke="#e2e8f0" strokeWidth="12" />
        <circle
          cx="60"
          cy="60"
          r={radius}
          fill="none"
          stroke={display.stroke}
          strokeWidth="12"
          strokeLinecap="round"
          strokeDasharray={`${filled} ${circumference}`}
          style={{ transition: "stroke-dasharray 600ms ease" }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className={`text-4xl font-bold ${display.textClass}`}>{score}</span>
        <span className="text-xs text-slate-500">out of 100</span>
      </div>
    </div>
  );
}

function Drivers({ drivers }: { drivers: ScoreDriver[] }) {
  const visible = drivers
    .filter((driver) => driver.factor !== "baseline" && driver.points !== 0)
    .sort((a, b) => Math.abs(b.points) - Math.abs(a.points));

  if (visible.length === 0) return null;

  const max = Math.max(20, ...visible.map((driver) => Math.abs(driver.points)));

  return (
    <div className="rounded-xl bg-white p-4">
      <h4 className="mb-3 text-sm font-semibold text-slate-800">
        What&apos;s driving this score
      </h4>
      <ul className="space-y-2">
        {visible.map((driver) => {
          const harmful = driver.points > 0;
          return (
            <li key={driver.factor} className="grid grid-cols-[8.5rem_1fr_3rem] items-center gap-2 text-sm">
              <span className="truncate text-slate-700">{driver.label}</span>
              <div className="h-2.5 rounded-full bg-slate-100">
                <div
                  className={`h-full rounded-full ${harmful ? "bg-orange-400" : "bg-emerald-400"}`}
                  style={{ width: `${(Math.abs(driver.points) / max) * 100}%` }}
                />
              </div>
              <span className={`text-right font-semibold ${harmful ? "text-orange-700" : "text-emerald-700"}`}>
                {harmful ? "+" : "−"}
                {Math.round(Math.abs(driver.points))}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function NutritionGrid({
  macros,
  estimatedFields,
  heading,
}: {
  macros: VisceralScoringInput;
  estimatedFields: string[];
  heading: string;
}) {
  const unit = macros.is_liquid ? "ml" : "g";
  const est = (field: string) => estimatedFields.includes(field);

  const cells: Array<{ label: string; value: string; field: string; hide?: boolean }> = [
    { label: "Energy", value: `${Math.round(macros.kcal)} kcal`, field: "kcal" },
    { label: "Added sugar", value: `${macros.added_sugar_g} g`, field: "added_sugar_g" },
    { label: "Saturated fat", value: `${macros.sat_fat_g} g`, field: "sat_fat_g" },
    { label: "Fibre", value: `${macros.fiber_g} g`, field: "fiber_g" },
    { label: "Protein", value: `${macros.protein_g} g`, field: "protein_g" },
    { label: "Alcohol", value: `${macros.alcohol_g} g`, field: "alcohol_g", hide: macros.alcohol_g === 0 },
    { label: "Processing", value: NOVA_LABELS[macros.nova_group], field: "nova_group" },
  ];

  return (
    <div className="rounded-xl bg-white p-4">
      <h4 className="mb-3 text-sm font-semibold text-slate-800">
        {heading.replace("{unit}", unit)}
      </h4>
      <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
        {cells
          .filter((cell) => !cell.hide)
          .map((cell) => (
            <div key={cell.label}>
              <p className="text-slate-500">{cell.label}</p>
              <p className="font-semibold text-slate-900">
                {est(cell.field) ? "~" : ""}
                {cell.value}
                {est(cell.field) && (
                  <span className="ml-1 text-xs font-normal text-slate-400">est.</span>
                )}
              </p>
            </div>
          ))}
      </div>
    </div>
  );
}

const SOURCE_LABELS: Record<SwapSuggestion["source"], string> = {
  ai: "Suggested for this food",
  guide: "Swap tip",
  database: "Better product",
};

function SwapList({
  swaps,
  loadingProducts,
  onLookupBarcode,
}: {
  swaps: SwapSuggestion[];
  loadingProducts: boolean;
  onLookupBarcode?: (barcode: string) => void;
}) {
  return (
    <div className="rounded-xl border border-emerald-200 bg-white p-4">
      <h4 className="text-sm font-semibold text-slate-800">
        🔄 Healthier swaps
      </h4>
      <p className="mb-3 text-xs text-slate-500">
        Options that should score lower for visceral fat.
      </p>
      <ul className="space-y-3">
        {swaps.map((swap) => (
          <li key={`${swap.source}-${swap.title}`} className="flex gap-3 rounded-lg bg-emerald-50 p-3">
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700">
                {SOURCE_LABELS[swap.source]}
              </p>
              <p className="font-semibold text-slate-900">{swap.title}</p>
              {swap.reason && <p className="text-sm text-slate-600">{swap.reason}</p>}
              {swap.barcode && onLookupBarcode && (
                <button
                  type="button"
                  onClick={() => onLookupBarcode(swap.barcode!)}
                  className="mt-1 text-sm font-medium text-emerald-700 underline"
                >
                  View this product
                </button>
              )}
            </div>
            {typeof swap.score === "number" && (
              <span className={`h-fit shrink-0 rounded-full px-2.5 py-1 text-sm font-bold ${getImpactDisplay(swap.score).className}`}>
                {swap.score}
              </span>
            )}
          </li>
        ))}
        {loadingProducts && (
          <li className="animate-pulse rounded-lg bg-slate-50 p-3 text-sm text-slate-500">
            Searching for better products in this category…
          </li>
        )}
      </ul>
    </div>
  );
}

function FoodPicker({
  foods,
  selected,
  onToggle,
}: {
  foods: ScoredFood[];
  selected: boolean[];
  onToggle: (index: number) => void;
}) {
  return (
    <div className="rounded-xl bg-white p-4">
      <h4 className="text-sm font-semibold text-slate-800">Foods on this plate</h4>
      <p className="mb-3 text-xs text-slate-500">Untick anything you didn&apos;t eat to update the score.</p>
      <ul className="space-y-2">
        {foods.map((food, index) => (
          <li key={`${food.food_name}-${index}`}>
            <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-slate-100 p-2.5 hover:bg-slate-50">
              <input
                type="checkbox"
                checked={selected[index]}
                onChange={() => onToggle(index)}
                className="h-4 w-4 accent-emerald-600"
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium text-slate-900">{food.food_name}</span>
                <span className="text-xs text-slate-500">
                  {food.estimated_portion_g ? `~${Math.round(food.estimated_portion_g)} ${food.macros.is_liquid ? "ml" : "g"} · ` : ""}
                  {Math.round(food.macros.kcal)} kcal
                </span>
              </span>
              <span className={`shrink-0 rounded-full px-2.5 py-1 text-sm font-bold ${getImpactDisplay(food.impact.score).className}`}>
                {food.impact.score}
              </span>
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ScanResultCard({
  result,
  onLookupBarcode,
  onLog,
}: {
  result: ScanAssessment;
  onLookupBarcode?: (barcode: string) => void;
  onLog?: (entry: FoodLogRequest) => Promise<void>;
}) {
  const [selected, setSelected] = useState<boolean[]>(() => result.foods.map(() => true));
  const [products, setProducts] = useState<SwapSuggestion[]>([]);
  const [productsLoaded, setProductsLoaded] = useState(false);
  const [logState, setLogState] = useState<"idle" | "saving" | "saved">("idle");
  const [logError, setLogError] = useState("");
  const [homeCooked, setHomeCooked] = useState(false);

  const isBarcode = result.source === "open_food_facts";
  const multiple = result.foods.length > 1;
  const canBeHomeCooked =
    !isBarcode && result.foods.some((food) => food.macros.nova_group > 1);

  const foods = useMemo(
    () => (homeCooked ? result.foods.map(asHomeCooked) : result.foods),
    [homeCooked, result.foods]
  );

  const chosen = useMemo(
    () => foods.filter((_, index) => selected[index]),
    [foods, selected]
  );

  async function logFood() {
    if (!onLog || chosen.length === 0) return;

    setLogState("saving");
    setLogError("");

    try {
      await onLog({
        name: multiple ? chosen.map((food) => food.food_name).join(" + ") : result.name,
        source: isBarcode ? "barcode" : "photo",
        barcode: result.barcode ?? null,
        foods: chosen.map((food) => ({
          food_name: food.food_name,
          portion_g: food.estimated_portion_g,
          macros: food.macros,
        })),
      });
      setLogState("saved");
    } catch (err) {
      setLogState("idle");
      setLogError(err instanceof Error ? err.message : "Couldn't save to your food log.");
    }
  }

  const impact = useMemo(
    () => (multiple ? scoreMeal(chosen) : foods[0].impact),
    [multiple, chosen, foods]
  );

  const macros = useMemo(
    () => combineMacros(chosen.map((food) => food.macros)),
    [chosen]
  );

  const swaps = useMemo(
    () => (multiple ? mealSwaps(chosen) : foods[0].swaps),
    [multiple, chosen, foods]
  );

  const needsSwaps = impact !== null && impact.score >= SWAP_THRESHOLD;
  const wantsProducts = isBarcode && Boolean(result.barcode) && needsSwaps;
  const loadingProducts = wantsProducts && !productsLoaded;

  useEffect(() => {
    if (!wantsProducts) return;

    const controller = new AbortController();

    fetch(`/api/alternatives?barcode=${encodeURIComponent(result.barcode!)}`, {
      signal: controller.signal,
    })
      .then((response) => response.json())
      .then((data: { alternatives?: SwapSuggestion[] }) => {
        setProducts(data.alternatives ?? []);
      })
      .catch(() => {
        // Product alternatives are optional; tips still show.
      })
      .finally(() => {
        if (!controller.signal.aborted) setProductsLoaded(true);
      });

    return () => controller.abort();
  }, [wantsProducts, result.barcode]);

  const interpretation = impact ? interpretImpactScore(impact.score) : null;
  const display = impact ? getImpactDisplay(impact.score) : null;
  const confidence = lowestConfidence(chosen.map((food) => food.score_confidence));
  const estimatedFields = multiple
    ? Array.from(new Set(chosen.flatMap((food) => food.estimated_fields)))
    : foods[0].estimated_fields;

  const nutritionHeading = isBarcode
    ? result.serving_g
      ? `Nutrition per serving (${result.serving_g} {unit})`
      : "Nutrition per 100 {unit}"
    : multiple
      ? "Estimated nutrition for selected foods"
      : "Estimated nutrition for this portion";

  const allSwaps = needsSwaps ? [...products, ...swaps] : [];

  return (
    <div aria-live="polite" className="mt-6 space-y-4 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:p-5">
      <div className="flex gap-4">
        {result.image_url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={result.image_url} alt="" className="h-16 w-16 shrink-0 rounded-lg bg-white object-contain" />
        )}
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            {isBarcode ? "Product found by barcode" : multiple ? "Meal identified" : "Food identified"}
          </p>
          <h3 className="text-xl font-bold text-slate-900">{result.name}</h3>
          <p className="text-sm text-slate-600">
            {[result.brand, result.barcode && `Barcode ${result.barcode}`].filter(Boolean).join(" · ")}
          </p>
        </div>
      </div>

      {impact && interpretation && display ? (
        <div className="rounded-xl bg-white p-4">
          <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-center">
            <ScoreGauge score={impact.score} />
            <div className="text-center sm:text-left">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Visceral Impact Score</p>
              <p className={`text-lg font-bold ${display.textClass}`}>{interpretation.label}</p>
              <p className="mt-1 text-sm text-slate-600">{interpretation.meaning}</p>
              <p className="mt-1 text-sm font-medium text-slate-800">{interpretation.recommendation}</p>
              <span className={`mt-2 inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${CONFIDENCE_STYLES[confidence]}`}>
                {confidence[0].toUpperCase() + confidence.slice(1)} confidence
              </span>
            </div>
          </div>
          <div className="mt-5 border-t border-slate-100 pt-4">
            <ImpactScale score={impact.score} title="Where this sits on the scale" />
          </div>
          {isBarcode && result.per_100g_impact && result.serving_g && (
            <p className="mt-2 text-xs text-slate-500">
              Per 100 {result.foods[0].macros.is_liquid ? "ml" : "g"}: {result.per_100g_impact.score}/100
            </p>
          )}
        </div>
      ) : (
        <p className="rounded-xl bg-white p-4 text-sm text-slate-600">Select at least one food to see a score.</p>
      )}

      {canBeHomeCooked && (
        <label className="flex cursor-pointer items-start gap-3 rounded-xl bg-white p-4">
          <input
            type="checkbox"
            checked={homeCooked}
            onChange={(event) => {
              setHomeCooked(event.target.checked);
              if (logState === "saved") setLogState("idle");
            }}
            className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-600"
          />
          <span>
            <span className="block text-sm font-semibold text-slate-900">Home-cooked from fresh ingredients</span>
            <span className="block text-xs text-slate-500">
              Tick this if you made it yourself from fresh meat, fish, vegetables or grains. It&apos;s then scored as
              unprocessed rather than processed.
            </span>
          </span>
        </label>
      )}

      {multiple && (
        <FoodPicker
          foods={foods}
          selected={selected}
          onToggle={(index) => {
            setSelected((current) => current.map((value, i) => (i === index ? !value : value)));
            if (logState === "saved") setLogState("idle");
          }}
        />
      )}

      {onLog && impact && (
        <div className="rounded-xl bg-white p-4">
          {logState === "saved" ? (
            <p className="text-sm font-medium text-emerald-800">
              ✅ Added to your food log.{" "}
              <Link href="/progress" className="underline">
                See your progress
              </Link>
            </p>
          ) : (
            <button
              type="button"
              disabled={logState === "saving"}
              onClick={logFood}
              className="w-full rounded-xl bg-emerald-600 px-5 py-3 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {logState === "saving"
                ? "Saving…"
                : multiple
                  ? `Add ${chosen.length} selected ${chosen.length === 1 ? "food" : "foods"} to my food log`
                  : "Add to my food log"}
            </button>
          )}
          {logError && <p role="alert" className="mt-2 text-sm text-red-700">{logError}</p>}
        </div>
      )}

      {impact && <Drivers drivers={impact.drivers} />}

      {allSwaps.length > 0 || (needsSwaps && loadingProducts) ? (
        <SwapList swaps={allSwaps} loadingProducts={loadingProducts} onLookupBarcode={onLookupBarcode} />
      ) : (
        impact &&
        !needsSwaps && (
          <p className="rounded-xl bg-emerald-100 p-4 text-sm font-medium text-emerald-900">
            ✅ Good choice for your visceral fat goals — no swap needed.
          </p>
        )
      )}

      {macros && <NutritionGrid macros={macros} estimatedFields={estimatedFields} heading={nutritionHeading} />}

      {(result.assumptions.length > 0 || result.warnings.length > 0 || result.explanation) && (
        <details className="rounded-xl bg-white p-4 text-sm text-slate-600">
          <summary className="cursor-pointer font-semibold text-slate-800">How this was estimated</summary>
          {result.explanation && <p className="mt-2">{result.explanation}</p>}
          {[...result.warnings, ...result.assumptions].length > 0 && (
            <ul className="mt-2 list-disc space-y-1 pl-5">
              {[...result.warnings, ...result.assumptions].map((item, index) => (
                <li key={index}>{item}</li>
              ))}
            </ul>
          )}
        </details>
      )}

      {result.quota && (
        <p className="text-xs text-slate-500">
          AI scans remaining: {result.quota.remaining ?? "Unlimited"}
        </p>
      )}
    </div>
  );
}
