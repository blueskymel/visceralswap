import assert from "node:assert/strict";
import test from "node:test";

import { asHomeCooked, mealSwaps, scoreFood, scoreMeal } from "./assessment.ts";
import { combineMacros, fillMissingNutrition } from "./estimate.ts";
import { suggestSwaps } from "./swaps.ts";
import { computeVisceralScore } from "./visceral.ts";

const unknownNutrients = {
  kcal: null,
  added_sugar_g: null,
  fiber_g: null,
  sat_fat_g: null,
  protein_g: null,
  alcohol_g: null,
  nova_group: null,
  is_liquid: false,
};

test("drivers add up to the score", () => {
  const res = computeVisceralScore({
    kcal: 450,
    added_sugar_g: 42,
    fiber_g: 4,
    sat_fat_g: 6,
    protein_g: 20,
    alcohol_g: 0,
    nova_group: 4,
    is_liquid: false,
  });
  const total = res.drivers.reduce((sum, driver) => sum + driver.points, 0);
  assert.ok(Math.abs(total - res.score) <= 1, `${total} vs ${res.score}`);
});

test("a food with missing nutrients still gets a low-confidence score", () => {
  const food = scoreFood({
    ...unknownNutrients,
    food_name: "Mystery casserole",
    total_sugar_g: 10,
    confidence: "medium",
    estimated_portion_g: null,
    nutrition_source: "estimated",
  });

  assert.equal(typeof food.impact.score, "number");
  assert.equal(food.score_confidence, "low");
  assert.equal(food.macros.added_sugar_g, 5, "half of total sugar for NOVA 3");
  assert.ok(food.estimated_fields.includes("nova_group"));
});

test("alcoholic drinks are not assumed alcohol-free", () => {
  const beer = fillMissingNutrition({ ...unknownNutrients, food_name: "Pint of lager" });
  const zero = fillMissingNutrition({ ...unknownNutrients, food_name: "Alcohol-free lager" });
  assert.ok(beer.macros.alcohol_g > 0);
  assert.equal(zero.macros.alcohol_g, 0);
});

test("deep-fried foods are detected from name or preparation, stir-fries are not", () => {
  const fried = (food_name: string, preparation: string | null = null) =>
    fillMissingNutrition({ ...unknownNutrients, food_name, preparation }).macros.is_fried;

  assert.equal(fried("French fries"), true);
  assert.equal(fried("Chicken", "deep-fried"), true);
  assert.equal(fried("Chicken stir-fry"), false);
  assert.equal(fried("Air-fried chips"), false);
  assert.equal(fried("Grilled salmon"), false);
});

test("a condiment does not make a whole meal ultra-processed", () => {
  const meal = combineMacros([
    { kcal: 500, added_sugar_g: 0, fiber_g: 6, sat_fat_g: 3, protein_g: 35, alcohol_g: 0, nova_group: 1, is_liquid: false },
    { kcal: 20, added_sugar_g: 4, fiber_g: 0, sat_fat_g: 0, protein_g: 0, alcohol_g: 0, nova_group: 4, is_liquid: false },
  ]);
  assert.equal(meal?.nova_group, 1);
  assert.equal(meal?.added_sugar_g, 4);
});

test("meal score reflects only the foods that were eaten", () => {
  const base = { confidence: "high" as const, estimated_portion_g: 300, nutrition_source: "estimated" };
  const salad = scoreFood({ ...base, food_name: "Chicken salad", kcal: 350, added_sugar_g: 0, fiber_g: 8, sat_fat_g: 2, protein_g: 30, alcohol_g: 0, nova_group: 1, is_liquid: false });
  const soda = scoreFood({ ...base, food_name: "Cola", kcal: 140, added_sugar_g: 35, fiber_g: 0, sat_fat_g: 0, protein_g: 0, alcohol_g: 0, nova_group: 4, is_liquid: true });

  assert.ok(scoreMeal([salad, soda])!.score > scoreMeal([salad])!.score);
  assert.ok(scoreMeal([salad, soda])!.score >= soda.impact.score, "a side dish can't cancel out the soda");
  assert.equal(mealSwaps([salad]).length, 0);
  assert.ok(mealSwaps([salad, soda])[0].reason.startsWith("Instead of Cola"));
});

test("marking a dish home-cooked scores it as unprocessed", () => {
  const dish = scoreFood({
    food_name: "Pan-fried beef and chicken in sauce",
    confidence: "medium",
    estimated_portion_g: 400,
    nutrition_source: "estimated",
    kcal: 650, added_sugar_g: 1, fiber_g: 0.5, sat_fat_g: 8, protein_g: 70,
    alcohol_g: 0, nova_group: 3, is_liquid: false,
  });
  const home = asHomeCooked(dish);

  assert.equal(home.macros.nova_group, 1);
  assert.ok(home.impact.score < dish.impact.score);
  assert.ok(!home.impact.drivers.some((driver) => driver.factor === "processing"));
});

test("swaps appear only for worse scores, AI suggestions first", () => {
  const good = computeVisceralScore({ kcal: 100, added_sugar_g: 0, fiber_g: 5, sat_fat_g: 0, protein_g: 5, alcohol_g: 0, nova_group: 1, is_liquid: false });
  assert.deepEqual(suggestSwaps({ name: "Apple", impact: good, isLiquid: false }), []);

  const bad = computeVisceralScore({ kcal: 140, added_sugar_g: 35, fiber_g: 0, sat_fat_g: 0, protein_g: 0, alcohol_g: 0, nova_group: 4, is_liquid: true });
  const swaps = suggestSwaps({
    name: "Coca-Cola",
    impact: bad,
    isLiquid: true,
    aiSwaps: [{ name: "Coke Zero", reason: "No sugar." }],
  });

  assert.equal(swaps[0].source, "ai");
  assert.ok(swaps.some((swap) => /sparkling water/i.test(swap.title)));
  assert.ok(swaps.length <= 4);
});
