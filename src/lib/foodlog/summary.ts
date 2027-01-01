export interface FoodLogEntry {
  id: string;
  logged_at: string;
  food_name: string;
  source: "photo" | "barcode";
  visceral_score: number;
  kcal: number | null;
}

export interface DaySummary {
  date: string; // YYYY-MM-DD in the user's local time
  average: number | null;
  count: number;
}

export function localDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** One summary per local day, oldest first, ending today. */
export function dailySummaries(
  entries: FoodLogEntry[],
  days: number,
  now: Date = new Date()
): DaySummary[] {
  const byDay = new Map<string, number[]>();

  for (const entry of entries) {
    const key = localDateKey(new Date(entry.logged_at));
    byDay.set(key, [...(byDay.get(key) ?? []), entry.visceral_score]);
  }

  return Array.from({ length: days }, (_, index) => {
    const date = new Date(now);
    date.setDate(now.getDate() - (days - 1 - index));
    const key = localDateKey(date);
    const scores = byDay.get(key) ?? [];

    return {
      date: key,
      count: scores.length,
      average: scores.length
        ? Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length)
        : null,
    };
  });
}

/** Average score across logged days in a range of summaries. */
export function averageOf(summaries: DaySummary[]): number | null {
  const scored = summaries.filter((day) => day.average !== null);
  if (scored.length === 0) return null;
  return Math.round(
    scored.reduce((sum, day) => sum + day.average!, 0) / scored.length
  );
}

/** The high-impact foods logged most often, to target for swaps. */
export function frequentHighImpact(
  entries: FoodLogEntry[],
  threshold = 65,
  limit = 3
): Array<{ name: string; count: number; score: number }> {
  const counts = new Map<string, { name: string; count: number; total: number }>();

  for (const entry of entries) {
    if (entry.visceral_score < threshold) continue;
    const key = entry.food_name.trim().toLowerCase();
    const current = counts.get(key) ?? { name: entry.food_name, count: 0, total: 0 };
    current.count += 1;
    current.total += entry.visceral_score;
    counts.set(key, current);
  }

  return Array.from(counts.values())
    .sort((a, b) => b.count - a.count || b.total - a.total)
    .slice(0, limit)
    .map(({ name, count, total }) => ({
      name,
      count,
      score: Math.round(total / count),
    }));
}
