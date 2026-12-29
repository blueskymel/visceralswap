import type { SubscriptionTier } from "./quota";

/**
 * Resolve the authenticated user's subscription tier from Supabase.
 *
 * The user ID must come from server-side authentication, never from
 * a client-supplied request field. The service-role key remains
 * server-only and must not use a NEXT_PUBLIC_ environment variable.
 */
export async function getSubscriptionTier(
  userId: string
): Promise<SubscriptionTier> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) {
    throw new Error("Supabase subscription configuration missing");
  }

  const endpoint = new URL(
    `${url.replace(/\/$/, "")}/rest/v1/profiles`
  );

  endpoint.searchParams.set("id", `eq.${userId}`);
  endpoint.searchParams.set("select", "tier");
  endpoint.searchParams.set("limit", "1");

  const response = await fetch(endpoint.toString(), {
    method: "GET",
    headers: {
      apikey: key,
      ...(key.startsWith("eyJ")
        ? { Authorization: `Bearer ${key}` }
        : {}),
    },
    cache: "no-store",
  });

if (!response.ok) {
  const errorBody = await response.text();

  console.error("[SUBSCRIPTION] Supabase lookup failed", {
    status: response.status,
    statusText: response.statusText,
    body: errorBody.slice(0, 1000),
  });

  throw new Error(
    `Subscription lookup failed: HTTP ${response.status}`
  );
}

  const rows = (await response.json()) as Array<{
    tier?: string;
  }>;

  const tier = rows[0]?.tier;

  if (tier === "vip" || tier === "basic" || tier === "free") {
    return tier;
  }

  // A missing profile or unrecognised tier receives the free tier.
  return "free";
}