import { NextRequest, NextResponse } from "next/server";

import {
  countryTagFromCode,
  findBetterProducts,
  isValidBarcode,
  lookupProduct,
} from "@/lib/food/openfoodfacts";

export const runtime = "nodejs";

/** Best guess at the shopper's country: hosting geo-IP, then browser locale. */
function requestCountry(req: NextRequest): string | null {
  const geo = req.headers.get("x-vercel-ip-country");
  if (geo) return geo;

  const locale = req.headers.get("accept-language")?.split(",")[0] ?? "";
  return locale.match(/^[a-z]{2,3}-([A-Z]{2})\b/i)?.[1] ?? null;
}

/**
 * Better-scoring products from the same Open Food Facts category.
 * Kept separate from /api/scan because category search is slow and
 * should never delay the main scan result.
 */
export async function GET(req: NextRequest) {
  const barcode = (req.nextUrl.searchParams.get("barcode") ?? "").trim();

  if (!isValidBarcode(barcode)) {
    return NextResponse.json(
      { error: "Barcode must contain 8 to 14 digits" },
      { status: 400 }
    );
  }

  try {
    const product = await lookupProduct(barcode);

    if (!product) {
      return NextResponse.json({ alternatives: [] });
    }

    const alternatives = await findBetterProducts(product, barcode, {
      countryTag: countryTagFromCode(requestCountry(req)),
    });

    return NextResponse.json({ alternatives });
  } catch (error) {
    console.error("[ALTERNATIVES] Lookup failed:", error);

    return NextResponse.json(
      { error: "Product alternatives unavailable", alternatives: [] },
      { status: 503 }
    );
  }
}
