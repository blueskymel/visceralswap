import type {
  ScoreDriver,
  ScoreDriverFactor,
  VisceralFlag,
  VisceralScoreResult,
  VisceralScoringInput,
  VisceralTier,
  WaistRiskCategory,
  WaistToHeightResult,
} from "./types";

export const SCORING_VERSION = 2;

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
  const drivers: ScoreDriver[] = [];
  let raw = 8; // baseline metabolic floor

  const addDriver = (
    factor: ScoreDriverFactor,
    label: string,
    points: number
  ) => {
    raw += points;
    drivers.push({ factor, label, points });
  };

  drivers.push({ factor: "baseline", label: "Baseline", points: raw });

  // 1. Alcohol ("fat-storage lock" in liver): one drink scores high, two severe
  if (alcohol > 0) {
    flags.add("alcohol_lock");
    addDriver("alcohol", "Alcohol", Math.min(70, alcohol * 3 + 20));
  }

  // 2. Added sugar & liquid fructose penalty: a can of soft drink scores high
  if (sugar > 0) {
    const sugarPoints = isLiquid ? sugar * 2.4 : sugar * 1.35;
    addDriver(
      "added_sugar",
      isLiquid ? "Liquid sugar" : "Added sugar",
      Math.min(isLiquid ? 60 : 45, sugarPoints)
    );
    if (isLiquid && sugar >= 8) {
      flags.add("liquid_fructose");
    } else if (sugar >= 12) {
      flags.add("high_added_sugar");
    }
  }

  // 3. NOVA ultra-processed signal
  if (nova === 4) {
    flags.add("ultra_processed_nova4");
    addDriver("processing", "Ultra-processed", isLiquid ? 10 : 14);
  } else if (nova === 3) {
    addDriver("processing", "Processed", 5);
  }

  // 4. Saturated fat (moderate weight; less dominant than alcohol/fructose)
  if (satFat > 0) {
    addDriver("saturated_fat", "Saturated fat", Math.min(18, satFat * 1.1));
  }

  // Fibre per 100 kcal separates whole-plant foods from energy-dense foods
  // that happen to contain some fibre (e.g. fries).
  const fiberDensity = kcal > 0 ? (fiber / kcal) * 100 : Infinity;

  // 5. Fiber buffer credit (whole-plant foods)
  if (fiber >= 3 && !isLiquid) {
    flags.add("fiber_buffer_credit");
    const densityFactor = Math.min(1, fiberDensity / 1.5);
    addDriver("fiber", "Fibre", -Math.min(18, fiber * 2.2) * densityFactor);
  }

  // 6. Protein satiety credit (solid meals)
  if (protein >= 12 && !isLiquid) {
    flags.add("protein_satiety_credit");
    addDriver("protein", "Protein", -Math.min(14, (protein - 10) * 0.45));
  }

  // 7. Refined carbs: energy-dense, carb-based food with little fibre
  // (when sugar wasn't explicitly high). Meat and other protein/fat dishes
  // naturally have no fibre and are not refined carbs.
  // Without a carb value, estimate carbs as the energy left after protein
  // and fat (total fat is roughly 2.5x saturated fat).
  const carbs =
    typeof input.carbohydrates_g === "number" && Number.isFinite(input.carbohydrates_g)
      ? input.carbohydrates_g
      : Math.max(0, kcal - protein * 4 - satFat * 2.5 * 9 - alcohol * 7) / 4;
  const carbBased = kcal > 0 && (carbs * 4) / kcal >= 0.4;

  if (!isLiquid && kcal >= 250 && fiberDensity < 1 && sugar < 6 && carbBased) {
    flags.add("refined_carb_no_fiber");
    addDriver("refined_carbs", "Refined, low fibre", 8);
  }

  // 8. Energy load: a large energy surplus is the main route to fat gain.
  // Protein energy is excluded: it is satiating and not linked to visceral fat gain.
  const nonProteinKcal = Math.max(0, kcal - protein * 4);
  if (nonProteinKcal > 250) {
    flags.add("energy_dense");
    addDriver("energy", "High energy", Math.min(20, (nonProteinKcal - 250) / 15));
  }

  // 9. Deep-fried foods
  if (input.is_fried) {
    flags.add("deep_fried");
    addDriver("fried", "Deep-fried", 10);
  }

  // 10. Zero-calorie beverage edge case
  if (isLiquid && kcal <= 5 && sugar === 0 && alcohol === 0) {
    flags.add("zero_cal_beverage");
    if (raw > 16) {
      addDriver("zero_cal_cap", "Zero-calorie drink", 16 - raw);
    }
  }

  const score = Math.round(clamp(raw, 0, 100));
  return {
    score,
    tier: tierFromScore(score),
    flags: Array.from(flags),
    scoring_version: SCORING_VERSION,
    drivers: drivers.map((driver) => ({
      ...driver,
      points: Math.round(driver.points * 10) / 10,
    })),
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