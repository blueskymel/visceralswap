
import { createHash } from "node:crypto";

// ---------------------------------------------------------
// Food vision extraction types
// ---------------------------------------------------------

export type FoodConfidence = "low" | "medium" | "high";

export type NutritionSource =
  | "estimated"
  | "label"
  | "verified"
  | "unknown";

export interface HealthierSwap {
  name: string;
  reason: string;
}

export interface FoodVisionItem {
  food_name: string;
  confidence: FoodConfidence;
  quantity: number | null;
  estimated_portion_g: number | null;
  preparation: string | null;
  kcal: number | null;
  carbohydrates_g: number | null;
  total_sugar_g: number | null;
  added_sugar_g: number | null;
  fiber_g: number | null;
  sat_fat_g: number | null;
  protein_g: number | null;
  alcohol_g: number | null;
  nova_group: 1 | 2 | 3 | 4 | null;
  is_liquid: boolean;
  nutrition_source: NutritionSource;
  assumptions: string[];
  healthier_swaps?: HealthierSwap[];
}

export interface FoodVisionExtraction {
  food_name: string;
  confidence: FoodConfidence;
  estimated_portion_g: number | null;
  kcal: number | null;
  total_sugar_g: number | null;
  added_sugar_g: number | null;
  fiber_g: number | null;
  sat_fat_g: number | null;
  protein_g: number | null;
  alcohol_g: number | null;
  nova_group: 1 | 2 | 3 | 4 | null;
  is_liquid: boolean;
  assumptions: string[];
  foods?: FoodVisionItem[];
  multiple_foods_detected?: boolean;
  nutrition_source?: NutritionSource;
}

// ---------------------------------------------------------
// Versioned vision cache metadata
// ---------------------------------------------------------

export const VISION_SCHEMA_VERSION = 2;

export function getVisionModelId(): string {
  return (
    process.env.GEMINI_VISION_MODEL ||
    "gemini-3.5-flash-lite"
  )
    .trim()
    .replace(/^models\//, "");
}

/**
 * The prompt hash changes when either the prompt or model changes.
 * This prevents cache entries from being reused across materially
 * different extraction configurations.
 */
export function getVisionCacheMetadata() {
  const modelId = getVisionModelId();

  const promptHash = createHash("sha256")
    .update(PROMPT)
    .update("\0")
    .update(modelId)
    .digest("hex")
    .slice(0, 16);

  return {
    schemaVersion: VISION_SCHEMA_VERSION,
    promptHash,
    modelId,
  };
}

// ---------------------------------------------------------
// Food recognition prompt
// ---------------------------------------------------------

const PROMPT = `
You are a careful food recognition and nutritional
estimation assistant for VisceralSwap, an app that helps
people reduce visceral (belly) fat through better food
choices.

Analyse the supplied photograph. It may show a meal,
a drink, a snack, a packaged product, or a nutrition
information panel.

Your task is to identify distinct foods and give your
BEST ESTIMATE of their nutritional composition. Users
rely on an estimate even when the photo is imperfect,
so always estimate rather than leaving values empty.

Return JSON with exactly this structure:

{
  "foods": [
    {
      "food_name": "string",
      "confidence": "low",
      "quantity": null,
      "estimated_portion_g": null,
      "preparation": null,
      "kcal": null,
      "carbohydrates_g": null,
      "total_sugar_g": null,
      "added_sugar_g": null,
      "fiber_g": null,
      "sat_fat_g": null,
      "protein_g": null,
      "alcohol_g": null,
      "nova_group": null,
      "is_liquid": false,
      "nutrition_source": "estimated",
      "assumptions": [],
      "healthier_swaps": [
        { "name": "string", "reason": "string" }
      ]
    }
  ],
  "multiple_foods_detected": false,
  "assumptions": []
}

FOOD IDENTIFICATION RULES:

1. Identify each distinct food, drink or prepared dish.

2. Keep ingredients belonging to one prepared dish
   together unless they are clearly separate servings.

3. For packaged products, use the brand and product
   name visible on the packaging as food_name.

4. If the photo is unclear, give your most likely
   identification and set confidence to "low".

5. Set preparation to the cooking method when it can
   be seen or reasonably inferred, for example
   "deep-fried", "pan-fried", "grilled", "baked",
   "steamed" or "raw".

PORTION ESTIMATION:

6. Estimate the portion weight (or volume in ml for
   drinks, treating 1 ml as 1 g) using plates,
   cutlery, hands, cans and packaging as references.

7. If the portion cannot be judged, assume one
   typical serving and say so in assumptions.

NUTRITION ESTIMATION:

8. Estimate nutritional values for the pictured
   portion (not per 100 g).

9. If a nutrition information panel is visible, read
   the values from it, scale them to the pictured
   portion, and set nutrition_source to "label".

10. Otherwise use typical food-composition values for
   the identified food and portion and set
   nutrition_source to "estimated".

11. Provide a numeric best estimate for every
    nutrient. Use null only when the food itself
    cannot be identified at all.

12. Total sugar and added sugar are different.
    Natural sugars in whole fruit, vegetables and
    plain milk are not added sugar. Sugar in soft
    drinks, sweets, sauces, desserts and sweetened
    products is added sugar. Sugar in fruit juice,
    honey and syrups also counts as added sugar.

13. alcohol_g is 0 for non-alcoholic foods.

14. Always estimate nova_group (1 unprocessed,
    2 culinary ingredient, 3 processed,
    4 ultra-processed). Classify the food as eaten:
    a home-style dish cooked from fresh meat, fish,
    eggs, vegetables, rice or legumes is 1, even when
    cooked with oil, salt, spices or a simple sauce.
    Use 3 for foods like cheese, cured meat, canned
    fish or simple bread, and 4 only for industrial
    products such as soft drinks, packaged snacks,
    nuggets, sausages, instant noodles or fast food.
    If unsure between two groups, choose the lower.

15. Record important uncertainty in assumptions,
    briefly (max 3 per food).

HEALTHIER SWAPS:

16. For every food with notable added sugar, alcohol,
    saturated fat, refined starch or ultra-processing,
    suggest up to 2 specific, realistic healthier
    swaps that would lower visceral fat impact, with a
    one-sentence reason each. Prefer swaps that keep
    a similar taste, texture or occasion.

17. Use an empty healthier_swaps array for foods that
    are already a healthy choice.

SAFETY:

18. Do not provide medical diagnoses.

19. Do not calculate a visceral impact score.

20. Return valid JSON only, without Markdown.
`;

// ---------------------------------------------------------
// Validation helpers
// ---------------------------------------------------------

function nullableNumber(
  value: unknown
): number | null {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < 0
  ) {
    return null;
  }

  return value;
}

function nullableString(
  value: unknown
): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();

  return trimmed
    ? trimmed.slice(0, 200)
    : null;
}

function parseConfidence(
  value: unknown
): FoodConfidence {
  if (
    value === "high" ||
    value === "medium"
  ) {
    return value;
  }

  return "low";
}

function parseNutritionSource(
  value: unknown
): NutritionSource {
  if (
    value === "estimated" ||
    value === "label" ||
    value === "unknown"
  ) {
    return value;
  }

  return "unknown";
}

function parseNova(
  value: unknown
): 1 | 2 | 3 | 4 | null {
  if (
    value === 1 ||
    value === 2 ||
    value === 3 ||
    value === 4
  ) {
    return value;
  }

  return null;
}

function parseAssumptions(
  value: unknown
): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .filter(
      (item): item is string =>
        typeof item === "string"
    )
    .map((item) => item.trim().slice(0, 500))
    .filter(Boolean)
    .slice(0, 10);
}

function parseSwaps(value: unknown): HealthierSwap[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((item) => {
      if (!item || typeof item !== "object") return null;
      const swap = item as Record<string, unknown>;
      const name = nullableString(swap.name);
      if (!name) return null;
      return {
        name: name.slice(0, 120),
        reason: nullableString(swap.reason) ?? "",
      };
    })
    .filter((swap): swap is HealthierSwap => swap !== null)
    .slice(0, 3);
}

// ---------------------------------------------------------
// Parse individual food
// ---------------------------------------------------------

function parseFoodItem(
  value: unknown
): FoodVisionItem {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value)
  ) {
    throw new Error("Invalid food item");
  }

  const v = value as Record<string, unknown>;

  const foodName = nullableString(v.food_name);

  if (!foodName) {
    throw new Error("Missing food name");
  }

  return {
    food_name: foodName,
    confidence: parseConfidence(v.confidence),
    quantity: nullableNumber(v.quantity),
    estimated_portion_g:
      nullableNumber(v.estimated_portion_g),
    preparation: nullableString(v.preparation),
    kcal: nullableNumber(v.kcal),
    carbohydrates_g:
      nullableNumber(v.carbohydrates_g),
    total_sugar_g:
      nullableNumber(v.total_sugar_g),
    added_sugar_g:
      nullableNumber(v.added_sugar_g),
    fiber_g: nullableNumber(v.fiber_g),
    sat_fat_g: nullableNumber(v.sat_fat_g),
    protein_g: nullableNumber(v.protein_g),
    alcohol_g: nullableNumber(v.alcohol_g),
    nova_group: parseNova(v.nova_group),
    is_liquid: v.is_liquid === true,
    nutrition_source:
      parseNutritionSource(v.nutrition_source),
    assumptions: parseAssumptions(v.assumptions),
    healthier_swaps: parseSwaps(v.healthier_swaps),
  };
}

// ---------------------------------------------------------
// Aggregate helpers
// ---------------------------------------------------------

function sumKnownValues(
  values: Array<number | null>
): number | null {
  if (values.some((value) => value === null)) {
    return null;
  }

  return values.reduce<number>(
    (sum, value) => sum + (value ?? 0),
    0
  );
}

function aggregateConfidence(
  foods: FoodVisionItem[]
): FoodConfidence {
  if (foods.some((food) => food.confidence === "low")) {
    return "low";
  }

  if (
    foods.some(
      (food) => food.confidence === "medium"
    )
  ) {
    return "medium";
  }

  return "high";
}

// ---------------------------------------------------------
// Parse complete extraction
// ---------------------------------------------------------

function parseExtraction(
  value: unknown
): FoodVisionExtraction {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value)
  ) {
    throw new Error("Invalid AI response");
  }

  const v = value as Record<string, unknown>;

  if (!Array.isArray(v.foods)) {
    throw new Error(
      "Gemini response missing foods array"
    );
  }

  const foods = v.foods
    .slice(0, 20)
    .map(parseFoodItem);

  if (foods.length === 0) {
    throw new Error(
      "Gemini did not identify any food"
    );
  }

  const multipleFoods = foods.length > 1;
  const assumptions = parseAssumptions(v.assumptions);

  return {
    food_name:
      foods.length === 1
        ? foods[0].food_name
        : foods
            .map((food) => food.food_name)
            .join(", ")
            .slice(0, 200),

    confidence: aggregateConfidence(foods),

    estimated_portion_g: sumKnownValues(
      foods.map(
        (food) => food.estimated_portion_g
      )
    ),

    kcal: sumKnownValues(
      foods.map((food) => food.kcal)
    ),

    total_sugar_g: sumKnownValues(
      foods.map((food) => food.total_sugar_g)
    ),

    added_sugar_g: sumKnownValues(
      foods.map((food) => food.added_sugar_g)
    ),

    fiber_g: sumKnownValues(
      foods.map((food) => food.fiber_g)
    ),

    sat_fat_g: sumKnownValues(
      foods.map((food) => food.sat_fat_g)
    ),

    protein_g: sumKnownValues(
      foods.map((food) => food.protein_g)
    ),

    alcohol_g: sumKnownValues(
      foods.map((food) => food.alcohol_g)
    ),

    nova_group:
      foods.length === 1
        ? foods[0].nova_group
        : null,

    is_liquid:
      foods.every((food) => food.is_liquid),

    assumptions: [
      ...assumptions,
      ...(multipleFoods
        ? [
            "Multiple foods were detected. Confirm which items were consumed before calculating a combined meal score.",
          ]
        : []),
    ].slice(0, 10),

    foods,
    multiple_foods_detected: multipleFoods,

    nutrition_source: foods.some(
      (food) => food.nutrition_source === "label"
    )
      ? "label"
      : foods.every(
            (food) => food.nutrition_source === "unknown"
          )
        ? "unknown"
        : "estimated",
  };
}

// ---------------------------------------------------------
// Gemini API response types
// ---------------------------------------------------------

interface GeminiApiError {
  error?: {
    code?: number;
    message?: string;
    status?: string;
  };
}

interface GeminiResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
      }>;
    };
  }>;
}

// ---------------------------------------------------------
// Gemini food extraction
// ---------------------------------------------------------

export async function extractFoodWithGemini(
  bytes: Uint8Array,
  mimeType: string
): Promise<FoodVisionExtraction> {
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    throw new Error(
      "GEMINI_API_KEY not configured"
    );
  }

  const model = getVisionModelId();

  if (!model) {
    throw new Error(
      "GEMINI_VISION_MODEL is empty"
    );
  }

  const endpoint =
    "https://generativelanguage.googleapis.com/v1beta/models/" +
    `${encodeURIComponent(model)}:generateContent`;

  const base64 = Buffer.from(bytes).toString("base64");

  console.log(
    "[GEMINI] Request configuration",
    {
      model,
      mimeType,
      imageBytes: bytes.length,
    }
  );

  const controller = new AbortController();

  const timeout = setTimeout(
    () => controller.abort(),
    25000
  );

  try {
    const response = await fetch(endpoint, {
      method: "POST",

      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },

      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [
              {
                text: PROMPT,
              },
              {
                inlineData: {
                  mimeType,
                  data: base64,
                },
              },
            ],
          },
        ],

        generationConfig: {
          temperature: 0,
          responseMimeType: "application/json",
        },
      }),

      signal: controller.signal,
    });

    // -----------------------------------------------------
    // Handle API errors
    // -----------------------------------------------------

    if (!response.ok) {
      const errorText = await response.text();

      let errorMessage =
        "Unknown Gemini API error";

      let errorStatus = "UNKNOWN";
      let errorCode: number | undefined;

      try {
        const parsed = JSON.parse(
          errorText
        ) as GeminiApiError;

        errorMessage =
          parsed.error?.message ??
          errorMessage;

        errorStatus =
          parsed.error?.status ??
          errorStatus;

        errorCode =
          parsed.error?.code;
      } catch {
        errorMessage =
          "Gemini returned a non-JSON error response";
      }

      console.error(
        "[GEMINI] API request failed",
        {
          model,
          httpStatus: response.status,
          errorCode,
          errorStatus,
          errorMessage,
        }
      );

      throw new Error(
        `Gemini request failed: HTTP ${response.status}` +
          ` (${errorStatus})`
      );
    }

    // -----------------------------------------------------
    // Parse response
    // -----------------------------------------------------

    const result =
      (await response.json()) as GeminiResponse;

    const text =
      result.candidates?.[0]?.content?.parts
        ?.map((part) => part.text ?? "")
        .join("") ?? "";

    if (!text) {
      throw new Error(
        "Gemini returned no food analysis"
      );
    }

    let parsedJson: unknown;

    try {
      parsedJson = JSON.parse(text);
    } catch {
      console.error(
        "[GEMINI] Invalid JSON response",
        {
          model,
          responseLength: text.length,
        }
      );

      throw new Error(
        "Gemini returned invalid JSON"
      );
    }

    const extraction =
      parseExtraction(parsedJson);

    console.log(
      "[GEMINI] Food extraction successful",
      {
        model,
        foodCount:
          extraction.foods?.length ?? 1,
        confidence: extraction.confidence,
      }
    );

    return extraction;

  } catch (error) {
    if (
      error instanceof Error &&
      error.name === "AbortError"
    ) {
      console.error(
        "[GEMINI] Request timed out",
        {
          model,
          timeoutMs: 25000,
        }
      );

      throw new Error(
        "Gemini request timed out"
      );
    }

    throw error;

  } finally {
    clearTimeout(timeout);
  }
}
