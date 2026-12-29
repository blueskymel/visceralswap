// ---------------------------------------------------------
// Food vision extraction types
// ---------------------------------------------------------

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

// ---------------------------------------------------------
// Food recognition prompt
// ---------------------------------------------------------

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

// ---------------------------------------------------------
// Numeric validation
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

// ---------------------------------------------------------
// Parse and validate Gemini response
// ---------------------------------------------------------

function parseExtraction(
  value: unknown
): FoodVisionExtraction {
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

// ---------------------------------------------------------
// Gemini error response types
// ---------------------------------------------------------

interface GeminiApiError {
  error?: {
    code?: number;
    message?: string;
    status?: string;
  };
}

// ---------------------------------------------------------
// Gemini food extraction
// ---------------------------------------------------------

export async function extractFoodWithGemini(
  bytes: Uint8Array,
  mimeType: string
): Promise<FoodVisionExtraction> {
  // -------------------------------------------------------
  // 1. Validate API key
  // -------------------------------------------------------

  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    throw new Error(
      "GEMINI_API_KEY not configured"
    );
  }

  // -------------------------------------------------------
  // 2. Resolve Gemini model
  // -------------------------------------------------------

  const model = (
    process.env.GEMINI_VISION_MODEL ||
    "gemini-3.5-flash-lite"
  )
    .trim()
    .replace(/^models\//, "");

  if (!model) {
    throw new Error(
      "GEMINI_VISION_MODEL is empty"
    );
  }

  // -------------------------------------------------------
  // 3. Build Gemini endpoint
  // -------------------------------------------------------

  const endpoint =
    "https://generativelanguage.googleapis.com/v1beta/models/" +
    `${encodeURIComponent(model)}:generateContent`;

  // -------------------------------------------------------
  // 4. Encode image
  // -------------------------------------------------------

  const base64 = Buffer.from(bytes).toString(
    "base64"
  );

  // -------------------------------------------------------
  // 5. Log safe request diagnostics
  // -------------------------------------------------------

  console.log(
    "[GEMINI] Request configuration",
    {
      model,
      endpoint,
      mimeType,
      imageBytes: bytes.length,
    }
  );

  // -------------------------------------------------------
  // 6. Configure timeout
  // -------------------------------------------------------

  const controller = new AbortController();

  const timeout = setTimeout(
    () => controller.abort(),
    25000
  );

  try {
    // -----------------------------------------------------
    // 7. Call Gemini API
    // -----------------------------------------------------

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
    // 8. Handle Gemini API errors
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
    // 9. Parse Gemini response
    // -----------------------------------------------------

    const result = await response.json();

    const text =
      result.candidates?.[0]?.content?.parts
        ?.map(
          (part: { text?: string }) =>
            part.text ?? ""
        )
        .join("") ?? "";

    if (!text) {
      console.error(
        "[GEMINI] Empty analysis response",
        {
          model,
          candidateCount:
            result.candidates?.length ?? 0,
        }
      );

      throw new Error(
        "Gemini returned no food analysis"
      );
    }

    // -----------------------------------------------------
    // 10. Validate extracted food
    // -----------------------------------------------------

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

    // -----------------------------------------------------
    // 11. Log successful extraction
    // -----------------------------------------------------

    console.log(
      "[GEMINI] Food extraction successful",
      {
        model,
        confidence: extraction.confidence,
      }
    );

    return extraction;

  } catch (error) {
    // -----------------------------------------------------
    // 12. Handle request timeout
    // -----------------------------------------------------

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
    // -----------------------------------------------------
    // 13. Release timeout
    // -----------------------------------------------------

    clearTimeout(timeout);
  }
}