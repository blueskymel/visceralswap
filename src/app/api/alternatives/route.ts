import { NextRequest, NextResponse } from "next/server";

import {
  findBetterProducts,
  isValidBarcode,
  lookupProduct,
} from "@/lib/food/openfoodfacts";

export const runtime = "nodejs";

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

    const alternatives = await findBetterProducts(product, barcode);

    return NextResponse.json({ alternatives });
  } catch (error) {
    console.error("[ALTERNATIVES] Lookup failed:", error);

    return NextResponse.json(
      { error: "Product alternatives unavailable", alternatives: [] },
      { status: 503 }
    );
  }
}
