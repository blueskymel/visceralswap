import type { QuotaSupabaseClient } from "@/lib/billing/quota";

export function createQuotaClient(): QuotaSupabaseClient {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) {
    throw new Error("Supabase quota configuration missing");
  }

  return {
    async rpc(fn, args) {
      if (
        fn !== "consume_vision_quota" &&
        fn !== "refund_vision_quota"
      ) {
        return {
          data: null,
          error: { message: "Unsupported quota operation" },
        };
      }

      try {
        const response = await fetch(
          `${url}/rest/v1/rpc/${fn}`,
          {
            method: "POST",
            headers: {
              apikey: key,
              "Content-Type": "application/json",
            },
            body: JSON.stringify(args),
            cache: "no-store",
          }
        );

        if (!response.ok) {
          return {
            data: null,
            error: {
              message: `Quota RPC HTTP ${response.status}`,
            },
          };
        }

        const data: unknown = await response.json();

        return {
          data,
          error: null,
        };
      } catch {
        return {
          data: null,
          error: {
            message: "Quota service unavailable",
          },
        };
      }
    },
  };
}