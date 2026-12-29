
import type { FoodVisionExtraction } from "./gemini";
import { getVisionCacheMetadata } from "./gemini";
import { simpleHash64Signed } from "./hash";

function getSupabaseConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!url || !serviceRoleKey) {
    throw new Error(
      "Vision cache requires NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY",
    );
  }

  return {
    url: url.replace(/\/+$/, ""),
    serviceRoleKey,
  };
}

function getCacheEndpoint(
  url: string,
  query: Record<string, string>,
): string {
  const endpoint = new URL(`${url}/rest/v1/food_vision_cache`);

  for (const [key, value] of Object.entries(query)) {
    endpoint.searchParams.set(key, value);
  }

  return endpoint.toString();
}

function getHeaders(serviceRoleKey: string): HeadersInit {
  return {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
    "Content-Type": "application/json",
  };
}

/**
 * Look up an unexpired exact-image cache entry for the current
 * extraction schema and prompt/model combination.
 */
export async function findCachedFood(
  sha256: string,
): Promise<FoodVisionExtraction | null> {
  const { url, serviceRoleKey } = getSupabaseConfig();
  const metadata = getVisionCacheMetadata();

  const endpoint = getCacheEndpoint(url, {
    exact_sha256: `eq.${sha256}`,
    schema_version: `eq.${metadata.schemaVersion}`,
    prompt_hash: `eq.${metadata.promptHash}`,
    expires_at: `gt.${new Date().toISOString()}`,
    select: "payload",
    limit: "1",
  });

  const response = await fetch(endpoint, {
    method: "GET",
    headers: getHeaders(serviceRoleKey),
    cache: "no-store",
  });

  if (!response.ok) {
    const details = await response.text();
    throw new Error(
      `Cache lookup failed: HTTP ${response.status} (${details})`,
    );
  }

  const rows = (await response.json()) as Array<{
    payload: FoodVisionExtraction;
  }>;

  return rows[0]?.payload ?? null;
}

/**
 * Save an extraction using the database's actual unique key:
 * (exact_sha256, schema_version, prompt_hash).
 */
export async function saveCachedFood(
  sha256: string,
  extraction: FoodVisionExtraction,
  imageBytes: Uint8Array,
): Promise<void> {
  const { url, serviceRoleKey } = getSupabaseConfig();
  const metadata = getVisionCacheMetadata();

  const endpoint = getCacheEndpoint(url, {
    on_conflict: "exact_sha256,schema_version,prompt_hash",
  });

  const confidence = {
    low: 0.4,
    medium: 0.7,
    high: 0.95,
  }[extraction.confidence];

  const body = {
    exact_sha256: sha256,
    phash_int64: simpleHash64Signed(imageBytes).toString(),
    is_liquid: extraction.is_liquid,
    schema_version: metadata.schemaVersion,
    prompt_hash: metadata.promptHash,
    model_id: metadata.modelId,
    payload: extraction,
    confidence,
  };

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      ...getHeaders(serviceRoleKey),
      Prefer: "resolution=merge-duplicates,return=minimal",
    },
    body: JSON.stringify(body),
    cache: "no-store",
  });

  if (!response.ok) {
    const details = await response.text();
    throw new Error(
      `Cache write failed: HTTP ${response.status} (${details})`,
    );
  }
}
