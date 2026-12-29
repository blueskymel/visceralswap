
import { FoodScannerWithAuth } from "@/components/FoodScannerWithAuth";

export default function ScanPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-slate-900">
          Scan Your Food
        </h1>

        <p className="mt-3 text-slate-600">
          Discover what&apos;s in your food with
          AI-assisted nutritional analysis.
        </p>
      </div>

      <FoodScannerWithAuth />
    </main>
  );
}
