"use client";

import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";

import { supabase } from "@/lib/supabase/browser";
import { FoodPhotoScanner } from "@/components/FoodPhotoScanner";

export function FoodScannerWithAuth() {
  const [session, setSession] =
    useState<Session | null>(null);

  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);

  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    supabase.auth.getSession().then(({ data }) => {
      if (active) {
        setSession(data.session);
        setLoading(false);
      }
    }).catch(() => {
      if (active) {
        setError("Unable to restore your session.");
        setLoading(false);
      }
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(
      (_event, newSession) => {
        if (active) {
          setSession(newSession);
          setLoading(false);
        }
      }
    );

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  async function signIn(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    const address = email.trim();

    if (!address) return;

    setSending(true);
    setError("");
    setMessage("");

    try {
      const { error: authError } =
        await supabase.auth.signInWithOtp({
          email: address,
          options: {
            emailRedirectTo:
              window.location.origin,
          },
        });

      if (authError) {
        throw authError;
      }

      setMessage(
        "Check your email for your sign-in link."
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to send sign-in link."
      );
    } finally {
      setSending(false);
    }
  }

  async function signOut() {
    const { error: authError } =
      await supabase.auth.signOut();

    if (authError) {
      setError(authError.message);
      return;
    }

    setSession(null);
    setMessage("");
    setError("");
  }

  if (loading) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
        Checking your session...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {session ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
            <div>
              <p className="text-sm font-semibold text-emerald-900">
                Signed in
              </p>

              <p className="text-sm text-emerald-800">
                {session.user.email}
              </p>
            </div>

            <button
              type="button"
              onClick={signOut}
              className="rounded-lg border border-emerald-300 bg-white px-4 py-2 text-sm font-medium text-emerald-900 hover:bg-emerald-100"
            >
              Sign out
            </button>
          </div>

          <FoodPhotoScanner
            accessToken={session.access_token}
          />
        </>
      ) : (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-xl font-semibold text-slate-900">
            Sign in to Scan Food
          </h2>

          <p className="mt-2 text-sm text-slate-600">
            Enter your email to receive a secure
            sign-in link. No password required.
          </p>

          <form
            onSubmit={signIn}
            className="mt-5 space-y-4"
          >
            <label className="block text-sm font-medium text-slate-700">
              Email address

              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(event) =>
                  setEmail(event.target.value)
                }
                placeholder="you@example.com"
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-3 text-slate-900 focus:border-emerald-600 focus:outline-none"
              />
            </label>

            <button
              type="submit"
              disabled={sending}
              className="w-full rounded-xl bg-emerald-600 px-5 py-3 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {sending
                ? "Sending link..."
                : "Email Me a Sign-in Link"}
            </button>
          </form>

          <p className="mt-4 text-xs text-slate-500">
            Signing in enables your free food-photo
            scanning allowance.
          </p>
        </section>
      )}

      {message && (
        <p
          role="status"
          className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800"
        >
          {message}
        </p>
      )}

      {error && (
        <p
          role="alert"
          className="rounded-xl bg-red-50 p-3 text-sm text-red-800"
        >
          {error}
        </p>
      )}
    </div>
  );
}