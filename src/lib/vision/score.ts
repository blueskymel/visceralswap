import { computeVisceralScore } from "@/lib/scoring/visceral";

import type {
  FoodVisionExtraction,
  FoodVisionItem,
} from "./gemini";

// ---------------------------------------------------------
// Score interpretation
// ---------------------------------------------------------

export type ImpactCategory =
  | "low"
  | "moderate"
  | "high"
  | "severe";

export interface ImpactInterpretation {
  category: ImpactCategory;
  label: string;
  meaning: string;
  recommendation: string;
}

// ---------------------------------------------------------
// Interpret a numerical impact score
// ---------------------------------------------------------

export function interpretImpactScore(
  score: number
): ImpactInterpretation {
  if (score <= 34) {
    return {
      category: "low",
      label: "Low estimated impact",

      meaning:
        "This food has a relatively low impact score under the VisceralSwap scoring model. Lower scores indicate a more favourable nutritional profile according to the factors assessed.",

      recommendation:
        "Generally a more favourable option within this scoring system. Portion size and overall dietary pattern still matter.",
    };
  }

  if (score <= 64) {
    return {
      category: "moderate",
      label: "Moderate estimated impact",

      meaning:
        "This food has a moderate impact score under the VisceralSwap scoring model. Some nutritional characteristics contribute to a higher score.",

      recommendation:
        "Consider portion size, added sugar, saturated fat and fibre content when comparing alternatives.",
    };
  }

  if (score <= 84) {
    return {
      category: "high",
      label: "High estimated impact",

      meaning:
        "This food has a high impact score under the VisceralSwap scoring model. Its estimated nutritional characteristics are less favourable according to the factors assessed.",

      recommendation:
        "Consider a smaller portion or an alternative with a more favourable nutritional profile.",
    };
  }

  return {
    category: "severe",
    label: "Very high estimated impact",

    meaning:
      "This food has a very high impact score under the VisceralSwap scoring model. Several assessed nutritional characteristics may contribute to the result.",

    recommendation:
      "Consider alternatives with lower added sugar, saturated fat or alcohol content, depending on the factors driving the score.",
  };
}

// ---------------------------------------------------------
// Individual food scoring
// ---------------------------------------------------------

function scoreSingleFood(
  food: FoodVisionItem
) {
  const required = [
    food.kcal,
    food.added_sugar_g,
    food.fiber_g,
    food.sat_fat_g,
    food.protein_g,
    food.alcohol_g,
    food.nova_group,
  ];

  if (required.some((value) => value === null)) {
    return {
      impact: null,
      status: "insufficient_data" as const,

      interpretation: null,

      explanation:
        "Some nutritional information needed for the VisceralSwap score is unavailable. The food has been identified, but a reliable numerical score cannot be calculated from the available estimates.",
    };
  }

  const macros = {
    kcal: food.kcal!,
    added_sugar_g: food.added_sugar_g!,
    fiber_g: food.fiber_g!,
    sat_fat_g: food.sat_fat_g!,
    protein_g: food.protein_g!,
    alcohol_g: food.alcohol_g!,
    nova_group: food.nova_group!,
    is_liquid: food.is_liquid,
  };

  const impact = computeVisceralScore(macros);

  const interpretation =
    interpretImpactScore(impact.score);

  return {
    impact,
    status: "estimated" as const,
    interpretation,

    explanation:
      `Impact score ${impact.score}/100: ` +
      interpretation.meaning +
      " This is a model-based dietary comparison, not a measurement of visceral fat or a clinical risk assessment.",
  };
}

// ---------------------------------------------------------
// Public scoring function
// ---------------------------------------------------------

export function scoreExtractedFood(
  food: FoodVisionExtraction
) {
  // -------------------------------------------------------
  // Multiple-food support
  // -------------------------------------------------------

  if (
    Array.isArray(food.foods) &&
    food.foods.length > 1
  ) {
    const foodScores = food.foods.map(
      (item) => ({
        food_name: item.food_name,
        confidence: item.confidence,
        estimated_portion_g:
          item.estimated_portion_g,
        nutrition_source: item.nutrition_source,

        ...scoreSingleFood(item),
      })
    );

    return {
      impact: null,

      status: "multiple_foods" as const,

      interpretation: null,

      foodScores,

      explanation:
        "Multiple foods were identified. Each food has been assessed separately where sufficient nutritional information is available. Select the foods actually consumed before calculating a combined meal score.",
    };
  }

  // -------------------------------------------------------
  // Single-food support
  // -------------------------------------------------------

  const item: FoodVisionItem =
    food.foods?.[0] ?? {
      food_name: food.food_name,
      confidence: food.confidence,

      quantity: null,

      estimated_portion_g:
        food.estimated_portion_g,

      preparation: null,

      kcal: food.kcal,

      carbohydrates_g: null,

      total_sugar_g:
        food.total_sugar_g,

      added_sugar_g:
        food.added_sugar_g,

      fiber_g: food.fiber_g,

      sat_fat_g: food.sat_fat_g,

      protein_g: food.protein_g,

      alcohol_g: food.alcohol_g,

      nova_group: food.nova_group,

      is_liquid: food.is_liquid,

      nutrition_source:
        food.nutrition_source ?? "unknown",

      assumptions: food.assumptions,
    };

  return scoreSingleFood(item);
}