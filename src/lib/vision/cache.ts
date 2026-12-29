import type {
  FoodVisionExtraction,
} from "./gemini";

function config() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !key) {
    throw new Error("Supabase is not configured");
  }

  return { url, key };
}

function headers(key: string) {
  return {
    apikey: key,
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
  };
}

export async function findCachedFood(
  sha256: string
): Promise<FoodVisionExtraction | null> {
  const { url, key } = config();

  const response = await fetch(
    `${url}/rest/v1/food_vision_cache?exact_sha256=eq.${encodeURIComponent(sha256)}&select=extraction&limit=1`,
    {
      headers: headers(key),
      cache: "no-store",
    }
  );

  if (!response.ok) {
    throw new Error(
      `Cache lookup failed: HTTP ${response.status}`
    );
  }

  const rows = await response.json();

  return rows[0]?.extraction ?? null;
}

export async function saveCachedFood(
  sha256: string,
  extraction: FoodVisionExtraction
): Promise<void> {
  const { url, key } = config();

  const response = await fetch(
    `${url}/rest/v1/food_vision_cache?on_conflict=exact_sha256`,
    {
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
    }
  );

  if (!response.ok) {
    throw new Error(
      `Cache write failed: HTTP ${response.status}`
    );
  }
}