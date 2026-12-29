
"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import Link from "next/link";
import type { Session } from "@supabase/supabase-js";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";

export default function AccountPage() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();
  
  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    let mounted = true;

    supabase.auth.getSession().then(({ data }) => {
      if (mounted) {
        setSession(data.session);
        setLoading(false);
      }
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (mounted) {
        setSession(nextSession);
        setLoading(false);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  async function signOut() {
    const { error } = await getSupabaseBrowserClient().auth.signOut();

    if (error) {
      console.error("Sign out failed:", error.message);
      return;
    }

    router.push("/");
  }

  if (loading) {
    return (
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-12">
        Checking your account...
      </main>
    );
  }

  if (!session) {
    return (
      <main className="mx-auto w-full max-w-lg flex-1 px-4 py-12">
        <section className="rounded-2xl border border-slate-200 bg-white p-7">
          <h1 className="text-2xl font-bold">Your Account</h1>
          <p className="mt-3 text-sm text-slate-600">
            Sign in with your email to access your account.
          </p>
          <Link
            href="/login"
            className="mt-6 inline-block rounded-xl bg-emerald-600 px-5 py-3 font-semibold text-white"
          >
            Sign in
          </Link>
        </section>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-12">
      <section className="rounded-2xl border border-slate-200 bg-white p-7 shadow-sm">
        <h1 className="text-2xl font-bold text-slate-900">
          Your Account
        </h1>

        <div className="mt-6 rounded-xl bg-slate-50 p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Signed in as
          </p>
          <p className="mt-2 break-all font-medium text-slate-900">
            {session.user.email}
          </p>
        </div>

        <Link
          href="/scan"
          className="mt-6 block rounded-xl bg-emerald-600 px-5 py-3 text-center font-semibold text-white hover:bg-emerald-700"
        >
          Scan Your Food
        </Link>

        <button
          onClick={signOut}
          className="mt-4 w-full rounded-xl border border-slate-300 px-5 py-3 font-semibold text-slate-700 hover:bg-slate-50"
        >
          Sign out
        </button>
      </section>
    </main>
  );
}
