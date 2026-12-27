export type SubscriptionTier = "free" | "basic" | "vip";

export interface QuotaSupabaseClient {
  rpc: (
    fn: string,
    args: Record<string, unknown>
  ) => Promise<{ data: unknown; error: { message: string } | null }>;
}

export async function reserveVisionScanQuota(
  supabase: QuotaSupabaseClient,
  userId: string,
  tier: SubscriptionTier
): Promise<{ allowed: boolean; remaining: number | null; windowEnd: string }> {
  const { data, error } = await supabase.rpc("consume_vision_quota", {
    p_user_id: userId,
    p_tier: tier,
  });

  if (error) {
    throw new Error(`Quota RPC failed: ${error.message}`);
  }

  const row = Array.isArray(data) ? data[0] : data;
  if (!row || typeof row !== "object") {
    throw new Error("Unexpected quota RPC response.");
  }

  const typed = row as {
    allowed: boolean;
    remaining: number | null;
    window_end: string;
  };
  return {
    allowed: Boolean(typed.allowed),
    remaining: typed.remaining,
    windowEnd: typed.window_end,
  };
}

export async function refundVisionScanQuota(
  supabase: QuotaSupabaseClient,
  userId: string
): Promise<void> {
  await supabase.rpc("refund_vision_quota", { p_user_id: userId });
}