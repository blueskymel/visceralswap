import { NextRequest, NextResponse } from "next/server";

import { validateFoodLog } from "@/lib/foodlog/validate";
import { SCORING_VERSION } from "@/lib/scoring/visceral";
import { authenticateScan } from "@/lib/vision/auth";

export const runtime = "nodejs";

const TABLE = "food_entries";

function getConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !key) {
    throw new Error("Supabase configuration missing");
  }

  return { url: url.replace(/\/$/, ""), key };
}

// Requests run as the signed-in user so row level security applies.
async function authorise(req: NextRequest) {
  const authorization = req.headers.get("authorization");
  const token = authorization?.match(/^Bearer (.+)$/i)?.[1];
  const userId = await authenticateScan(authorization);

  if (!token || !userId) return null;

  const { url, key } = getConfig();

  return {
    userId,
    url,
    headers: {
      apikey: key,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
  };
}

function unauthorised() {
  return NextResponse.json(
    { error: "Authentication required" },
    { status: 401 }
  );
}

export async function GET(req: NextRequest) {
  try {
    const auth = await authorise(req);
    if (!auth) return unauthorised();

    const days = Math.min(
      90,
      Math.max(1, Number(req.nextUrl.searchParams.get("days")) || 30)
    );
    const since = new Date(Date.now() - days * 86400000).toISOString();

    const endpoint = new URL(`${auth.url}/rest/v1/${TABLE}`);
    endpoint.searchParams.set(
      "select",
      "id,logged_at,food_name,source,visceral_score,kcal:raw_snapshot->kcal"
    );
    endpoint.searchParams.set("logged_at", `gte.${since}`);
    endpoint.searchParams.set("order", "logged_at.desc");
    endpoint.searchParams.set("limit", "1000");

    const response = await fetch(endpoint.toString(), {
      headers: auth.headers,
      cache: "no-store",
    });

    if (!response.ok) {
      console.error("[FOOD LOG] Read failed", {
        status: response.status,
        message: (await response.text()).slice(0, 500),
      });

      return NextResponse.json(
        { error: "Unable to load your food log" },
        { status: 503 }
      );
    }

    return NextResponse.json({ entries: await response.json() });
  } catch (error) {
    console.error("[FOOD LOG] GET failed", error);

    return NextResponse.json(
      { error: "Unable to load your food log" },
      { status: 503 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await authorise(req);
    if (!auth) return unauthorised();

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
    }

    const result = validateFoodLog(body);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }

    const entry = result.value;

    const response = await fetch(`${auth.url}/rest/v1/${TABLE}`, {
      method: "POST",
      headers: {
        ...auth.headers,
        Prefer: "return=representation",
      },
      body: JSON.stringify({
        user_id: auth.userId,
        food_name: entry.name,
        source: entry.source,
        portion_grams: entry.portion_g,
        visceral_score: entry.impact.score,
        scoring_version: SCORING_VERSION,
        raw_snapshot: {
          kcal: entry.kcal,
          barcode: entry.barcode,
          foods: entry.foods,
          tier: entry.impact.tier,
          flags: entry.impact.flags,
          drivers: entry.impact.drivers,
        },
      }),
      cache: "no-store",
    });

    if (!response.ok) {
      console.error("[FOOD LOG] Save failed", {
        status: response.status,
        message: (await response.text()).slice(0, 500),
      });

      return NextResponse.json(
        { error: "Unable to save to your food log" },
        { status: 503 }
      );
    }

    const rows = (await response.json()) as Array<{ id: string }>;

    return NextResponse.json({
      id: rows[0]?.id,
      score: entry.impact.score,
    });
  } catch (error) {
    console.error("[FOOD LOG] POST failed", error);

    return NextResponse.json(
      { error: "Unable to save to your food log" },
      { status: 503 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const auth = await authorise(req);
    if (!auth) return unauthorised();

    const id = req.nextUrl.searchParams.get("id") ?? "";

    if (!/^[0-9a-f-]{36}$/i.test(id)) {
      return NextResponse.json({ error: "Invalid entry id" }, { status: 400 });
    }

    const endpoint = new URL(`${auth.url}/rest/v1/${TABLE}`);
    endpoint.searchParams.set("id", `eq.${id}`);

    const response = await fetch(endpoint.toString(), {
      method: "DELETE",
      headers: auth.headers,
      cache: "no-store",
    });

    if (!response.ok) {
      return NextResponse.json(
        { error: "Unable to delete this entry" },
        { status: 503 }
      );
    }

    return NextResponse.json({ deleted: true });
  } catch (error) {
    console.error("[FOOD LOG] DELETE failed", error);

    return NextResponse.json(
      { error: "Unable to delete this entry" },
      { status: 503 }
    );
  }
}
