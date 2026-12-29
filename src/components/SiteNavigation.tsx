
"use client";

import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";

const links = [
  { href: "/", label: "Home" },
  { href: "/progress", label: "Progress" },
  { href: "/groups", label: "Groups" },
  { href: "/scan", label: "Scan Food" },
  { href: "/#waist-check", label: "Waist Check" },
  { href: "/account", label: "Account" },
];

export function SiteNavigation() {
  const pathname = usePathname();
  const [session, setSession] = useState<Session | null>(null);
  const router = useRouter();

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    let mounted = true;

    supabase.auth.getSession().then(({ data }) => {
      if (mounted) setSession(data.session);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (mounted) setSession(nextSession);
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

  function isActive(href: string) {
    if (href === "/") return pathname === "/";
    if (href.startsWith("/#")) return false;
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
          <Link href="/" className="shrink-0 text-xl font-bold tracking-tight text-emerald-700">
            VisceralSwap
          </Link>

          <nav className="hidden items-center gap-5 lg:flex">
            {links.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className={`text-sm font-medium transition ${
                  isActive(link.href)
                    ? "text-emerald-700"
                    : "text-slate-600 hover:text-emerald-700"
                }`}
              >
                {link.label}
              </Link>
            ))}
          </nav>

          <div className="flex shrink-0 items-center gap-3">
            {session ? (
              <>
                <Link
                  href="/account"
                  className="hidden max-w-36 truncate text-sm text-slate-600 sm:block"
                >
                  {session.user.email}
                </Link>
                <button
                  onClick={signOut}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Sign out
                </button>
              </>
            ) : (
              <Link
                href={`/login?next=${encodeURIComponent(pathname || "/")}`}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
              >
                Sign in
              </Link>
            )}
          </div>
        </div>
      </header>


      <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-6 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden">
        {links.map((link) => (
          <Link
            key={link.href}
            href={link.href}
            className={`flex min-w-0 min-h-14 flex-col items-center justify-center gap-1 overflow-hidden text-[10px] font-medium ${
              isActive(link.href) ? "text-emerald-700" : "text-slate-500"
            }`}
          >
            <span className="text-base leading-5">
              {link.label === "Home" && "⌂"}
              {link.label === "Progress" && "↗"}
              {link.label === "Groups" && "♧"}
              {link.label === "Scan Food" && "▣"}
              {link.label === "Waist Check" && "◉"}
              {link.label === "Account" && "○"}
            </span>
            <span className="truncate max-w-full px-0.5">
              {link.label === "Scan Food" ? "Scan" : link.label}
            </span>
          </Link>
        ))}
      </nav>
    </>
  );
}
