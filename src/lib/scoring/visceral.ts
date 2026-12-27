import type {
  VisceralFlag,
  VisceralScoreResult,
  VisceralScoringInput,
  VisceralTier,
  WaistRiskCategory,
  WaistToHeightResult,
} from "./types";

export const SCORING_VERSION = 1;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function nonNeg(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 0;
}

export function tierFromScore(score: number): VisceralTier {
  if (score >= 85) return "severe";
  if (score >= 65) return "high";
  if (score >= 35) return "moderate";
  return "low";
}

/**
 * Deterministic 0-100 Visceral Impact Score.
 * Weights hepatic drivers (liquid fructose, alcohol lock, NOVA 4, added sugar)
 * while crediting fiber buffers and protein satiety.
 */
export function computeVisceralScore(
  input: VisceralScoringInput
): VisceralScoreResult {
  const kcal = nonNeg(input.kcal);
  const sugar = nonNeg(input.added_sugar_g);
  const fiber = nonNeg(input.fiber_g);
  const satFat = nonNeg(input.sat_fat_g);
  const protein = nonNeg(input.protein_g);
  const alcohol = nonNeg(input.alcohol_g);
  const isLiquid = Boolean(input.is_liquid);
  const nova = input.nova_group;

  const flags = new Set<VisceralFlag>();
  let raw = 8; // baseline metabolic floor

  // 1. Alcohol ("fat-storage lock" in liver)
  if (alcohol > 0) {
    flags.add("alcohol_lock");
    raw += Math.min(42, alcohol * 2.6 + 18);
  }

  // 2. Added sugar & liquid fructose penalty
  if (sugar > 0) {
    const sugarPoints = isLiquid ? sugar * 2.4 : sugar * 1.35;
    raw += Math.min(45, sugarPoints);
    if (isLiquid && sugar >= 8) {
      flags.add("liquid_fructose");
    } else if (sugar >= 12) {
      flags.add("high_added_sugar");
    }
  }

  // 3. NOVA ultra-processed signal
  if (nova === 4) {
    flags.add("ultra_processed_nova4");
    raw += isLiquid ? 10 : 14;
  } else if (nova === 3) {
    raw += 5;
  }

  // 4. Saturated fat (moderate weight; less dominant than alcohol/fructose)
  if (satFat > 0) {
    raw += Math.min(18, satFat * 1.1);
  }

  // 5. Fiber buffer credit (whole-plant foods)
  if (fiber >= 3 && !isLiquid) {
    flags.add("fiber_buffer_credit");
    raw -= Math.min(18, fiber * 2.2);
  }

  // 6. Protein satiety credit (solid meals)
  if (protein >= 12 && !isLiquid) {
    flags.add("protein_satiety_credit");
    raw -= Math.min(14, (protein - 10) * 0.45);
  }

  // 7. High-calorie low-fiber / refined-carb check (when sugar wasn't explicitly high)
  if (!isLiquid && kcal >= 250 && fiber < 2 && sugar < 6) {
    flags.add("refined_carb_no_fiber");
    raw += 8;
  }

  // 8. Zero-calorie beverage edge case
  if (isLiquid && kcal <= 5 && sugar === 0 && alcohol === 0) {
    flags.add("zero_cal_beverage");
    raw = Math.min(raw, 16);
  }

  const score = Math.round(clamp(raw, 0, 100));
  return {
    score,
    tier: tierFromScore(score),
    flags: Array.from(flags),
    scoring_version: SCORING_VERSION,
  };
}

export function computeWaistToHeightRatio(
  waistCm: number,
  heightCm: number
): WaistToHeightResult {
  if (!(waistCm > 0) || !(heightCm > 0)) {
    throw new Error("Waist and height must be positive numbers.");
  }

  const ratio = Number((waistCm / heightCm).toFixed(3));
  const targetMaxWaistCm = Number((heightCm * 0.5).toFixed(1));

  let category: WaistRiskCategory;
  if (ratio < 0.4) {
    category = "underweight_or_low";
  } else if (ratio < 0.5) {
    category = "healthy";
  } else if (ratio < 0.6) {
    category = "increased_risk";
  } else {
    category = "high_risk";
  }

  return { ratio, targetMaxWaistCm, category };
}