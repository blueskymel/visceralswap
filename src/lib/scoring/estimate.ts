import { computeVisceralScore } from "./visceral.ts";
import type {
  VisceralScoreResult,
  VisceralScoringInput,
} from "./types.ts";

export type ScoreConfidence = "low" | "medium" | "high";

export interface PartialNutrition {
  food_name?: string | null;
  kcal: number | null;
  carbohydrates_g?: number | null;
  total_sugar_g?: number | null;
  added_sugar_g: number | null;
  fiber_g: number | null;
  sat_fat_g: number | null;
  protein_g: number | null;
  alcohol_g: number | null;
  nova_group: 1 | 2 | 3 | 4 | null;
  is_liquid: boolean;
  preparation?: string | null;
  is_fried?: boolean;
}

export interface FilledNutrition {
  macros: VisceralScoringInput;
  estimated_fields: string[];
  notes: string[];
}

export interface BestEffortScore extends FilledNutrition {
  impact: VisceralScoreResult;
  score_confidence: ScoreConfidence;
}

const ALCOHOLIC =
  /\b(beer|lager|ale|stout|wine|cider|vodka|whisk(e)?y|gin|rum|tequila|cocktail|spritz|prosecco|champagne|sake|soju|margarita|mojito|sangria)\b/i;

const NON_ALCOHOLIC =
  /(alcohol[- ]?free|non[- ]?alcoholic|\b0\.0\b|zero alcohol)/i;

const ULTRA_PROCESSED_HINT =
  /\b(soda|cola|soft drink|energy drink|chips|crisps|nuggets|hot dog|sausage|candy|lollies|cookie|biscuit|donut|doughnut|cereal|instant noodles|frozen pizza|ice cream|chocolate bar|muesli bar|protein bar)\b/i;

const DEEP_FRIED =
  /\b(deep[- ]?fried|fried|battered|tempura|fries|hot chips|crisps|potato chips|corn chips|tortilla chips|schnitzel|nuggets|fritters?|doughnuts?|donuts?|churros?|spring rolls?|samosas?|onion rings|hash browns?|fish and chips|fried chicken)\b/i;

// Lightly cooked in a pan or air fryer; not treated as deep-fried.
const LIGHTLY_FRIED = /\b(stir[- ]?fr(y|ied)|air[- ]?fr(y|ied|yer)|pan[- ]?fried|fried eggs?)\b/i;

export function looksDeepFried(text: string): boolean {
  return DEEP_FRIED.test(text) && !LIGHTLY_FRIED.test(text);
}

function isKnown(value: number | null | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Replace unknown nutrient values with conservative best-effort estimates
 * so a score can always be produced. Every substitution is recorded so the
 * UI can show how much of the score is inferred.
 */
export function fillMissingNutrition(
  input: PartialNutrition
): FilledNutrition {
  const estimated: string[] = [];
  const notes: string[] = [];
  const name = input.food_name ?? "";

  let nova = input.nova_group;
  if (nova === null) {
    nova = ULTRA_PROCESSED_HINT.test(name) ? 4 : 3;
    estimated.push("nova_group");
    notes.push(
      nova === 4
        ? "Processing level assumed to be ultra-processed (NOVA 4)."
        : "Processing level assumed to be processed (NOVA 3)."
    );
  }

  let alcohol = input.alcohol_g;
  if (!isKnown(alcohol)) {
    if (ALCOHOLIC.test(name) && !NON_ALCOHOLIC.test(name)) {
      alcohol = 14;
      estimated.push("alcohol_g");
      notes.push("Alcohol assumed to be about one to one-and-a-half standard drinks.");
    } else {
      alcohol = 0;
    }
  }

  let addedSugar = input.added_sugar_g;
  if (!isKnown(addedSugar)) {
    estimated.push("added_sugar_g");
    if (isKnown(input.total_sugar_g)) {
      const share = nova === 4 ? 0.8 : nova === 3 ? 0.5 : 0.1;
      addedSugar = round1(input.total_sugar_g * share);
      notes.push(
        `Added sugar estimated as ${Math.round(share * 100)}% of total sugar.`
      );
    } else {
      addedSugar = 0;
      notes.push("Added sugar unknown; assumed none.");
    }
  }

  let fiber = input.fiber_g;
  if (!isKnown(fiber)) {
    fiber = 0;
    estimated.push("fiber_g");
    notes.push("Fibre unknown; no fibre credit applied.");
  }

  let satFat = input.sat_fat_g;
  if (!isKnown(satFat)) {
    satFat = 0;
    estimated.push("sat_fat_g");
    notes.push("Saturated fat unknown; assumed none.");
  }

  let protein = input.protein_g;
  if (!isKnown(protein)) {
    protein = 0;
    estimated.push("protein_g");
    notes.push("Protein unknown; no protein credit applied.");
  }

  let kcal = input.kcal;
  if (!isKnown(kcal)) {
    const carbs = isKnown(input.carbohydrates_g)
      ? input.carbohydrates_g
      : isKnown(input.total_sugar_g)
        ? input.total_sugar_g
        : addedSugar;
    // Saturated fat is roughly a third to half of total fat in most foods.
    kcal = round1(protein * 4 + carbs * 4 + satFat * 2.5 * 9 + alcohol * 7);
    estimated.push("kcal");
    notes.push("Energy estimated from the other nutrients.");
  }

  return {
    macros: {
      kcal,
      added_sugar_g: addedSugar,
      fiber_g: fiber,
      sat_fat_g: satFat,
      protein_g: protein,
      alcohol_g: alcohol,
      nova_group: nova,
      is_liquid: input.is_liquid,
      is_fried:
        input.is_fried ??
        looksDeepFried(`${name} ${input.preparation ?? ""}`),
      ...(isKnown(input.carbohydrates_g)
        ? { carbohydrates_g: input.carbohydrates_g }
        : {}),
    },
    estimated_fields: estimated,
    notes,
  };
}

const CORE_FIELDS = new Set([
  "kcal",
  "added_sugar_g",
  "sat_fat_g",
  "nova_group",
  "alcohol_g",
]);

export function scoreConfidence(
  base: ScoreConfidence,
  estimatedFields: string[]
): ScoreConfidence {
  const coreMissing = estimatedFields.filter((field) =>
    CORE_FIELDS.has(field)
  ).length;

  if (coreMissing >= 3) return "low";
  if (coreMissing >= 1 || estimatedFields.length >= 3) {
    return base === "high" ? "medium" : "low";
  }
  return base;
}

export function scoreBestEffort(
  input: PartialNutrition,
  baseConfidence: ScoreConfidence = "medium"
): BestEffortScore {
  const filled = fillMissingNutrition(input);

  return {
    ...filled,
    impact: computeVisceralScore(filled.macros),
    score_confidence: scoreConfidence(
      baseConfidence,
      filled.estimated_fields
    ),
  };
}

/**
 * Sum several foods into one meal. Processing level is the energy-weighted
 * average so a small condiment does not make a whole plate "ultra-processed".
 */
export function combineMacros(
  items: VisceralScoringInput[]
): VisceralScoringInput | null {
  if (items.length === 0) return null;

  const sum = (
    key: "kcal" | "added_sugar_g" | "fiber_g" | "sat_fat_g" | "protein_g" | "alcohol_g"
  ) => round1(items.reduce((total, item) => total + item[key], 0));

  const totalKcal = items.reduce((total, item) => total + item.kcal, 0);

  const weightedNova =
    totalKcal > 0
      ? items.reduce((total, item) => total + item.nova_group * item.kcal, 0) /
        totalKcal
      : Math.max(...items.map((item) => item.nova_group));

  const nova = Math.min(4, Math.max(1, Math.round(weightedNova))) as
    | 1
    | 2
    | 3
    | 4;

  return {
    kcal: sum("kcal"),
    added_sugar_g: sum("added_sugar_g"),
    fiber_g: sum("fiber_g"),
    sat_fat_g: sum("sat_fat_g"),
    protein_g: sum("protein_g"),
    alcohol_g: sum("alcohol_g"),
    nova_group: nova,
    is_liquid: items.every((item) => item.is_liquid),
    is_fried: items.some((item) => item.is_fried),
    ...(items.every((item) => typeof item.carbohydrates_g === "number")
      ? { carbohydrates_g: round1(items.reduce((total, item) => total + item.carbohydrates_g!, 0)) }
      : {}),
  };
}
