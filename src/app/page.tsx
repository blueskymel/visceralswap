import { WaistCalculator } from "@/components/WaistCalculator";

const SCORE_BANDS = [
  { label: "0–34 Low", dot: "bg-[#10b981]", note: "Whole foods, unsweetened drinks" },
  { label: "35–64 Moderate", dot: "bg-[#f59e0b]", note: "Watch portion & added sugar" },
  { label: "65–84 High", dot: "bg-[#f97316]", note: "Liquid fructose / refined spike" },
  { label: "85–100 Severe", dot: "bg-[#ef4444]", note: "Alcohol lock / heavy load" },
];

export default function HomePage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-4 py-10">
      <header className="space-y-3">
        <p className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">
          VisceralSwap PWA • Deterministic Scoring First
        </p>
        <h1 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
          Score meals and drinks by visceral fat impact—before you log.
        </h1>
        <p className="text-base text-slate-600">
          Free barcode lookups, instant waist-to-height checks, and cache-first
          photo scans designed for low-cost daily tracking.
        </p>
      </header>

      <WaistCalculator />

      <section className="rounded-2xl border border-slate-200 bg-white p-6">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
          Visceral Impact Scale
        </h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {SCORE_BANDS.map((band) => (
            <div
              key={band.label}
              className="flex items-center gap-3 rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5"
            >
              <span className={`h-3 w-3 shrink-0 rounded-full ${band.dot}`} />
              <div>
                <div className="text-sm font-semibold text-slate-900">
                  {band.label}
                </div>
                <div className="text-xs text-slate-600">{band.note}</div>
              </div>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}