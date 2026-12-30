
"use client";

import { useState } from "react";
import Link from "next/link";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const params = new URLSearchParams(
    typeof window !== "undefined" ? window.location.search : ""
  );

  const next = params.get("next") || "/scan";

  // Only allow local paths, not external URLs.
  const destination =
    next.startsWith("/") && !next.startsWith("//")
      ? next
      : "/scan";

  const isGroupInvitation =
    destination.startsWith("/groups") &&
    new URLSearchParams(destination.split("?")[1] || "").has("invite");

  async function sendMagicLink(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setMessage("");
    setError("");

    try {
      const supabase = getSupabaseBrowserClient();

      const { error: authError } = await supabase.auth.signInWithOtp({
        email: email.trim().toLowerCase(),
        options: {
          shouldCreateUser: true,
          emailRedirectTo: `${window.location.origin}${destination}`,
        },
      });

      if (authError) throw authError;

      setMessage(
        isGroupInvitation
          ? "Check your email. We've sent you a secure link to create your account or sign in. You'll return to your group invitation afterwards."
          : "Check your email. We've sent you a secure sign-in link."
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to send your sign-in link."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 items-center px-4 py-12">
      <section className="w-full rounded-2xl border border-slate-200 bg-white p-7 shadow-sm">
        <p className="text-sm font-semibold text-emerald-700">
          VisceralSwap account
        </p>

        <h1 className="mt-3 text-2xl font-bold text-slate-900">
          {isGroupInvitation
            ? "Create your free account and join"
            : "Sign in with your email"}
        </h1>

        <p className="mt-3 text-sm leading-relaxed text-slate-600">
          {isGroupInvitation
            ? "Enter the email address that received the invitation. We'll create your free account if you're new to VisceralSwap, or sign you in if you already have an account. You'll then be able to accept your group invitation."
            : "Enter your email address and we'll send you a secure one-time sign-in link. No password required."}
        </p>

        <form onSubmit={sendMagicLink} className="mt-7 space-y-4">
          <label className="block text-sm font-medium text-slate-700">
            Email address

            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 text-slate-900 outline-none focus:border-emerald-600"
            />
          </label>

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-emerald-600 px-5 py-3 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {loading
              ? "Sending link..."
              : isGroupInvitation
                ? "Create account and continue"
                : "Send sign-in link"}
          </button>
        </form>

        {message && (
          <p
            role="status"
            className="mt-5 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800"
          >
            {message}
          </p>
        )}

        {error && (
          <p
            role="alert"
            className="mt-5 rounded-xl bg-red-50 p-4 text-sm text-red-800"
          >
            {error}
          </p>
        )}

        {isGroupInvitation && (
          <p className="mt-5 text-xs leading-relaxed text-slate-500">
            Already have an account? Just enter the same email address to sign
            in. Your invitation will remain available.
          </p>
        )}

        <Link
          href="/"
          className="mt-6 inline-block text-sm font-medium text-emerald-700"
        >
          ← Back to home
        </Link>
      </section>
    </main>
  );
}
