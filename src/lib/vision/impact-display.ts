export interface ImpactDisplay {
  label: string;
  color: string;
  className: string;
  stroke: string;
  textClass: string;
}

export function getImpactDisplay(score: number): ImpactDisplay {
  if (!Number.isFinite(score)) {
    return {
      label: "Score unavailable",
      color: "gray",
      className: "bg-gray-100 text-gray-700",
      stroke: "#94a3b8",
      textClass: "text-slate-600",
    };
  }

  const value = Math.max(0, Math.min(100, score));

  if (value <= 34) {
    return {
      label: "Low estimated impact",
      color: "green",
      className: "bg-green-100 text-green-800",
      stroke: "#10b981",
      textClass: "text-emerald-700",
    };
  }

  if (value <= 64) {
    return {
      label: "Moderate estimated impact",
      color: "yellow",
      className: "bg-yellow-100 text-yellow-900",
      stroke: "#f59e0b",
      textClass: "text-amber-700",
    };
  }

  if (value <= 84) {
    return {
      label: "High estimated impact",
      color: "orange",
      className: "bg-orange-100 text-orange-900",
      stroke: "#f97316",
      textClass: "text-orange-700",
    };
  }

  return {
    label: "Very high estimated impact",
    color: "red",
    className: "bg-red-100 text-red-800",
    stroke: "#ef4444",
    textClass: "text-red-700",
  };
}
