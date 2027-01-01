"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { Session } from "@supabase/supabase-js";
import { FoodLogSummary } from "@/components/FoodLogSummary";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";

interface Measurement {
  id: string;
  measured_on: string;
  weight_kg: number;
  waist_cm: number;
  height_cm: number;
  exercise_minutes: number;
  notes: string | null;
}

function todayLocal(): string {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offset)
    .toISOString()
    .slice(0, 10);
}

function ratio(item: Measurement): number {
  return Number(
    (Number(item.waist_cm) / Number(item.height_cm)).toFixed(3)
  );
}

export default function ProgressPage() {
  const [session, setSession] = useState<Session | null>(null);
  const [measurements, setMeasurements] = useState<Measurement[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [measuredOn, setMeasuredOn] = useState(todayLocal());
  const [weight, setWeight] = useState("");
  const [waist, setWaist] = useState("");
  const [height, setHeight] = useState("");
  const [exercise, setExercise] = useState("0");
  const [notes, setNotes] = useState("");

  const loadMeasurements = useCallback(async (token: string) => {
    const response = await fetch("/api/measurements", {
      headers: {
        Authorization: `Bearer ${token}`,
      },
      cache: "no-store",
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "Unable to load progress.");
    }

    const rows = (data.measurements ?? []) as Measurement[];

    setMeasurements(rows);

    if (rows.length > 0) {
      setHeight(String(rows[0].height_cm));
    }
  }, []);

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    let mounted = true;

    async function initialise() {
      try {
        const { data } = await supabase.auth.getSession();

        if (!mounted) return;

        setSession(data.session);

        if (data.session) {
          await loadMeasurements(data.session.access_token);
        }
      } catch (err) {
        if (mounted) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load your progress."
          );
        }
      } finally {
        if (mounted) setLoading(false);
      }
    }

    void initialise();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;

      setSession(nextSession);

      if (nextSession) {
        void loadMeasurements(nextSession.access_token).catch((err) => {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load your progress."
          );
        });
      } else {
        setMeasurements([]);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [loadMeasurements]);

  const chronological = useMemo(
    () => [...measurements].reverse(),
    [measurements]
  );

  const latest = measurements[0] ?? null;
  const earliest = chronological[0] ?? null;

  const waistChange =
    latest && earliest && latest.id !== earliest.id
      ? Number(latest.waist_cm) - Number(earliest.waist_cm)
      : null;

  const weightChange =
    latest && earliest && latest.id !== earliest.id
      ? Number(latest.weight_kg) - Number(earliest.weight_kg)
      : null;

  const chartValues = useMemo(() => {
    const recent = chronological.slice(-8);
    if (recent.length === 0) return [];

    const values = recent.map((item) => Number(item.waist_cm));
    const min = Math.min(...values);
    const max = Math.max(...values);
    const range = Math.max(max - min, 2);

    return recent.map((item) => ({
      ...item,
      barHeight: 24 + ((Number(item.waist_cm) - min) / range) * 76,
    }));
  }, [chronological]);

  async function saveMeasurement(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!session || saving) return;

    setSaving(true);
    setError("");
    setSuccess("");

    try {
      const response = await fetch("/api/measurements", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${session.access_token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          measured_on: measuredOn,
          weight_kg: Number(weight),
          waist_cm: Number(waist),
          height_cm: Number(height),
          exercise_minutes: Number(exercise),
          notes,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Unable to save measurement.");
      }

      await loadMeasurements(session.access_token);

      setSuccess("Your measurement has been saved.");
      setNotes("");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to save measurement."
      );
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-12">
        Loading your progress...
      </main>
    );
  }

  if (!session) {
    return (
      <main className="mx-auto w-full max-w-xl flex-1 px-4 py-12">
        <section className="rounded-2xl border border-slate-200 bg-white p-7">
          <h1 className="text-2xl font-bold">Your Progress</h1>
          <p className="mt-3 text-sm text-slate-600">
            Sign in to save measurements and track your progress over time.
          </p>
          <Link
            href="/login?next=/progress"
            className="mt-6 inline-block rounded-xl bg-emerald-600 px-5 py-3 font-semibold text-white"
          >
            Sign in
          </Link>
        </section>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-4xl flex-1 space-y-8 px-4 py-10">
      <header>
        <p className="text-sm font-semibold text-emerald-700">
          YOUR HEALTH JOURNEY
        </p>
        <h1 className="mt-2 text-3xl font-bold text-slate-900">
          Your Progress
        </h1>
        <p className="mt-3 max-w-2xl text-slate-600">
          Track your food score, waist, weight and activity. Look for
          consistent changes over time rather than day-to-day fluctuations.
        </p>
      </header>

      {error && (
        <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">
          {error}
        </p>
      )}

      {success && (
        <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">
          {success}
        </p>
      )}

      {latest && (
        <section className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <p className="text-sm text-slate-500">Latest waist</p>
            <p className="mt-2 text-3xl font-bold">
              {Number(latest.waist_cm).toFixed(1)}
              <span className="ml-1 text-base font-medium">cm</span>
            </p>
            {waistChange !== null && (
              <p className="mt-2 text-sm text-slate-600">
                {waistChange > 0 ? "+" : ""}
                {waistChange.toFixed(1)} cm since first entry
              </p>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <p className="text-sm text-slate-500">Latest weight</p>
            <p className="mt-2 text-3xl font-bold">
              {Number(latest.weight_kg).toFixed(1)}
              <span className="ml-1 text-base font-medium">kg</span>
            </p>
            {weightChange !== null && (
              <p className="mt-2 text-sm text-slate-600">
                {weightChange > 0 ? "+" : ""}
                {weightChange.toFixed(1)} kg since first entry
              </p>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <p className="text-sm text-slate-500">Waist-to-height ratio</p>
            <p className="mt-2 text-3xl font-bold">
              {ratio(latest).toFixed(2)}
            </p>
            <p className="mt-2 text-sm text-slate-600">
              General target: below 0.50
            </p>
          </div>
        </section>
      )}

      <FoodLogSummary accessToken={session.access_token} />

      <section className="rounded-2xl border border-slate-200 bg-white p-6">
        <h2 className="text-xl font-semibold">Record a measurement</h2>
        <p className="mt-1 text-sm text-slate-500">
          Use the same measuring method and similar conditions each time.
        </p>

        <form onSubmit={saveMeasurement} className="mt-5 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-medium">
              Date
              <input
                type="date"
                required
                value={measuredOn}
                onChange={(e) => setMeasuredOn(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2"
              />
            </label>

            <label className="block text-sm font-medium">
              Weight (kg)
              <input
                type="number"
                required
                min="20"
                max="500"
                step="0.1"
                value={weight}
                onChange={(e) => setWeight(e.target.value)}
                placeholder="e.g. 80.5"
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2"
              />
            </label>

            <label className="block text-sm font-medium">
              Waist circumference (cm)
              <input
                type="number"
                required
                min="30"
                max="250"
                step="0.5"
                value={waist}
                onChange={(e) => setWaist(e.target.value)}
                placeholder="e.g. 92"
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2"
              />
            </label>

            <label className="block text-sm font-medium">
              Height (cm)
              <input
                type="number"
                required
                min="80"
                max="250"
                step="0.5"
                value={height}
                onChange={(e) => setHeight(e.target.value)}
                placeholder="e.g. 175"
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2"
              />
            </label>

            <label className="block text-sm font-medium sm:col-span-2">
              Exercise today (minutes)
              <input
                type="number"
                min="0"
                max="1440"
                step="1"
                value={exercise}
                onChange={(e) => setExercise(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2"
              />
            </label>
          </div>

          <label className="block text-sm font-medium">
            Notes (optional)
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={500}
              rows={2}
              placeholder="Optional notes about your measurement or activity"
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2"
            />
          </label>

          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-xl bg-emerald-600 px-5 py-3 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {saving ? "Saving..." : "Save measurement"}
          </button>
        </form>
      </section>

      {measurements.length > 0 && (
        <>
          <section className="rounded-2xl border border-slate-200 bg-white p-6">
            <h2 className="text-xl font-semibold">Waist trend</h2>
            <p className="mt-1 text-sm text-slate-500">
              Your most recent measurements, in chronological order.
            </p>

            <div className="mt-6 flex h-44 items-end gap-3 overflow-x-auto pb-2">
              {chartValues.map((item) => (
                <div
                  key={item.id}
                  className="flex min-w-12 flex-1 flex-col items-center justify-end gap-2"
                >
                  <span className="text-xs font-semibold text-slate-700">
                    {Number(item.waist_cm).toFixed(1)}
                  </span>
                  <div
                    className="w-full max-w-12 rounded-t-lg bg-emerald-500"
                    style={{ height: `${item.barHeight}%` }}
                    title={`${item.waist_cm} cm`}
                  />
                  <span className="text-center text-[10px] text-slate-500">
                    {new Date(`${item.measured_on}T00:00:00`).toLocaleDateString(
                      undefined,
                      { day: "numeric", month: "short" }
                    )}
                  </span>
                </div>
              ))}
            </div>
            <p className="mt-2 text-xs text-slate-500">
              Each bar represents a waist measurement in centimetres.
            </p>
          </section>

          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 p-5">
              <h2 className="text-xl font-semibold">Measurement history</h2>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Waist</th>
                    <th className="px-4 py-3">Weight</th>
                    <th className="px-4 py-3">Ratio</th>
                    <th className="px-4 py-3">Exercise</th>
                  </tr>
                </thead>
                <tbody>
                  {measurements.map((item) => (
                    <tr key={item.id} className="border-t border-slate-100">
                      <td className="whitespace-nowrap px-4 py-3">
                        {new Date(`${item.measured_on}T00:00:00`).toLocaleDateString()}
                      </td>
                      <td className="px-4 py-3">
                        {Number(item.waist_cm).toFixed(1)} cm
                      </td>
                      <td className="px-4 py-3">
                        {Number(item.weight_kg).toFixed(1)} kg
                      </td>
                      <td className="px-4 py-3">
                        {ratio(item).toFixed(2)}
                      </td>
                      <td className="px-4 py-3">
                        {item.exercise_minutes} min
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {measurements.length === 0 && (
        <section className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
          <p className="text-lg font-semibold">Your progress starts here</p>
          <p className="mt-2 text-sm text-slate-600">
            Save your first measurement above. Your trend chart and history
            will appear here as you add more entries.
          </p>
        </section>
      )}

      <section className="rounded-2xl bg-slate-100 p-5">
        <h2 className="font-semibold">How to measure consistently</h2>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-slate-600">
          <li>Measure around the midpoint between your lowest rib and the top of your hip bone.</li>
          <li>Measure after a normal breath out, keeping the tape level and snug without compressing your skin.</li>
          <li>Try to measure at a similar time and under similar conditions each time.</li>
          <li>Weekly or fortnightly measurements are generally more useful than reacting to daily changes.</li>
        </ul>
        <p className="mt-3 text-xs text-slate-500">
          Waist and weight are useful progress indicators, not direct measurements
          of visceral fat. This dashboard is not a medical diagnosis.
        </p>
      </section>
    </main>
  );
}