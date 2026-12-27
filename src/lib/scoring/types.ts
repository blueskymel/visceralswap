export type VisceralTier = "low" | "moderate" | "high" | "severe";

export type VisceralFlag =
  | "liquid_fructose"
  | "high_added_sugar"
  | "alcohol_lock"
  | "ultra_processed_nova4"
  | "refined_carb_no_fiber"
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
}

export interface VisceralScoreResult {
  score: number; // 0..100
  tier: VisceralTier;
  flags: VisceralFlag[];
  scoring_version: number;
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