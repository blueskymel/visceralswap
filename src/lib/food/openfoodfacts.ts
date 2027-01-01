import {
  interpretImpactScore,
  scoreFood,
} from "@/lib/scoring/assessment";
import type { ScanAssessment } from "@/lib/scoring/assessment";
import type { PartialNutrition } from "@/lib/scoring/estimate";
import { scoreBestEffort } from "@/lib/scoring/estimate";
import type { SwapSuggestion } from "@/lib/scoring/swaps";

const OFF_BASE = "https://world.openfoodfacts.org";

// Open Food Facts asks API clients to identify themselves.
const USER_AGENT = "VisceralSwap/0.1 (https://visceralswap.com)";

const PRODUCT_FIELDS = [
  "code",
  "product_name",
  "product_name_en",
  "generic_name",
  "brands",
  "nova_group",
  "categories_tags",
  "compared_to_category",
  "nutriments",
  "serving_quantity",
  "serving_size",
  "image_front_small_url",
].join(",");

type Nutriments = Record<string, number | string | undefined>;

export interface OffProduct {
  code?: string;
  product_name?: string;
  product_name_en?: string;
  generic_name?: string;
  brands?: string;
  nova_group?: number | string;
  categories_tags?: string[];
  compared_to_category?: string;
  nutriments?: Nutriments;
  serving_quantity?: number | string;
  serving_size?: string;
  image_front_small_url?: string;
}

export class FoodDatabaseError extends Error {}

export function isValidBarcode(barcode: string): boolean {
  return /^\d{8,14}$/.test(barcode);
}

/** UPC-A codes are often stored as EAN-13 with a leading zero, and vice versa. */
export function barcodeVariants(barcode: string): string[] {
  const variants = [barcode];
  if (barcode.length === 12) variants.push(`0${barcode}`);
  if (
    (barcode.length === 13 || barcode.length === 14) &&
    barcode.startsWith("0")
  ) {
    variants.push(barcode.slice(1));
  }
  return variants;
}

async function offFetch(path: string, timeoutMs: number) {
  try {
    return await fetch(`${OFF_BASE}${path}`, {
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(timeoutMs),
      next: { revalidate: 86400 },
    });
  } catch (error) {
    throw new FoodDatabaseError(
      `Open Food Facts request failed: ${
        error instanceof Error ? error.message : String(error)
      }`
    );
  }
}

/**
 * Returns the product, or null when Open Food Facts does not know the code.
 * Open Food Facts answers unknown products with HTTP 404, which is a normal
 * "not found" result rather than an outage.
 */
export async function lookupProduct(
  barcode: string
): Promise<OffProduct | null> {
  for (const code of barcodeVariants(barcode)) {
    const response = await offFetch(
      `/api/v2/product/${encodeURIComponent(code)}.json?fields=${PRODUCT_FIELDS}`,
      8000
    );

    if (response.status === 404) continue;

    if (!response.ok) {
      throw new FoodDatabaseError(
        `Open Food Facts returned HTTP ${response.status}`
      );
    }

    const json = (await response.json()) as {
      status?: number;
      product?: OffProduct;
    };

    if (json.status === 1 && json.product) {
      return json.product;
    }
  }

  return null;
}

function num(value: unknown): number | null {
  const parsed = typeof value === "string" ? Number(value) : value;
  return typeof parsed === "number" && Number.isFinite(parsed) && parsed >= 0
    ? parsed
    : null;
}

function isLiquidProduct(product: OffProduct): boolean {
  return (product.categories_tags ?? []).some((category) =>
    /beverages|drinks|sodas|juices|waters|teas|coffees|milks/i.test(category)
  );
}

function parseNova(value: unknown): 1 | 2 | 3 | 4 | null {
  const nova = num(value);
  return nova === 1 || nova === 2 || nova === 3 || nova === 4 ? nova : null;
}

export function productName(product: OffProduct, barcode: string): string {
  return (
    product.product_name?.trim() ||
    product.product_name_en?.trim() ||
    product.generic_name?.trim() ||
    `Barcode ${barcode}`
  );
}

/** Categories where essentially all sugar is free/added sugar. */
const FREE_SUGAR_CATEGORIES =
  /honeys|syrups|sweeteners|en:sugars|jams|confectioner|candies|chocolates|sweet-spreads|sodas|soft-drinks|juices|nectars|energy-drinks/i;

/** Nutrition per 100 g/ml, with unknown values left as null. */
export function per100g(product: OffProduct): PartialNutrition {
  const n = product.nutriments ?? {};
  const kj = num(n["energy_100g"]);
  const totalSugar = num(n["sugars_100g"]);
  const labelledAdded = num(n["added-sugars_100g"]);
  // Sugar in honey, syrups and juices counts as free sugar even when the
  // label says "no added sugar".
  const freeSugar = (product.categories_tags ?? []).some((category) =>
    FREE_SUGAR_CATEGORIES.test(category)
  );

  return {
    food_name: productName(product, product.code ?? ""),
    kcal:
      num(n["energy-kcal_100g"]) ??
      (kj !== null ? Math.round((kj / 4.184) * 10) / 10 : null),
    carbohydrates_g: num(n["carbohydrates_100g"]),
    total_sugar_g: totalSugar,
    added_sugar_g:
      freeSugar && totalSugar !== null
        ? Math.max(totalSugar, labelledAdded ?? 0)
        : labelledAdded,
    fiber_g: num(n["fiber_100g"]),
    sat_fat_g: num(n["saturated-fat_100g"]),
    protein_g: num(n["proteins_100g"]),
    alcohol_g: num(n["alcohol_100g"]),
    nova_group: parseNova(product.nova_group),
    is_liquid: isLiquidProduct(product),
    is_fried: (product.categories_tags ?? []).some((category) =>
      /crisps|potato-chips|corn-chips|tortilla-chips|fries|fried/i.test(category)
    ),
  };
}

function scale(
  nutrition: PartialNutrition,
  factor: number
): PartialNutrition {
  const s = (value: number | null | undefined) =>
    value === null || value === undefined
      ? null
      : Math.round(value * factor * 10) / 10;

  return {
    ...nutrition,
    kcal: s(nutrition.kcal),
    carbohydrates_g: s(nutrition.carbohydrates_g),
    total_sugar_g: s(nutrition.total_sugar_g),
    added_sugar_g: s(nutrition.added_sugar_g),
    fiber_g: s(nutrition.fiber_g),
    sat_fat_g: s(nutrition.sat_fat_g),
    protein_g: s(nutrition.protein_g),
    alcohol_g: s(nutrition.alcohol_g),
  };
}

function servingGrams(product: OffProduct): number | null {
  const serving = num(product.serving_quantity);
  return serving !== null && serving >= 5 && serving <= 1000 ? serving : null;
}

export function assessProduct(
  product: OffProduct,
  barcode: string
): ScanAssessment {
  const name = productName(product, barcode);
  const base = per100g(product);
  const serving = servingGrams(product);
  const unit = base.is_liquid ? "ml" : "g";

  const per100 = scoreBestEffort(base, "high");

  const food = scoreFood(
    {
      ...(serving ? scale(base, serving / 100) : base),
      food_name: name,
      confidence: "high",
      estimated_portion_g: serving ?? 100,
      nutrition_source: "database",
    },
    serving ? "per_serving" : "per_100g"
  );

  const warnings: string[] = [];
  if (base.added_sugar_g === null && base.total_sugar_g !== null) {
    warnings.push(
      "Added sugar isn't listed, so it was estimated from total sugars."
    );
  }
  if (food.estimated_fields.length > 0) {
    warnings.push(
      "Some nutrients are missing from the product database and were estimated."
    );
  }

  return {
    source: "open_food_facts",
    status: "estimated",
    name,
    barcode,
    brand: product.brands?.split(",")[0]?.trim() || null,
    image_url: product.image_front_small_url ?? null,
    categories: product.categories_tags ?? [],
    impact: food.impact,
    per_100g_impact: per100.impact,
    serving_g: serving,
    score_confidence: food.score_confidence,
    interpretation: interpretImpactScore(food.impact.score),
    foods: [food],
    swaps: food.swaps,
    assumptions: food.notes,
    warnings,
    explanation: serving
      ? `Scored for one serving (${serving} ${unit}) using the product's nutrition label.`
      : `Scored per 100 ${unit} because no serving size is listed.`,
  };
}

const SEARCH_FIELDS = [
  "code",
  "product_name",
  "brands",
  "nova_group",
  "categories_tags",
  "nutriments",
].join(",");

/**
 * Convert an ISO 3166 country code (e.g. "AU") to an Open Food Facts
 * country tag (e.g. "en:australia").
 */
export function countryTagFromCode(code: string | null | undefined): string | null {
  if (!code || !/^[A-Za-z]{2}$/.test(code)) return null;

  try {
    const name = new Intl.DisplayNames(["en"], { type: "region" }).of(
      code.toUpperCase()
    );
    if (!name || name.toUpperCase() === code.toUpperCase()) return null;
    return `en:${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;
  } catch {
    return null;
  }
}

function hasCoreLabelValues(candidate: OffProduct): boolean {
  const n = candidate.nutriments ?? {};
  return (
    Boolean(candidate.product_name?.trim()) &&
    num(n["sugars_100g"]) !== null &&
    num(n["saturated-fat_100g"]) !== null &&
    (num(n["energy-kcal_100g"]) !== null || num(n["energy_100g"]) !== null)
  );
}

async function searchCategory(
  category: string,
  countryTag: string | null
): Promise<OffProduct[]> {
  const country = countryTag
    ? `&countries_tags=${encodeURIComponent(countryTag)}`
    : "";

  const path =
    `/api/v2/search?categories_tags=${encodeURIComponent(category)}${country}` +
    `&fields=${SEARCH_FIELDS}&page_size=50&sort_by=unique_scans_n`;

  let response = await offFetch(path, 9000);

  // The search service is frequently briefly overloaded; retry once.
  if (response.status === 503 || response.status === 429) {
    await new Promise((resolve) => setTimeout(resolve, 800));
    response = await offFetch(path, 9000);
  }

  if (!response.ok) return [];

  const json = (await response.json()) as { products?: OffProduct[] };
  return json.products ?? [];
}

/**
 * Find popular products in the same category that score meaningfully
 * better per 100 g, so products with different serving sizes compare fairly.
 * Products sold in the user's country are preferred over global results.
 */
export async function findBetterProducts(
  product: OffProduct,
  barcode: string,
  options: { limit?: number; countryTag?: string | null } = {}
): Promise<SwapSuggestion[]> {
  const limit = options.limit ?? 3;
  const countryTag = options.countryTag ?? null;
  const current = scoreBestEffort(per100g(product)).impact.score;
  const unit = isLiquidProduct(product) ? "ml" : "g";
  const categories = Array.from(
    new Set(
      [
        product.compared_to_category,
        ...(product.categories_tags ?? []).slice(-2).reverse(),
      ].filter(
        (category): category is string =>
          typeof category === "string" && category.startsWith("en:")
      )
    )
  ).slice(0, 2);

  // Search is slow (~4 s per request), so run every query in parallel and
  // merge them in priority order: local results first, then global.
  const queries = [
    ...(countryTag
      ? categories.map((category) => ({ category, country: countryTag }))
      : []),
    ...categories.map((category) => ({ category, country: null })),
  ];

  const results = await Promise.allSettled(
    queries.map(({ category, country }) => searchCategory(category, country))
  );

  const excluded = new Set(barcodeVariants(barcode));
  const found = new Map<string, SwapSuggestion>();
  const seenTitles = new Set<string>();

  results.forEach((result, index) => {
    if (result.status !== "fulfilled") return;
    const isLocal = queries[index].country !== null;

    const candidates = result.value
      .filter(
        (candidate) =>
          Boolean(candidate.code) &&
          !excluded.has(candidate.code!) &&
          hasCoreLabelValues(candidate)
      )
      .map((candidate) => ({
        candidate,
        score: scoreBestEffort(per100g(candidate)).impact.score,
      }))
      .filter(({ score }) => score <= current - 10)
      .sort((a, b) => a.score - b.score);

    for (const { candidate, score } of candidates) {
      if (found.size >= limit) return;
      const code = candidate.code!;
      const brand = candidate.brands?.split(",")[0]?.trim();
      const name = candidate.product_name!.trim();
      const title =
        brand && !name.toLowerCase().includes(brand.toLowerCase())
          ? `${brand} ${name}`
          : name;
      // The database often lists one product under several barcodes.
      const titleKey = title.toLowerCase().replace(/[^a-z0-9]+/g, "");

      if (found.has(code) || seenTitles.has(titleKey)) continue;
      seenTitles.add(titleKey);

      found.set(code, {
        title,
        reason:
          `Scores ${score} vs ${current} per 100 ${unit} in the same category` +
          (isLocal ? ", and is sold in your country." : "."),
        source: "database",
        score,
        barcode: code,
      });
    }
  });

  return Array.from(found.values());
}