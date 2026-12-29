import type {
  QuotaSupabaseClient,
} from "@/lib/billing/quota";

// ---------------------------------------------------------
// Supabase configuration
// ---------------------------------------------------------

function config() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;

  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) {
    throw new Error(
      "Supabase quota configuration missing"
    );
  }

  return {
    url: url.replace(/\/$/, ""),
    key,
  };
}

// ---------------------------------------------------------
// Supabase RPC error
// ---------------------------------------------------------

interface SupabaseRpcError {
  code?: string;
  message?: string;
  details?: string | null;
  hint?: string | null;
}

// ---------------------------------------------------------
// Create quota client
// ---------------------------------------------------------

export function createQuotaClient(): QuotaSupabaseClient {
  const { url, key } = config();

  return {
    async rpc(fn, args) {
      if (
        fn !== "consume_vision_quota" &&
        fn !== "refund_vision_quota"
      ) {
        return {
          data: null,
          error: {
            message: "Unsupported quota operation",
          },
        };
      }

      try {
        const response = await fetch(
          `${url}/rest/v1/rpc/${fn}`,
          {
            method: "POST",

            headers: {
              apikey: key,

              // Legacy service-role JWT authentication
              ...(key.startsWith("eyJ")
                ? {
                    Authorization: `Bearer ${key}`,
                  }
                : {}),

              "Content-Type": "application/json",
            },

            body: JSON.stringify(args),

            cache: "no-store",
          }
        );

        if (!response.ok) {
          let rpcError: SupabaseRpcError = {};

          try {
            rpcError =
              (await response.json()) as SupabaseRpcError;
          } catch {
            rpcError = {
              message: "Unable to parse RPC error response",
            };
          }

          console.error("[QUOTA] RPC failed", {
            operation: fn,
            status: response.status,
            code: rpcError.code,
            message: rpcError.message,
            details: rpcError.details,
            hint: rpcError.hint,
          });

          return {
            data: null,
            error: {
              message:
                `Quota RPC HTTP ${response.status}` +
                (rpcError.code
                  ? ` (${rpcError.code})`
                  : ""),
            },
          };
        }

        const data: unknown = await response.json();

        return {
          data,
          error: null,
        };
      } catch (error) {
        console.error(
          "[QUOTA] RPC request failed",
          error instanceof Error
            ? error.message
            : "Unknown error"
        );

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