/** GS1 check-digit validation for EAN-8, UPC-A, EAN-13 and GTIN-14. */
export function hasValidCheckDigit(code: string): boolean {
  if (!/^\d{8}$|^\d{12,14}$/.test(code)) return false;

  const digits = code.split("").map(Number);
  const check = digits.pop()!;

  const sum = digits
    .reverse()
    .reduce((total, digit, index) => total + digit * (index % 2 === 0 ? 3 : 1), 0);

  return (10 - (sum % 10)) % 10 === check;
}

/** Expand an 8-digit UPC-E code to its 12-digit UPC-A form. */
export function upcEToUpcA(code: string): string | null {
  if (!/^[01]\d{7}$/.test(code)) return null;

  const [system, d1, d2, d3, d4, d5, d6, check] = code.split("");
  let body: string;

  switch (d6) {
    case "0":
    case "1":
    case "2":
      body = `${d1}${d2}${d6}0000${d3}${d4}${d5}`;
      break;
    case "3":
      body = `${d1}${d2}${d3}00000${d4}${d5}`;
      break;
    case "4":
      body = `${d1}${d2}${d3}${d4}00000${d5}`;
      break;
    default:
      body = `${d1}${d2}${d3}${d4}${d5}0000${d6}`;
  }

  return `${system}${body}${check}`;
}

/** Normalise a decoded barcode to a code Open Food Facts can look up. */
export function normaliseProductCode(
  raw: string,
  format?: string
): string | null {
  const code = raw.replace(/\s+/g, "");

  if (format && /upc[_-]?e/i.test(format)) {
    return upcEToUpcA(code) ?? code;
  }

  return /^\d{8,14}$/.test(code) ? code : null;
}
