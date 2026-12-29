
import Link from "next/link";
import { WaistCalculator } from "@/components/WaistCalculator";

const SCORE_BANDS = [
  {
    label: "0–34 Low",
    dot: "bg-[#10b981]",
    note: "Whole foods, unsweetened drinks",
  },
  {
    label: "35–64 Moderate",
    dot: "bg-[#f59e0b]",
    note: "Watch portions and added sugar",
  },
  {
    label: "65–84 High",
    dot: "bg-[#f97316]",
    note: "Liquid fructose and refined spikes",
  },
  {
    label: "85–100 Severe",
    dot: "bg-[#ef4444]",
    note: "Higher estimated dietary impact",
  },
];

export default function HomePage() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-10 px-4 py-8 sm:py-12">

      <section className="overflow-hidden rounded-3xl bg-slate-900 px-6 py-10 text-white shadow-lg sm:px-10 sm:py-14">
        <div className="max-w-2xl">
          <p className="inline-flex rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1 text-xs font-semibold text-emerald-300">
            Understand your food choices
          </p>

          <h1 className="mt-5 text-3xl font-bold tracking-tight sm:text-5xl">
            Make better food choices, one scan at a time.
          </h1>

          <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-300">
            Photograph your meals, explore estimated nutritional
            impact and make more informed everyday decisions.
          </p>

          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Link
              href="/scan"
              className="inline-flex items-center justify-center rounded-xl bg-emerald-500 px-6 py-4 font-semibold text-white transition hover:bg-emerald-400"
            >
              📷 Scan Your Food
            </Link>

            <Link
              href="#waist-check"
              className="inline-flex items-center justify-center rounded-xl border border-slate-600 px-6 py-4 font-semibold text-white transition hover:bg-slate-800"
            >
              Check Waist-to-Height Ratio
            </Link>
          </div>

          <p className="mt-4 text-xs text-slate-400">
            Food scanning requires an account. Waist checks are free
            and require no sign-in.
          </p>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-3">
        <Link
          href="/scan"
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-emerald-400 hover:shadow-md"
        >
          <div className="text-2xl">📷</div>
          <h2 className="mt-3 font-semibold text-slate-900">
            Food Scanner
          </h2>
          <p className="mt-2 text-sm text-slate-600">
            Upload a food photo for AI-assisted identification and
            estimated nutritional impact.
          </p>
          <p className="mt-4 text-sm font-semibold text-emerald-700">
            Start scanning →
          </p>
        </Link>

        <Link
          href="#waist-check"
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-emerald-400 hover:shadow-md"
        >
          <div className="text-2xl">📏</div>
          <h2 className="mt-3 font-semibold text-slate-900">
            Waist Check
          </h2>
          <p className="mt-2 text-sm text-slate-600">
            Calculate your waist-to-height ratio and view general
            screening guidance.
          </p>
          <p className="mt-4 text-sm font-semibold text-emerald-700">
            Check your ratio →
          </p>
        </Link>

        <Link
          href="/account"
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-emerald-400 hover:shadow-md"
        >
          <div className="text-2xl">👤</div>
          <h2 className="mt-3 font-semibold text-slate-900">
            Your Account
          </h2>
          <p className="mt-2 text-sm text-slate-600">
            Access your account and manage your sign-in session.
          </p>
          <p className="mt-4 text-sm font-semibold text-emerald-700">
            View account →
          </p>
        </Link>
      </section>

      <section id="waist-check" className="scroll-mt-24">
        <WaistCalculator />
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-6">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
          Visceral Impact Scale
        </h2>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {SCORE_BANDS.map((band) => (
            <div
              key={band.label}
              className="flex items-center gap-3 rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-3"
            >
              <span className={`h-3 w-3 shrink-0 rounded-full ${band.dot}`} />
              <div>
                <div className="text-sm font-semibold text-slate-900">
                  {band.label}
                </div>
                <div className="text-xs text-slate-600">
                  {band.note}
                </div>
              </div>
            </div>
          ))}
        </div>

        <p className="mt-4 text-xs leading-relaxed text-slate-500">
          The impact score is an estimate based on available food
          information. It is not a direct measurement of visceral
          fat or a medical assessment.
        </p>
      </section>
    </main>
  );
}
