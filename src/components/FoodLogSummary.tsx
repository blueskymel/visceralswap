"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";

import {
  averageOf,
  dailySummaries,
  frequentHighImpact,
  localDateKey,
} from "@/lib/foodlog/summary";
import type { FoodLogEntry } from "@/lib/foodlog/summary";
import { getImpactDisplay } from "@/lib/vision/impact-display";

function ScoreBadge({ score }: { score: number | null }) {
  if (score === null) return <span className="text-3xl font-bold text-slate-300">–</span>;
  const display = getImpactDisplay(score);
  return <span className={`text-3xl font-bold ${display.textClass}`}>{score}</span>;
}

export function FoodLogSummary({ accessToken }: { accessToken: string }) {
  const [entries, setEntries] = useState<FoodLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const response = await fetch("/api/food-log?days=28", {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Unable to load your food log.");
    return (data.entries ?? []) as FoodLogEntry[];
  }, [accessToken]);

  useEffect(() => {
    let active = true;

    load()
      .then((rows) => {
        if (active) setEntries(rows);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Unable to load your food log.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [load]);

  async function remove(id: string) {
    const previous = entries;
    setEntries((current) => current.filter((entry) => entry.id !== id));

    const response = await fetch(`/api/food-log?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    if (!response.ok) {
      setEntries(previous);
      setError("Couldn't delete that entry. Please try again.");
    }
  }

  const days = dailySummaries(entries, 28);
  const chartDays = days.slice(-14);
  const thisWeek = averageOf(days.slice(-7));
  const lastWeek = averageOf(days.slice(-14, -7));
  const today = days[days.length - 1];
  const change = thisWeek !== null && lastWeek !== null ? thisWeek - lastWeek : null;

  const fortnightStart = chartDays[0]?.date ?? "";
  const toSwap = frequentHighImpact(
    entries.filter((entry) => localDateKey(new Date(entry.logged_at)) >= fortnightStart)
  );

  if (loading) {
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
        Loading your food log…
      </section>
    );
  }

  return (
    <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">Food score</h2>
          <p className="mt-1 text-sm text-slate-500">
            Average Visceral Impact Score of what you log. Lower is better.
          </p>
        </div>
        <Link
          href="/scan"
          className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
        >
          📷 Scan food
        </Link>
      </div>

      {error && (
        <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">
          {error}
        </p>
      )}

      {entries.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center">
          <p className="font-semibold">No food logged yet</p>
          <p className="mt-1 text-sm text-slate-600">
            Scan a meal or product and tap <strong>Add to my food log</strong> to start tracking your food score.
          </p>
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-xl bg-slate-50 p-4">
              <p className="text-sm text-slate-500">Today</p>
              <ScoreBadge score={today?.average ?? null} />
              <p className="text-xs text-slate-500">
                {today?.count ?? 0} {today?.count === 1 ? "item" : "items"} logged
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-4">
              <p className="text-sm text-slate-500">Last 7 days</p>
              <ScoreBadge score={thisWeek} />
              {thisWeek !== null && (
                <p className="text-xs text-slate-500">{getImpactDisplay(thisWeek).label}</p>
              )}
            </div>
            <div className="rounded-xl bg-slate-50 p-4">
              <p className="text-sm text-slate-500">vs previous 7 days</p>
              {change === null ? (
                <p className="mt-1 text-sm text-slate-500">Keep logging to see your trend.</p>
              ) : (
                <>
                  <span
                    className={`text-3xl font-bold ${
                      change < 0 ? "text-emerald-700" : change > 0 ? "text-orange-700" : "text-slate-700"
                    }`}
                  >
                    {change < 0 ? "↓" : change > 0 ? "↑" : "→"} {Math.abs(change)}
                  </span>
                  <p className="text-xs text-slate-500">
                    {change < 0 ? "Improving — nice work!" : change > 0 ? "Higher than last week" : "Holding steady"}
                  </p>
                </>
              )}
            </div>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-slate-800">Daily average, last 14 days</h3>
            <div className="mt-3 flex h-36 items-end gap-1.5">
              {chartDays.map((day) => (
                <div key={day.date} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                  {day.average !== null ? (
                    <>
                      <span className="text-[10px] font-semibold text-slate-600">{day.average}</span>
                      <div
                        className="w-full max-w-8 rounded-t"
                        style={{
                          height: `${Math.max(4, day.average * 0.8)}%`,
                          backgroundColor: getImpactDisplay(day.average).stroke,
                        }}
                        title={`${day.average} average from ${day.count} items`}
                      />
                    </>
                  ) : (
                    <div className="h-1 w-full max-w-8 rounded bg-slate-200" title="Nothing logged" />
                  )}
                </div>
              ))}
            </div>
            <div className="mt-1 flex gap-1.5">
              {chartDays.map((day, index) => (
                <span key={day.date} className="flex-1 text-center text-[10px] text-slate-500">
                  {index % 2 === 1 || index === chartDays.length - 1
                    ? new Date(`${day.date}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short" })
                    : ""}
                </span>
              ))}
            </div>
          </div>

          {toSwap.length > 0 && (
            <div className="rounded-xl bg-orange-50 p-4">
              <h3 className="text-sm font-semibold text-orange-900">Biggest opportunities to swap</h3>
              <p className="text-xs text-orange-800">High-impact foods you&apos;ve logged most in the last 14 days.</p>
              <ul className="mt-2 space-y-1 text-sm text-slate-800">
                {toSwap.map((food) => (
                  <li key={food.name} className="flex justify-between gap-3">
                    <span className="truncate">{food.name}</span>
                    <span className="shrink-0 text-slate-600">
                      {food.count}× · avg {food.score}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div>
            <h3 className="text-sm font-semibold text-slate-800">Recent entries</h3>
            <ul className="mt-2 divide-y divide-slate-100">
              {entries.slice(0, 10).map((entry) => (
                <li key={entry.id} className="flex items-center gap-3 py-2.5 text-sm">
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-1 font-bold ${getImpactDisplay(entry.visceral_score).className}`}
                  >
                    {entry.visceral_score}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium text-slate-900">{entry.food_name}</span>
                    <span className="text-xs text-slate-500">
                      {new Date(entry.logged_at).toLocaleString(undefined, {
                        weekday: "short",
                        hour: "numeric",
                        minute: "2-digit",
                      })}
                      {entry.kcal !== null ? ` · ${Math.round(entry.kcal)} kcal` : ""}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => void remove(entry.id)}
                    className="shrink-0 rounded-lg px-2 py-1 text-xs text-slate-500 hover:bg-red-50 hover:text-red-700"
                    aria-label={`Delete ${entry.food_name}`}
                  >
                    Delete
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
    </section>
  );
}
