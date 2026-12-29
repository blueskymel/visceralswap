import { NextRequest, NextResponse } from "next/server";
import { authenticateScan } from "@/lib/vision/auth";

export const runtime = "nodejs";

const TABLE = "health_measurements";

function getConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !key) {
    throw new Error("Supabase configuration missing");
  }

  return {
    url: url.replace(/\/$/, ""),
    key,
  };
}

function getHeaders(token: string) {
  const { key } = getConfig();

  return {
    apikey: key,
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  };
}

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const date = new Date(`${value}T00:00:00.000Z`);

  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  );
}

export async function GET(req: NextRequest) {
  try {
    const token = req.headers
      .get("authorization")
      ?.match(/^Bearer (.+)$/i)?.[1];

    const userId = await authenticateScan(
      req.headers.get("authorization")
    );

    if (!token || !userId) {
      return NextResponse.json(
        { error: "Authentication required" },
        { status: 401 }
      );
    }

    const { url } = getConfig();

    const endpoint = new URL(`${url}/rest/v1/${TABLE}`);

    endpoint.searchParams.set(
      "select",
      "id,measured_on,weight_kg,waist_cm,height_cm,exercise_minutes,notes"
    );

    endpoint.searchParams.set("order", "measured_on.desc");
    endpoint.searchParams.set("limit", "365");

    const response = await fetch(endpoint.toString(), {
      headers: getHeaders(token),
      cache: "no-store",
    });

    if (!response.ok) {
      const message = await response.text();

      console.error("[MEASUREMENTS] Read failed", {
        status: response.status,
        message: message.slice(0, 500),
      });

      return NextResponse.json(
        { error: "Unable to load measurements" },
        { status: 503 }
      );
    }

    const measurements = await response.json();

    return NextResponse.json({ measurements });
  } catch (error) {
    console.error("[MEASUREMENTS] GET failed", error);

    return NextResponse.json(
      { error: "Unable to load measurements" },
      { status: 503 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const token = req.headers
      .get("authorization")
      ?.match(/^Bearer (.+)$/i)?.[1];

    const userId = await authenticateScan(
      req.headers.get("authorization")
    );

    if (!token || !userId) {
      return NextResponse.json(
        { error: "Authentication required" },
        { status: 401 }
      );
    }

    const body = await req.json();

    const measuredOn =
      typeof body.measured_on === "string"
        ? body.measured_on
        : "";

    const weight = Number(body.weight_kg);
    const waist = Number(body.waist_cm);
    const height = Number(body.height_cm);
    const exercise = Number(body.exercise_minutes ?? 0);

    if (!validDate(measuredOn)) {
      return NextResponse.json(
        { error: "Please provide a valid measurement date." },
        { status: 400 }
      );
    }

    if (
      !Number.isFinite(weight) ||
      weight < 20 ||
      weight > 500
    ) {
      return NextResponse.json(
        { error: "Weight must be between 20 and 500 kg." },
        { status: 400 }
      );
    }

    if (
      !Number.isFinite(waist) ||
      waist < 30 ||
      waist > 250
    ) {
      return NextResponse.json(
        { error: "Waist must be between 30 and 250 cm." },
        { status: 400 }
      );
    }

    if (
      !Number.isFinite(height) ||
      height < 80 ||
      height > 250
    ) {
      return NextResponse.json(
        { error: "Height must be between 80 and 250 cm." },
        { status: 400 }
      );
    }

    if (
      !Number.isInteger(exercise) ||
      exercise < 0 ||
      exercise > 1440
    ) {
      return NextResponse.json(
        { error: "Exercise minutes must be between 0 and 1440." },
        { status: 400 }
      );
    }

    const notes =
      typeof body.notes === "string"
        ? body.notes.trim().slice(0, 500)
        : "";

    const { url } = getConfig();

    const endpoint = new URL(`${url}/rest/v1/${TABLE}`);

    endpoint.searchParams.set(
      "on_conflict",
      "user_id,measured_on"
    );

    const response = await fetch(endpoint.toString(), {
      method: "POST",
      headers: {
        ...getHeaders(token),
        Prefer: "resolution=merge-duplicates,return=representation",
      },
      body: JSON.stringify({
        user_id: userId,
        measured_on: measuredOn,
        weight_kg: weight,
        waist_cm: waist,
        height_cm: height,
        exercise_minutes: exercise,
        notes: notes || null,
      }),
      cache: "no-store",
    });

    if (!response.ok) {
      const message = await response.text();

      console.error("[MEASUREMENTS] Save failed", {
        status: response.status,
        message: message.slice(0, 500),
      });

      return NextResponse.json(
        { error: "Unable to save measurement" },
        { status: 503 }
      );
    }

    const rows = await response.json();

    return NextResponse.json({
      measurement: rows[0],
    });
  } catch (error) {
    console.error("[MEASUREMENTS] POST failed", error);

    return NextResponse.json(
      { error: "Unable to save measurement" },
      { status: 503 }
    );
  }
}