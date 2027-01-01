import {
  interpretImpactScore,
  lowestConfidence,
  mealSwaps,
  scoreFood,
  scoreMeal,
} from "@/lib/scoring/assessment";
import type { ScanAssessment } from "@/lib/scoring/assessment";

import type {
  FoodVisionExtraction,
  FoodVisionItem,
} from "./gemini";

function itemsFromExtraction(
  food: FoodVisionExtraction
): FoodVisionItem[] {
  if (Array.isArray(food.foods) && food.foods.length > 0) {
    return food.foods;
  }

  // Legacy single-food payloads.
  return [
    {
      food_name: food.food_name,
      confidence: food.confidence,
      quantity: null,
      estimated_portion_g: food.estimated_portion_g,
      preparation: null,
      kcal: food.kcal,
      carbohydrates_g: null,
      total_sugar_g: food.total_sugar_g,
      added_sugar_g: food.added_sugar_g,
      fiber_g: food.fiber_g,
      sat_fat_g: food.sat_fat_g,
      protein_g: food.protein_g,
      alcohol_g: food.alcohol_g,
      nova_group: food.nova_group,
      is_liquid: food.is_liquid,
      nutrition_source: food.nutrition_source ?? "unknown",
      assumptions: food.assumptions,
    },
  ];
}

/**
 * Build a best-effort assessment from an AI extraction. Missing nutrients
 * are estimated rather than blocking the score; the confidence level and
 * notes make the uncertainty visible to the user.
 */
export function scoreExtractedFood(
  food: FoodVisionExtraction,
  source: "gemini" | "cache"
): ScanAssessment {
  const items = itemsFromExtraction(food);
  const foods = items.map((item) => scoreFood(item));
  const multiple = foods.length > 1;

  const impact = scoreMeal(foods)!;

  const assumptions = [
    ...food.assumptions.filter(
      (note) => !note.startsWith("Multiple foods were detected")
    ),
    ...items.flatMap((item) =>
      item.assumptions.map((note) =>
        multiple ? `${item.food_name}: ${note}` : note
      )
    ),
  ];

  return {
    source,
    status: multiple ? "multiple_foods" : "estimated",
    name: foods.map((item) => item.food_name).join(" + "),
    impact,
    score_confidence: lowestConfidence(
      foods.map((item) => item.score_confidence)
    ),
    interpretation: interpretImpactScore(impact.score),
    foods,
    swaps: mealSwaps(foods),
    assumptions: Array.from(new Set(assumptions)).slice(0, 12),
    warnings: [],
    explanation:
      (multiple
        ? "Score for the whole plate, assuming everything pictured is eaten. Untick anything you didn't eat. "
        : "") +
      "Nutrition is estimated from the photo for the pictured portion. This is a dietary guide, not a medical assessment.",
  };
}
