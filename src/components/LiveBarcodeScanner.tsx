"use client";

import { useEffect, useRef, useState } from "react";

import { createProductReader } from "@/lib/barcode/detect";
import { normaliseProductCode } from "@/lib/barcode/gtin";

export function LiveBarcodeScanner({
  onDetected,
  onClose,
}: {
  onDetected: (barcode: string) => void;
  onClose: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const detectedRef = useRef(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let stop: (() => void) | null = null;
    let cancelled = false;

    async function start() {
      try {
        const { reader, upcEFormat } = await createProductReader();

        const controls = await reader.decodeFromConstraints(
          {
            audio: false,
            video: {
              facingMode: { ideal: "environment" },
              width: { ideal: 1280 },
              height: { ideal: 720 },
            },
          },
          videoRef.current!,
          (result) => {
            if (!result || detectedRef.current) return;

            const code = normaliseProductCode(
              result.getText(),
              result.getBarcodeFormat() === upcEFormat ? "upc_e" : undefined
            );

            if (code) {
              detectedRef.current = true;
              navigator.vibrate?.(80);
              controls.stop();
              onDetected(code);
            }
          }
        );

        if (cancelled) {
          controls.stop();
        } else {
          stop = () => controls.stop();
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error && err.name === "NotAllowedError"
              ? "Camera permission was denied. Allow camera access, or type the barcode number instead."
              : "Couldn't start the camera on this device. Try taking a photo or typing the barcode number."
          );
        }
      }
    }

    void start();

    return () => {
      cancelled = true;
      stop?.();
    };
  }, [onDetected]);

  return (
    <div className="mt-4 overflow-hidden rounded-xl border border-slate-200 bg-black">
      <div className="relative">
        <video
          ref={videoRef}
          className="aspect-video w-full object-cover"
          muted
          playsInline
        />
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="h-1/3 w-4/5 rounded-lg border-2 border-emerald-400 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 bg-slate-900 px-4 py-3 text-sm text-white">
        <span>{error || "Point the camera at the product barcode"}</span>
        <button
          type="button"
          onClick={onClose}
          className="shrink-0 rounded-lg bg-white/15 px-3 py-1.5 font-medium hover:bg-white/25"
        >
          Close
        </button>
      </div>
    </div>
  );
}
