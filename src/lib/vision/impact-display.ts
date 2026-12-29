export function getImpactDisplay(score: number) {
  if (!Number.isFinite(score)) {
    return {
      label: "Score unavailable",
      color: "gray",
      className: "bg-gray-100 text-gray-700",
    };
  }

  const value = Math.max(0, Math.min(100, score));

  if (value <= 34) {
    return {
      label: "Low estimated impact",
      color: "green",
      className: "bg-green-100 text-green-800",
    };
  }

  if (value <= 64) {
    return {
      label: "Moderate estimated impact",
      color: "yellow",
      className: "bg-yellow-100 text-yellow-900",
    };
  }

  if (value <= 84) {
    return {
      label: "High estimated impact",
      color: "orange",
      className: "bg-orange-100 text-orange-900",
    };
  }

  return {
    label: "Very high estimated impact",
    color: "red",
    className: "bg-red-100 text-red-800",
  };
}