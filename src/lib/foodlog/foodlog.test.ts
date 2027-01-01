import assert from "node:assert/strict";
import test from "node:test";

import { dailySummaries, frequentHighImpact } from "./summary.ts";
import type { FoodLogEntry } from "./summary.ts";
import { validateFoodLog } from "./validate.ts";

const soda = {
  kcal: 139, added_sugar_g: 35, fiber_g: 0, sat_fat_g: 0,
  protein_g: 0, alcohol_g: 0, nova_group: 4, is_liquid: true,
};

test("logged scores are recomputed on the server", () => {
  const result = validateFoodLog({
    source: "barcode",
    barcode: "5449000000996",
    foods: [{ food_name: "Cola", portion_g: 330, macros: soda, score: 1 }],
  });

  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.ok(result.value.impact.score >= 65);
  assert.equal(result.value.name, "Cola");
  assert.equal(result.value.portion_g, 330);
});

test("invalid nutrition values are rejected", () => {
  const bad = validateFoodLog({
    foods: [{ food_name: "Cola", macros: { ...soda, kcal: -5 } }],
  });
  const none = validateFoodLog({ foods: [] });

  assert.equal(bad.ok, false);
  assert.equal(none.ok, false);
});

function entry(date: Date, score: number, name = "Food"): FoodLogEntry {
  return {
    id: `${date.getTime()}-${score}`,
    logged_at: date.toISOString(),
    food_name: name,
    source: "photo",
    visceral_score: score,
    kcal: null,
  };
}

test("daily summaries average each local day and include empty days", () => {
  const now = new Date(2027, 0, 10, 20, 0);
  const days = dailySummaries(
    [
      entry(new Date(2027, 0, 10, 8, 0), 20),
      entry(new Date(2027, 0, 10, 12, 0), 60),
      entry(new Date(2027, 0, 8, 12, 0), 70),
    ],
    3,
    now
  );

  assert.deepEqual(
    days.map((day) => [day.date, day.average, day.count]),
    [
      ["2027-01-08", 70, 1],
      ["2027-01-09", null, 0],
      ["2027-01-10", 40, 2],
    ]
  );
});

test("frequent high-impact foods ignore low scores and group by name", () => {
  const at = new Date(2027, 0, 10);
  const top = frequentHighImpact([
    entry(at, 80, "Cola"),
    entry(at, 76, "cola"),
    entry(at, 90, "Beer"),
    entry(at, 10, "Salad"),
  ]);

  assert.deepEqual(top, [
    { name: "Cola", count: 2, score: 78 },
    { name: "Beer", count: 1, score: 90 },
  ]);
});
