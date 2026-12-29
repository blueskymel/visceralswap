import { NextRequest, NextResponse } from "next/server";

import { computeVisceralScore } from "@/lib/scoring/visceral";
import { sha256Hex } from "@/lib/vision/hash";

import {
  findCachedFood,
  saveCachedFood,
} from "@/lib/vision/cache";

import { extractFoodWithGemini } from "@/lib/vision/gemini";
import { scoreExtractedFood } from "@/lib/vision/score";
import { authenticateScan } from "@/lib/vision/auth";
import { createQuotaClient } from "@/lib/vision/quota-client";

import {
  reserveVisionScanQuota,
  type SubscriptionTier,
} from "@/lib/billing/quota";

export const runtime = "nodejs";

const MAX_IMAGE_SIZE = 4 * 1024 * 1024;

const ALLOWED_IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
];

// ---------------------------------------------------------
// Diagnostic logging
// ---------------------------------------------------------

function logScanStage(stage: string) {
  console.log(`[SCAN] ${stage}`);
}

function logScanError(
  stage: string,
  error: unknown
) {
  console.error(`[SCAN] ${stage}`, {
    name:
      error instanceof Error
        ? error.name
        : "UnknownError",

    message:
      error instanceof Error
        ? error.message
        : String(error),

    stack:
      error instanceof Error
        ? error.stack
        : undefined,
  });
}

// ---------------------------------------------------------
// Subscription tier resolution
// ---------------------------------------------------------

/*
 * Temporary developer VIP access.
 *
 * The developer user ID is configured through
 * DEVELOPER_VIP_USER_ID in Cloudflare.
 *
 * Only the authenticated user's ID is used.
 * Never accept a subscription tier from the client.
 *
 * TODO:
 * Replace this override with database-backed
 * subscription lookup before public launch.
 */

function resolveSubscriptionTier(
  userId: string
): SubscriptionTier {
  const developerVipUserId =
    process.env.DEVELOPER_VIP_USER_ID?.trim();

  const configured = Boolean(developerVipUserId);

  const matched =
    configured &&
    developerVipUserId === userId;

  // Safe diagnostics: do not log user IDs
  // or environment variable values.
  console.log("[SCAN] VIP configuration", {
    configured,
    matched,
  });

  return matched ? "vip" : "free";
}

// ---------------------------------------------------------
// Open Food Facts types
// ---------------------------------------------------------

interface OpenFoodFactsResponse {
  status: number;

  product?: {
    product_name?: string;
    nova_group?: number;
    categories_tags?: string[];

    nutriments?: {
      "energy-kcal_100g"?: number;
      sugars_100g?: number;
      fiber_100g?: number;
      "saturated-fat_100g"?: number;
      proteins_100g?: number;
      alcohol_100g?: number;
    };
  };
}

// ---------------------------------------------------------
// Barcode validation
// ---------------------------------------------------------

function isValidBarcode(barcode: string): boolean {
  return /^\d{8,14}$/.test(barcode);
}

// ---------------------------------------------------------
// Open Food Facts lookup
// ---------------------------------------------------------

async function lookupOpenFoodFacts(barcode: string) {
  const url =
    "https://world.openfoodfacts.org/api/v2/product/" +
    `${encodeURIComponent(barcode)}.json`;

  const response = await fetch(url, {
    next: {
      revalidate: 86400,
    },
  });

  if (!response.ok) {
    throw new Error(
      `Open Food Facts returned HTTP ${response.status}`
    );
  }

  const json =
    (await response.json()) as OpenFoodFactsResponse;

  if (json.status !== 1 || !json.product) {
    return null;
  }

  const product = json.product;

  const nutrients = product.nutriments ?? {};
  const categories = product.categories_tags ?? [];

  const isLiquid = categories.some((category) =>
    /beverages|drinks|sodas|juices|waters|teas|coffees/i.test(
      category
    )
  );

  const novaRaw = product.nova_group;

  const nova_group: 1 | 2 | 3 | 4 =
    novaRaw === 1 ||
    novaRaw === 2 ||
    novaRaw === 3 ||
    novaRaw === 4
      ? novaRaw
      : 3;

  /*
   * Scoring version 1 compatibility:
   *
   * Open Food Facts sugars_100g represents total
   * sugars, not necessarily added sugars.
   *
   * This mapping is retained temporarily to preserve
   * existing scoring behaviour.
   */

  const macros = {
    kcal: Number(
      nutrients["energy-kcal_100g"] ?? 0
    ),

    added_sugar_g: Number(
      nutrients.sugars_100g ?? 0
    ),

    fiber_g: Number(
      nutrients.fiber_100g ?? 0
    ),

    sat_fat_g: Number(
      nutrients["saturated-fat_100g"] ?? 0
    ),

    protein_g: Number(
      nutrients.proteins_100g ?? 0
    ),

    alcohol_g: Number(
      nutrients.alcohol_100g ?? 0
    ),

    nova_group,

    is_liquid: isLiquid,
  };

  return {
    source: "open_food_facts" as const,

    name:
      product.product_name ||
      `Barcode ${barcode}`,

    barcode,

    macros,

    impact: computeVisceralScore(macros),

    warnings: [
      "Total sugars are used as a provisional scoring proxy.",
      "Missing nutritional values may be represented as zero.",
      "Missing NOVA classification defaults to group 3.",
      "This score is informational and is not a clinical risk assessment.",
    ],
  };
}

// ---------------------------------------------------------
// Stage 1: Barcode lookup
// ---------------------------------------------------------

async function handleBarcodeRequest(req: NextRequest) {
  let body: { barcode?: unknown };

  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request" },
      { status: 400 }
    );
  }

  const barcode =
    typeof body?.barcode === "string"
      ? body.barcode.trim()
      : "";

  if (!barcode) {
    return NextResponse.json(
      { error: "Missing barcode" },
      { status: 400 }
    );
  }

  if (!isValidBarcode(barcode)) {
    return NextResponse.json(
      {
        error: "Barcode must contain 8 to 14 digits",
      },
      { status: 400 }
    );
  }

  try {
    const product =
      await lookupOpenFoodFacts(barcode);

    if (!product) {
      return NextResponse.json(
        { error: "Barcode not found" },
        { status: 404 }
      );
    }

    return NextResponse.json(product);
  } catch (error) {
    console.error(
      "[BARCODE] Lookup failed:",
      error
    );

    return NextResponse.json(
      {
        error: "Food database temporarily unavailable",
      },
      { status: 503 }
    );
  }
}

// ---------------------------------------------------------
// Image signature validation
// ---------------------------------------------------------

function hasValidImageSignature(
  bytes: Uint8Array,
  mimeType: string
): boolean {
  if (mimeType === "image/jpeg") {
    return (
      bytes.length >= 3 &&
      bytes[0] === 0xff &&
      bytes[1] === 0xd8 &&
      bytes[2] === 0xff
    );
  }

  if (mimeType === "image/png") {
    const signature = [
      137, 80, 78, 71, 13, 10, 26, 10,
    ];

    return (
      bytes.length >= 8 &&
      signature.every(
        (value, index) =>
          bytes[index] === value
      )
    );
  }

  if (mimeType === "image/webp") {
    if (bytes.length < 12) {
      return false;
    }

    const header = new TextDecoder().decode(
      bytes.slice(0, 12)
    );

    return (
      header.startsWith("RIFF") &&
      header.slice(8, 12) === "WEBP"
    );
  }

  return false;
}

// ---------------------------------------------------------
// Stage 2: Gemini food photo scanning
// ---------------------------------------------------------

async function handleImageRequest(req: NextRequest) {
  try {
    // -----------------------------------------------------
    // 1. Authenticate user
    // -----------------------------------------------------

    logScanStage("Starting authentication");

    const userId = await authenticateScan(
      req.headers.get("authorization")
    );

    if (!userId) {
      logScanStage("Authentication rejected");

      return NextResponse.json(
        { error: "Authentication required" },
        { status: 401 }
      );
    }

    logScanStage("Authentication successful");

    // -----------------------------------------------------
    // 2. Read uploaded image
    // -----------------------------------------------------

    logScanStage("Reading multipart form data");

    let formData: FormData;

    try {
      formData = await req.formData();
    } catch (error) {
      logScanError(
        "Multipart form parsing failed",
        error
      );

      return NextResponse.json(
        { error: "Invalid multipart form data" },
        { status: 400 }
      );
    }

    const file = formData.get("image");

    if (!(file instanceof File)) {
      logScanStage("Image file missing");

      return NextResponse.json(
        { error: "Expected image file" },
        { status: 400 }
      );
    }

    logScanStage("Image file received");

    // -----------------------------------------------------
    // 3. Validate image type
    // -----------------------------------------------------

    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      logScanStage("Unsupported image format");

      return NextResponse.json(
        { error: "Unsupported image format" },
        { status: 415 }
      );
    }

    // -----------------------------------------------------
    // 4. Validate image size
    // -----------------------------------------------------

    if (
      file.size === 0 ||
      file.size > MAX_IMAGE_SIZE
    ) {
      logScanStage("Invalid image size");

      return NextResponse.json(
        {
          error: "Image must be between 1 byte and 4 MB",
        },
        { status: 413 }
      );
    }

    logScanStage("Image type and size validated");

    // -----------------------------------------------------
    // 5. Read image bytes
    // -----------------------------------------------------

    logScanStage("Reading image bytes");

    const bytes = new Uint8Array(
      await file.arrayBuffer()
    );

    logScanStage("Image bytes loaded");

    // -----------------------------------------------------
    // 6. Validate file signature
    // -----------------------------------------------------

    if (!hasValidImageSignature(bytes, file.type)) {
      logScanStage("Image signature validation failed");

      return NextResponse.json(
        {
          error:
            "Image contents do not match the declared format",
        },
        { status: 415 }
      );
    }

    logScanStage("Image signature validated");

    // -----------------------------------------------------
    // 7. Calculate exact SHA-256
    // -----------------------------------------------------

    logScanStage("Calculating image SHA-256");

    const exactSha256 = sha256Hex(bytes);

    logScanStage("Image SHA-256 calculated");

    // -----------------------------------------------------
    // 8. Check Supabase cache
    // -----------------------------------------------------

    logScanStage("Checking image cache");

    const cached = await findCachedFood(exactSha256);

    logScanStage("Cache lookup completed");

    if (cached) {
      logScanStage("Cache hit");

      return NextResponse.json({
        source: "cache",
        food: cached,
        ...scoreExtractedFood(cached),
        ai_cost_micro_usd: 0,
      });
    }

    logScanStage("Cache miss");

    // -----------------------------------------------------
    // 9. Create quota client
    // -----------------------------------------------------

    logScanStage("Creating quota client");

    const quotaClient = createQuotaClient();

    logScanStage("Quota client created");

    // -----------------------------------------------------
    // 10. Resolve subscription tier
    // -----------------------------------------------------

    const tier = resolveSubscriptionTier(userId);

    logScanStage(
      `Subscription tier resolved: ${tier}`
    );

    // -----------------------------------------------------
    // 11. Reserve vision quota
    // -----------------------------------------------------

    logScanStage("Reserving scan quota");

    const quota = await reserveVisionScanQuota(
      quotaClient,
      userId,
      tier
    );

    logScanStage("Quota reservation completed");

    if (!quota.allowed) {
      logScanStage("Scan quota exceeded");

      return NextResponse.json(
        {
          error: "Vision scan quota exceeded",
          remaining: quota.remaining,
          windowEnd: quota.windowEnd,
        },
        { status: 429 }
      );
    }

    logScanStage("Scan quota approved");

    // -----------------------------------------------------
    // 12. Call Gemini Vision
    // -----------------------------------------------------

    logScanStage("Starting Gemini extraction");

    let extraction;

    try {
      extraction = await extractFoodWithGemini(
        bytes,
        file.type
      );

      logScanStage("Gemini extraction completed");
    } catch (error) {
      logScanError(
        "Gemini extraction failed",
        error
      );

      /*
       * Automatic refunds are intentionally
       * disabled until individual scan
       * reservations are tracked.
       *
       * TODO:
       * Implement idempotent reservation-based refunds.
       */

      return NextResponse.json(
        {
          error: "Food analysis unavailable",
          quotaMayHaveBeenConsumed: true,
        },
        { status: 503 }
      );
    }

    // -----------------------------------------------------
    // 13. Calculate deterministic assessment
    // -----------------------------------------------------

    logScanStage("Calculating visceral assessment");

    const assessment = scoreExtractedFood(
      extraction
    );

    logScanStage("Visceral assessment completed");

    // -----------------------------------------------------
    // 14. Save successful extraction to cache
    // -----------------------------------------------------

    logScanStage("Saving extraction to cache");

    try {
      await saveCachedFood(
        exactSha256,
        extraction,
        bytes
      );

      logScanStage("Cache write completed");
    } catch (error) {
      /*
       * Gemini has already completed.
       * A cache failure should not discard
       * the successful analysis.
       */

      logScanError(
        "Vision cache write failed",
        error
      );
    }

    // -----------------------------------------------------
    // 15. Return analysis
    // -----------------------------------------------------

    logScanStage("Returning successful analysis");

    return NextResponse.json({
      source: "gemini",

      food: extraction,

      ...assessment,

      quota: {
        remaining: quota.remaining,
        windowEnd: quota.windowEnd,
      },
    });

  } catch (error) {
    logScanError(
      "Unhandled vision scan failure",
      error
    );

    return NextResponse.json(
      {
        error: "Unable to process image",
      },
      { status: 503 }
    );
  }
}

// ---------------------------------------------------------
// Main API endpoint
// ---------------------------------------------------------

export async function POST(req: NextRequest) {
  const contentType =
    req.headers.get("content-type") ?? "";

  // Barcode lookup
  if (contentType.includes("application/json")) {
    return handleBarcodeRequest(req);
  }

  // Food photo scanning
  if (contentType.includes("multipart/form-data")) {
    return handleImageRequest(req);
  }

  return NextResponse.json(
    {
      error: "Unsupported content type",
    },
    { status: 415 }
  );
}