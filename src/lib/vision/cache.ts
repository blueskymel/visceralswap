import type {
  FoodVisionExtraction,
} from "./gemini";

// ---------------------------------------------------------
// Supabase configuration
// ---------------------------------------------------------

function config() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;

  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) {
    throw new Error(
      "Supabase cache configuration is missing"
    );
  }

  return {
    url: url.replace(/\/$/, ""),
    key,
  };
}

// ---------------------------------------------------------
// Request headers
// ---------------------------------------------------------

function headers(key: string) {
  return {
    apikey: key,
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
  };
}

// ---------------------------------------------------------
// Supabase error handling
// ---------------------------------------------------------

interface SupabaseError {
  code?: string;
  message?: string;
  details?: string | null;
  hint?: string | null;
}

async function handleSupabaseError(
  response: Response,
  operation: string
): Promise<never> {
  const raw = await response.text();

  let error: SupabaseError = {};

  try {
    error = JSON.parse(raw) as SupabaseError;
  } catch {
    error = {
      message: "Supabase returned a non-JSON error",
    };
  }

  console.error(`[CACHE] ${operation} failed`, {
    status: response.status,
    code: error.code,
    message: error.message,
    details: error.details,
    hint: error.hint,
  });

  throw new Error(
    `${operation} failed: HTTP ${response.status}` +
      (error.code ? ` (${error.code})` : "")
  );
}

// ---------------------------------------------------------
// Find cached food
// ---------------------------------------------------------

export async function findCachedFood(
  sha256: string
): Promise<FoodVisionExtraction | null> {
  const { url, key } = config();

  const endpoint = new URL(
    `${url}/rest/v1/food_vision_cache`
  );

  endpoint.searchParams.set(
    "exact_sha256",
    `eq.${sha256}`
  );

  endpoint.searchParams.set(
    "select",
    "extraction"
  );

  endpoint.searchParams.set(
    "limit",
    "1"
  );

  const response = await fetch(endpoint.toString(), {
    method: "GET",
    headers: headers(key),
    cache: "no-store",
  });

  if (!response.ok) {
    await handleSupabaseError(
      response,
      "Cache lookup"
    );
  }

  const rows = (await response.json()) as Array<{
    extraction: FoodVisionExtraction | null;
  }>;

  return rows[0]?.extraction ?? null;
}

// ---------------------------------------------------------
// Save cached food
// ---------------------------------------------------------

export async function saveCachedFood(
  sha256: string,
  extraction: FoodVisionExtraction
): Promise<void> {
  const { url, key } = config();

  const endpoint = new URL(
    `${url}/rest/v1/food_vision_cache`
  );

  endpoint.searchParams.set(
    "on_conflict",
    "exact_sha256"
  );

  const response = await fetch(endpoint.toString(), {
    method: "POST",

    headers: {
      ...headers(key),
      Prefer: "resolution=merge-duplicates",
    },

    body: JSON.stringify({
      exact_sha256: sha256,
      food_name: extraction.food_name,
      extraction,
    }),
  });

  if (!response.ok) {
    await handleSupabaseError(
      response,
      "Cache write"
    );
  }
}