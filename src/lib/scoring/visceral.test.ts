import assert from "node:assert/strict";
import test from "node:test";
import { computeVisceralScore, computeWaistToHeightRatio } from "./visceral.ts";

test("0-calorie diet soda stays low visceral risk", () => {
  const res = computeVisceralScore({
    kcal: 0,
    added_sugar_g: 0,
    fiber_g: 0,
    sat_fat_g: 0,
    protein_g: 0,
    alcohol_g: 0,
    nova_group: 4,
    is_liquid: true,
  });
  assert.equal(res.tier, "low");
  assert.ok(res.score <= 20, `expected <= 20, got ${res.score}`);
  assert.ok(res.flags.includes("zero_cal_beverage"));
});

test("high-fiber whole food gets buffer credits and low score", () => {
  const res = computeVisceralScore({
    kcal: 320,
    added_sugar_g: 0,
    fiber_g: 9,
    sat_fat_g: 2,
    protein_g: 28,
    alcohol_g: 0,
    nova_group: 1,
    is_liquid: false,
  });
  assert.equal(res.tier, "low");
  assert.ok(res.flags.includes("fiber_buffer_credit"));
  assert.ok(res.flags.includes("protein_satiety_credit"));
});

test("boba tea triggers liquid_fructose and high/severe score", () => {
  const res = computeVisceralScore({
    kcal: 450,
    added_sugar_g: 42,
    fiber_g: 0,
    sat_fat_g: 6,
    protein_g: 3,
    alcohol_g: 0,
    nova_group: 4,
    is_liquid: true,
  });
  assert.ok(res.flags.includes("liquid_fructose"));
  assert.ok(res.score >= 65, `expected >= 65, got ${res.score}`);
  assert.ok(res.tier === "high" || res.tier === "severe");
});

test("alcohol triggers alcohol_lock and severe tier", () => {
  const res = computeVisceralScore({
    kcal: 240,
    added_sugar_g: 4,
    fiber_g: 0,
    sat_fat_g: 0,
    protein_g: 0,
    alcohol_g: 20,
    nova_group: 2,
    is_liquid: true,
  });
  assert.ok(res.flags.includes("alcohol_lock"));
  assert.equal(res.tier, "severe");
});

test("a single beer scores high", () => {
  const res = computeVisceralScore({
    kcal: 140,
    added_sugar_g: 0,
    fiber_g: 0,
    sat_fat_g: 0,
    protein_g: 1,
    alcohol_g: 13,
    nova_group: 3,
    is_liquid: true,
  });
  assert.equal(res.tier, "high");
});

test("a can of soft drink scores high", () => {
  const res = computeVisceralScore({
    kcal: 139,
    added_sugar_g: 35,
    fiber_g: 0,
    sat_fat_g: 0,
    protein_g: 0,
    alcohol_g: 0,
    nova_group: 4,
    is_liquid: true,
  });
  assert.equal(res.tier, "high");
});

test("a serve of deep-fried chips is not rewarded for its fibre", () => {
  const res = computeVisceralScore({
    kcal: 470,
    added_sugar_g: 0,
    fiber_g: 4,
    sat_fat_g: 3,
    protein_g: 5,
    alcohol_g: 0,
    nova_group: 3,
    is_liquid: false,
    is_fried: true,
  });
  assert.ok(res.score >= 35, `expected at least moderate, got ${res.score}`);
  assert.ok(res.flags.includes("deep_fried"));
});

test("a home-cooked meat dish is not penalised as refined carbs or for protein energy", () => {
  const meat = {
    kcal: 650,
    added_sugar_g: 1,
    fiber_g: 0.5,
    sat_fat_g: 8,
    protein_g: 70,
    alcohol_g: 0,
    nova_group: 1 as const,
    is_liquid: false,
  };
  const res = computeVisceralScore(meat);

  assert.ok(!res.flags.includes("refined_carb_no_fiber"));
  assert.equal(res.tier, "low");
});

test("white rice is still treated as refined carbs", () => {
  const res = computeVisceralScore({
    kcal: 390,
    added_sugar_g: 0,
    fiber_g: 1,
    sat_fat_g: 0.2,
    protein_g: 8,
    alcohol_g: 0,
    nova_group: 1,
    is_liquid: false,
    carbohydrates_g: 86,
  });
  assert.ok(res.flags.includes("refined_carb_no_fiber"));
});

test("waist-to-height ratio threshold math", () => {
  const healthy = computeWaistToHeightRatio(84, 175);
  assert.equal(healthy.category, "healthy");
  assert.equal(healthy.targetMaxWaistCm, 87.5);

  const high = computeWaistToHeightRatio(108, 175);
  assert.equal(high.category, "high_risk");
});