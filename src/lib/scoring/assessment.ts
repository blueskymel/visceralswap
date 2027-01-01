import { combineMacros, scoreBestEffort } from "./estimate.ts";
import type {
  PartialNutrition,
  ScoreConfidence,
} from "./estimate.ts";
import { suggestSwaps, SWAP_THRESHOLD } from "./swaps.ts";
import type { AiSwap, SwapSuggestion } from "./swaps.ts";
import { computeVisceralScore } from "./visceral.ts";
import type {
  VisceralScoreResult,
  VisceralScoringInput,
} from "./types.ts";

export type ImpactCategory = "low" | "moderate" | "high" | "severe";

export interface ImpactInterpretation {
  category: ImpactCategory;
  label: string;
  meaning: string;
  recommendation: string;
}

export type NutritionBasis = "portion" | "per_serving" | "per_100g";

export interface ScoredFood {
  food_name: string;
  confidence: ScoreConfidence;
  score_confidence: ScoreConfidence;
  estimated_portion_g: number | null;
  nutrition_source: string;
  basis: NutritionBasis;
  macros: VisceralScoringInput;
  impact: VisceralScoreResult;
  estimated_fields: string[];
  notes: string[];
  swaps: SwapSuggestion[];
}

export interface ScanAssessment {
  source: "gemini" | "cache" | "open_food_facts";
  status: "estimated" | "multiple_foods";
  name: string;
  impact: VisceralScoreResult;
  score_confidence: ScoreConfidence;
  interpretation: ImpactInterpretation;
  foods: ScoredFood[];
  swaps: SwapSuggestion[];
  assumptions: string[];
  warnings: string[];
  explanation: string;
  barcode?: string;
  brand?: string | null;
  image_url?: string | null;
  categories?: string[];
  per_100g_impact?: VisceralScoreResult;
  serving_g?: number | null;
  quota?: {
    remaining: number | null;
    windowEnd: string;
  };
}

export function interpretImpactScore(score: number): ImpactInterpretation {
  if (score <= 34) {
    return {
      category: "low",
      label: "Low estimated impact",
      meaning:
        "A relatively favourable choice under the VisceralSwap scoring model.",
      recommendation:
        "A good fit for your goal. Portion size and your overall eating pattern still matter.",
    };
  }

  if (score <= 64) {
    return {
      category: "moderate",
      label: "Moderate estimated impact",
      meaning:
        "Some characteristics of this food push the score up.",
      recommendation:
        "Fine occasionally. Check the drivers below and consider one of the swaps.",
    };
  }

  if (score <= 84) {
    return {
      category: "high",
      label: "High estimated impact",
      meaning:
        "This food's profile is likely to work against reducing visceral fat.",
      recommendation:
        "Consider a smaller portion or one of the healthier swaps below.",
    };
  }

  return {
    category: "severe",
    label: "Very high estimated impact",
    meaning:
      "Several factors in this food strongly work against reducing visceral fat.",
    recommendation:
      "Best kept rare. Try one of the healthier swaps below.",
  };
}

const CONFIDENCE_ORDER: ScoreConfidence[] = ["low", "medium", "high"];

export function lowestConfidence(values: ScoreConfidence[]): ScoreConfidence {
  return values.reduce<ScoreConfidence>(
    (lowest, value) =>
      CONFIDENCE_ORDER.indexOf(value) < CONFIDENCE_ORDER.indexOf(lowest)
        ? value
        : lowest,
    "high"
  );
}

export interface FoodInput extends PartialNutrition {
  food_name: string;
  confidence: ScoreConfidence;
  estimated_portion_g: number | null;
  nutrition_source: string;
  healthier_swaps?: AiSwap[];
}

export function scoreFood(
  food: FoodInput,
  basis: NutritionBasis = "portion"
): ScoredFood {
  const result = scoreBestEffort(food, food.confidence);

  return {
    food_name: food.food_name,
    confidence: food.confidence,
    score_confidence: result.score_confidence,
    estimated_portion_g: food.estimated_portion_g,
    nutrition_source: food.nutrition_source,
    basis,
    macros: result.macros,
    impact: result.impact,
    estimated_fields: result.estimated_fields,
    notes: result.notes,
    swaps: suggestSwaps({
      name: food.food_name,
      impact: result.impact,
      isLiquid: result.macros.is_liquid,
      aiSwaps: food.healthier_swaps,
    }),
  };
}

/**
 * Score the foods the user actually ate. With several foods, the meal never
 * scores better than its worst item: summed fibre/protein credits would
 * otherwise let a side dish "cancel out" a high-impact food.
 */
export function mealImpactFromMacros(
  items: VisceralScoringInput[]
): VisceralScoreResult | null {
  if (items.length === 0) return null;
  const impacts = items.map((item) => computeVisceralScore(item));
  if (items.length === 1) return impacts[0];

  const meal = computeVisceralScore(combineMacros(items)!);
  const worst = impacts.reduce((a, b) => (b.score > a.score ? b : a));

  return worst.score > meal.score ? worst : meal;
}

export function scoreMeal(foods: ScoredFood[]): VisceralScoreResult | null {
  if (foods.length === 1) return foods[0].impact;
  return mealImpactFromMacros(foods.map((food) => food.macros));
}

/**
 * Re-score a food the user says was home-cooked from fresh ingredients:
 * it is treated as minimally processed (NOVA 1).
 */
export function asHomeCooked(food: ScoredFood): ScoredFood {
  if (food.macros.nova_group === 1) return food;

  const macros = { ...food.macros, nova_group: 1 as const };
  const impact = computeVisceralScore(macros);

  return {
    ...food,
    macros,
    impact,
    estimated_fields: food.estimated_fields.filter((field) => field !== "nova_group"),
    swaps:
      impact.score < SWAP_THRESHOLD
        ? []
        : food.swaps.filter((swap) => !/less processed/i.test(swap.title)),
  };
}

/** Swaps for every food that needs one, taking turns from the worst-scoring food. */
export function mealSwaps(foods: ScoredFood[], limit = 4): SwapSuggestion[] {
  const seen = new Set<string>();
  const swaps: SwapSuggestion[] = [];
  const queues = [...foods]
    .sort((a, b) => b.impact.score - a.impact.score)
    .map((food) => ({ food, pending: [...food.swaps] }))
    .filter(({ pending }) => pending.length > 0);

  while (swaps.length < limit && queues.some(({ pending }) => pending.length)) {
    for (const { food, pending } of queues) {
      const swap = pending.shift();
      if (!swap || swaps.length >= limit) continue;
      const key = swap.title.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      swaps.push(
        foods.length > 1
          ? { ...swap, reason: `Instead of ${food.food_name}: ${swap.reason}` }
          : swap
      );
    }
  }

  return swaps;
}
