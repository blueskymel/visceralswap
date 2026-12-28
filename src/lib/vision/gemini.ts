export interface FoodVisionExtraction {
  food_name: string;
  confidence: "low" | "medium" | "high";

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
}

const PROMPT = `
You are a food recognition assistant.

Analyze the supplied food photograph.

Return JSON with exactly these fields:

{
  "food_name": "string",
  "confidence": "low | medium | high",
  "estimated_portion_g": null,
  "kcal": null,
  "total_sugar_g": null,
  "added_sugar_g": null,
  "fiber_g": null,
  "sat_fat_g": null,
  "protein_g": null,
  "alcohol_g": null,
  "nova_group": null,
  "is_liquid": false,
  "assumptions": []
}

Rules:
- Identify visible food items.
- All nutritional quantities refer to the estimated pictured portion.
- Never invent precise nutritional values.
- Use null when information cannot be reasonably estimated.
- Total sugar and added sugar are different.
- Do not assume all sugar is added sugar.
- Do not assume missing values are zero.
- NOVA classification must be null when processing is unclear.
- Include relevant uncertainty in assumptions.
- Do not provide medical diagnoses.
- Return JSON only.
`;

function nullableNumber(value: unknown): number | null {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < 0
  ) {
    return null;
  }

  return value;
}

function parseExtraction(value: unknown): FoodVisionExtraction {
  if (!value || typeof value !== "object") {
    throw new Error("Invalid AI response");
  }

  const v = value as Record<string, unknown>;

  if (
    typeof v.food_name !== "string" ||
    !v.food_name.trim()
  ) {
    throw new Error("Missing food name");
  }

  const nova =
    v.nova_group === 1 ||
    v.nova_group === 2 ||
    v.nova_group === 3 ||
    v.nova_group === 4
      ? v.nova_group
      : null;

  return {
    food_name: v.food_name.trim().slice(0, 200),

    confidence:
      v.confidence === "high" ||
      v.confidence === "medium"
        ? v.confidence
        : "low",

    estimated_portion_g:
      nullableNumber(v.estimated_portion_g),

    kcal: nullableNumber(v.kcal),
    total_sugar_g: nullableNumber(v.total_sugar_g),
    added_sugar_g: nullableNumber(v.added_sugar_g),
    fiber_g: nullableNumber(v.fiber_g),
    sat_fat_g: nullableNumber(v.sat_fat_g),
    protein_g: nullableNumber(v.protein_g),
    alcohol_g: nullableNumber(v.alcohol_g),

    nova_group: nova,

    is_liquid: v.is_liquid === true,

    assumptions: Array.isArray(v.assumptions)
      ? v.assumptions
          .filter(
            (x): x is string =>
              typeof x === "string"
          )
          .slice(0, 10)
      : [],
  };
}

export async function extractFoodWithGemini(
  bytes: Uint8Array,
  mimeType: string
): Promise<FoodVisionExtraction> {
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    throw new Error("GEMINI_API_KEY not configured");
  }

  const model =
    process.env.GEMINI_VISION_MODEL ??
    "gemini-2.5-flash";

  const base64 = Buffer.from(bytes).toString("base64");

  const controller = new AbortController();

  const timeout = setTimeout(
    () => controller.abort(),
    25000
  );

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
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
                { text: PROMPT },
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
      }
    );

    if (!response.ok) {
      throw new Error(
        `Gemini request failed: HTTP ${response.status}`
      );
    }

    const result = await response.json();

    const text =
      result.candidates?.[0]?.content?.parts
        ?.map((p: { text?: string }) => p.text ?? "")
        .join("") ?? "";

    if (!text) {
      throw new Error("Gemini returned no food analysis");
    }

    return parseExtraction(JSON.parse(text));
  } finally {
    clearTimeout(timeout);
  }
}