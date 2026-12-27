import { NextRequest, NextResponse } from "next/server";
import { computeVisceralScore } from "@/lib/scoring/visceral";
import { sha256Hex, simpleHash64Signed } from "@/lib/vision/hash";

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

async function lookupOpenFoodFacts(barcode: string) {
  const res = await fetch(
    `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(barcode)}.json`,
    { next: { revalidate: 86400 } }
  );
  if (!res.ok) return null;
  const json = (await res.json()) as OpenFoodFactsResponse;
  if (json.status !== 1 || !json.product) return null;

  const n = json.product.nutriments ?? {};
  const cats = json.product.categories_tags ?? [];
  const isLiquid = cats.some((c) =>
    /beverages|drinks|sodas|juices|waters|teas|coffees/i.test(c)
  );
  const novaRaw = json.product.nova_group;
  const nova_group: 1 | 2 | 3 | 4 =
    novaRaw === 1 || novaRaw === 2 || novaRaw === 3 || novaRaw === 4
      ? novaRaw
      : 3;

  const macros = {
    kcal: Number(n["energy-kcal_100g"] ?? 0),
    added_sugar_g: Number(n.sugars_100g ?? 0),
    fiber_g: Number(n.fiber_100g ?? 0),
    sat_fat_g: Number(n["saturated-fat_100g"] ?? 0),
    protein_g: Number(n.proteins_100g ?? 0),
    alcohol_g: Number(n.alcohol_100g ?? 0),
    nova_group,
    is_liquid: isLiquid,
  };

  return {
    source: "open_food_facts" as const,
    name: json.product.product_name ?? `Barcode ${barcode}`,
    macros,
    impact: computeVisceralScore(macros),
  };
}

export async function POST(req: NextRequest) {
  const contentType = req.headers.get("content-type") ?? "";

  // Stage 1: Barcode lookup ($0, no AI quota consumed)
  if (contentType.includes("application/json")) {
    const body = (await req.json()) as { barcode?: string };
    if (body.barcode) {
      const product = await lookupOpenFoodFacts(body.barcode.trim());
      if (!product) {
        return NextResponse.json({ error: "Barcode not found" }, { status: 404 });
      }
      return NextResponse.json(product);
    }
    return NextResponse.json({ error: "Missing barcode" }, { status: 400 });
  }

  // Stage 2: Image upload -> L1 SHA-256 / L2 pHash cache lookup
  const formData = await req.formData();
  const file = formData.get("image");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Expected image file" }, { status: 400 });
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const exactSha256 = sha256Hex(bytes);
  const phashInt64 = simpleHash64Signed(bytes).toString();

  // TODO: Check Supabase `food_vision_cache` for exact_sha256 or phash_int64 (<= 6 bits).
  // On cache hit -> computeVisceralScore(cachedPayload) with ai_cost_micro_usd = 0.
  // On cache miss -> reserveVisionScanQuota(supabase, userId, tier);
  //   if (!allowed) return 402/429 quota exceeded;
  //   call Vision LLM with FoodVisionExtraction JSON schema;
  //   on 5xx/network failure -> refundVisionScanQuota(supabase, userId);
  //   insert into food_vision_cache & return deterministic score.

  return NextResponse.json({
    source: "cache_miss_stub",
    exact_sha256: exactSha256,
    phash_int64: phashInt64,
    next_step: "Wire Supabase cache check + Gemini Vision extraction + Stripe webhooks",
  });
}