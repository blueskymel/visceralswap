export type VisceralTier = "low" | "moderate" | "high" | "severe";

export type VisceralFlag =
  | "liquid_fructose"
  | "high_added_sugar"
  | "alcohol_lock"
  | "ultra_processed_nova4"
  | "refined_carb_no_fiber"
  | "energy_dense"
  | "deep_fried"
  | "fiber_buffer_credit"
  | "protein_satiety_credit"
  | "zero_cal_beverage";

export interface VisceralScoringInput {
  kcal: number;
  added_sugar_g: number;
  fiber_g: number;
  sat_fat_g: number;
  protein_g: number;
  alcohol_g: number;
  nova_group: 1 | 2 | 3 | 4;
  is_liquid: boolean;
  is_fried?: boolean;
  /** When known, lets the refined-carb check skip protein/fat dishes. */
  carbohydrates_g?: number;
}

export type ScoreDriverFactor =
  | "baseline"
  | "alcohol"
  | "added_sugar"
  | "processing"
  | "saturated_fat"
  | "refined_carbs"
  | "energy"
  | "fried"
  | "fiber"
  | "protein"
  | "zero_cal_cap";

/** Points a factor added to (positive) or removed from (negative) the score. */
export interface ScoreDriver {
  factor: ScoreDriverFactor;
  label: string;
  points: number;
}

export interface VisceralScoreResult {
  score: number; // 0..100
  tier: VisceralTier;
  flags: VisceralFlag[];
  scoring_version: number;
  drivers: ScoreDriver[];
}

export type WaistRiskCategory =
  | "underweight_or_low"
  | "healthy"
  | "increased_risk"
  | "high_risk";

export interface WaistToHeightResult {
  ratio: number;
  targetMaxWaistCm: number;
  category: WaistRiskCategory;
}