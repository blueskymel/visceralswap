"use client";

import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";

import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import { FoodPhotoScanner } from "@/components/FoodPhotoScanner";

export function FoodScannerWithAuth() {
  const [session, setSession] = useState<Session | null>(
    null
  );

  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();

    let mounted = true;

    async function loadSession() {
      try {
        const {
          data,
          error,
        } = await supabase.auth.getSession();

        if (error) {
          console.error(
            "Failed to load Supabase session:",
            error.message
          );
        }

        if (mounted) {
          setSession(data.session);
          setLoading(false);
        }
      } catch (error) {
        console.error(
          "Supabase session initialization failed:",
          error
        );

        if (mounted) {
          setLoading(false);
        }
      }
    }

    void loadSession();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(
      (_event, newSession) => {
        if (mounted) {
          setSession(newSession);
          setLoading(false);
        }
      }
    );

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  if (loading) {
    return (
      <div className="mx-auto max-w-xl p-6 text-center">
        <p>Checking your session...</p>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="mx-auto max-w-xl p-6 text-center">
        <h2 className="mb-3 text-xl font-semibold">
          Sign in required
        </h2>

        <p className="text-sm text-gray-600">
          Please sign in to analyse food photos.
        </p>

        <a
          href="/login"
          className="mt-4 inline-block rounded-lg bg-blue-600 px-5 py-3 text-white"
        >
          Sign in
        </a>
      </div>
    );
  }

  return (
    <FoodPhotoScanner
      accessToken={session.access_token}
    />
  );
}