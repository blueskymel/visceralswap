import { mealImpactFromMacros } from "../scoring/assessment.ts";
import type {
  VisceralScoreResult,
  VisceralScoringInput,
} from "../scoring/types.ts";

export interface LoggedFood {
  food_name: string;
  portion_g: number | null;
  macros: VisceralScoringInput;
}

export interface FoodLogRequest {
  name: string;
  source: "photo" | "barcode";
  barcode: string | null;
  foods: LoggedFood[];
}

export interface ValidatedFoodLog extends FoodLogRequest {
  impact: VisceralScoreResult;
  kcal: number;
  portion_g: number | null;
}

const LIMITS: Record<string, number> = {
  kcal: 5000,
  added_sugar_g: 500,
  fiber_g: 200,
  sat_fat_g: 300,
  protein_g: 500,
  alcohol_g: 300,
};

function text(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function parseMacros(value: unknown): VisceralScoringInput | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  const macros: Record<string, number> = {};

  for (const [key, max] of Object.entries(LIMITS)) {
    const n = v[key];
    if (typeof n !== "number" || !Number.isFinite(n) || n < 0 || n > max) {
      return null;
    }
    macros[key] = n;
  }

  const nova = v.nova_group;
  if (nova !== 1 && nova !== 2 && nova !== 3 && nova !== 4) return null;

  const carbs = v.carbohydrates_g;
  const validCarbs =
    typeof carbs === "number" && Number.isFinite(carbs) && carbs >= 0 && carbs <= 1000;

  return {
    kcal: macros.kcal,
    added_sugar_g: macros.added_sugar_g,
    fiber_g: macros.fiber_g,
    sat_fat_g: macros.sat_fat_g,
    protein_g: macros.protein_g,
    alcohol_g: macros.alcohol_g,
    nova_group: nova,
    is_liquid: v.is_liquid === true,
    is_fried: v.is_fried === true,
    ...(validCarbs ? { carbohydrates_g: carbs } : {}),
  };
}

/**
 * Validate a log request and recompute its score on the server so stored
 * scores never depend on values calculated in the browser.
 */
export function validateFoodLog(
  body: unknown
): { ok: true; value: ValidatedFoodLog } | { ok: false; error: string } {
  if (!body || typeof body !== "object") {
    return { ok: false, error: "Invalid request" };
  }

  const b = body as Record<string, unknown>;
  const source = b.source === "barcode" ? "barcode" : "photo";
  const barcode = text(b.barcode, 14);

  if (!Array.isArray(b.foods) || b.foods.length === 0 || b.foods.length > 20) {
    return { ok: false, error: "Log between 1 and 20 foods" };
  }

  const foods: LoggedFood[] = [];

  for (const item of b.foods) {
    const f = (item ?? {}) as Record<string, unknown>;
    const foodName = text(f.food_name, 200);
    const macros = parseMacros(f.macros);
    const portion =
      typeof f.portion_g === "number" &&
      Number.isFinite(f.portion_g) &&
      f.portion_g > 0 &&
      f.portion_g <= 2000
        ? Math.round(f.portion_g * 10) / 10
        : null;

    if (!foodName || !macros) {
      return { ok: false, error: "Each food needs a name and valid nutrition values" };
    }

    foods.push({ food_name: foodName, portion_g: portion, macros });
  }

  const impact = mealImpactFromMacros(foods.map((food) => food.macros))!;
  const portions = foods.map((food) => food.portion_g);

  return {
    ok: true,
    value: {
      name:
        text(b.name, 200) ||
        foods.map((food) => food.food_name).join(" + ").slice(0, 200),
      source,
      barcode:
        source === "barcode" && /^\d{8,14}$/.test(barcode) ? barcode : null,
      foods,
      impact,
      kcal: Math.round(foods.reduce((sum, food) => sum + food.macros.kcal, 0)),
      portion_g: portions.every((portion) => portion !== null)
        ? portions.reduce<number>((sum, portion) => sum + portion!, 0)
        : null,
    },
  };
}
