import { getImpactDisplay } from "@/lib/vision/impact-display";

export const SCORE_BANDS = [
  { min: 0, max: 34, label: "0–34 Low", dot: "bg-[#10b981]", note: "Whole foods, unsweetened drinks" },
  { min: 35, max: 64, label: "35–64 Moderate", dot: "bg-[#f59e0b]", note: "Watch portions and added sugar" },
  { min: 65, max: 84, label: "65–84 High", dot: "bg-[#f97316]", note: "Liquid fructose and refined spikes" },
  { min: 85, max: 100, label: "85–100 Severe", dot: "bg-[#ef4444]", note: "Higher estimated dietary impact" },
];

/**
 * The Visceral Impact Scale legend. When a score is given, its band is
 * highlighted so the user can see where the food sits on the scale.
 */
export function ImpactScale({
  score,
  title = "Visceral Impact Scale",
}: {
  score?: number;
  title?: string;
}) {
  const active =
    score === undefined
      ? null
      : SCORE_BANDS.find((band) => Math.round(score) >= band.min && Math.round(score) <= band.max) ?? null;

  return (
    <div>
      <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">{title}</h2>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {SCORE_BANDS.map((band) => {
          const isActive = band === active;
          return (
            <div
              key={band.label}
              aria-current={isActive ? "true" : undefined}
              className={`flex items-center gap-3 rounded-xl border px-3.5 py-3 transition ${
                isActive
                  ? "border-transparent bg-white shadow-md ring-2"
                  : active
                    ? "border-slate-100 bg-slate-50 opacity-60"
                    : "border-slate-100 bg-slate-50"
              }`}
              style={isActive ? { ["--tw-ring-color" as string]: getImpactDisplay(score!).stroke } : undefined}
            >
              <span className={`h-3 w-3 shrink-0 rounded-full ${band.dot}`} />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-slate-900">{band.label}</div>
                <div className="text-xs text-slate-600">{band.note}</div>
              </div>
              {isActive && (
                <span
                  className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${getImpactDisplay(score!).className}`}
                >
                  {Math.round(score!)}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
