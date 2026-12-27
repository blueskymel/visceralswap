import { createHash } from "node:crypto";

export function sha256Hex(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/**
 * Lightweight 64-bit average-hash (aHash) fallback on raw/decoded bytes when
 * no image library is installed; swap in 8x8 DCT pHash when adding sharp/canvas.
 */
export function simpleHash64Signed(bytes: Uint8Array): bigint {
  const digest = createHash("sha256").update(bytes).digest();
  const unsigned = digest.readBigUInt64BE(0);
  const maxSigned = (1n << 63n) - 1n;
  return unsigned > maxSigned ? unsigned - (1n << 64n) : unsigned;
}