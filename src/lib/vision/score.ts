import { computeVisceralScore } from "@/lib/scoring/visceral";

import type {
  FoodVisionExtraction,
} from "./gemini";

export function scoreExtractedFood(
  food: FoodVisionExtraction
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

  if (required.some((x) => x === null)) {
    return {
      impact: null,
      status: "insufficient_data" as const,
      explanation:
        "The photograph does not provide enough reliable nutritional information for a numerical score.",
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

  return {
    impact: computeVisceralScore(macros),
    status: "estimated" as const,
    explanation:
      "Estimated from a photograph using deterministic scoring. Not a clinical risk assessment.",
  };
}