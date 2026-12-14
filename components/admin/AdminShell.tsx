"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api, ApiError } from "@/lib/api";
import { btnQuiet, focusRing } from "./ui";

interface AdminCtx {
  email: string;
  /** Strips waiting for review, shown next to "Wall". */
  pending: number | null;
  refreshPending: () => void;
  /** Call with any API error: a 401 sends the admin back to sign in. Returns true if handled. */
  authError: (e: unknown) => boolean;
}

const Ctx = createContext<AdminCtx | null>(null);

export function useAdmin(): AdminCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error("useAdmin outside AdminShell");
  return c;
}

const LINKS = [
  { href: "/admin/wall", label: "Wall", note: "Moderation" },
  { href: "/admin/frames", label: "Frames", note: "Library" },
  { href: "/admin/transactions", label: "Transactions", note: "Recap" },
] as const;

/**
 * Admin chrome (derived screen, approved 11 Dec 2026): side menu on desktop, a top bar
 * on phones. Checks the admin session (`GET /admin/me`) and sends anyone signed out
 * to the login page. The login page renders without the chrome.
 */
export function AdminShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const login = pathname === "/admin/login";
  const [email, setEmail] = useState<string | null>(null);
  const [pending, setPending] = useState<number | null>(null);

  const toLogin = useCallback(() => {
    router.replace(`/admin/login?next=${encodeURIComponent(pathname)}`);
  }, [router, pathname]);

  const authError = useCallback(
    (e: unknown) => {
      if (e instanceof ApiError && e.status === 401) {
        toLogin();
        return true;
      }
      return false;
    },
    [toLogin],
  );

  const refreshPending = useCallback(() => {
    api.adminListWall("pending").then(
      ({ items }) => setPending(items.length),
      () => undefined,
    );
  }, []);

  useEffect(() => {
    if (login) return;
    let live = true;
    api.adminMe().then(
      (me) => {
        if (!live) return;
        setEmail(me.email);
        refreshPending();
      },
      (e) => live && (authError(e) || setEmail("")),
    );
    return () => {
      live = false;
    };
  }, [login, authError, refreshPending]);

  if (login) return <>{children}</>;

  async function signOut() {
    await api.adminLogout().catch(() => undefined);
    router.replace("/admin/login");
  }

  return (
    <div className="min-h-screen bg-paper md:grid md:grid-cols-[232px_minmax(0,1fr)]">
      <aside className="sticky top-0 z-20 flex flex-col gap-3 border-b-[1.5px] border-(--color-dashed) bg-cream px-4 py-3 md:h-screen md:gap-8 md:border-r-[1.5px] md:border-b-0 md:px-5 md:py-7">
        <div className="flex items-center justify-between gap-3 md:flex-col md:items-start">
          <Link href="/" className={`font-display text-[22px] leading-none italic ${focusRing}`}>
            photo/booth
          </Link>
          <span className="rounded-xs bg-ink px-2 py-0.5 font-mono text-[10px] font-bold tracking-[0.14em] text-cream">ADMIN</span>
        </div>
        <nav aria-label="Admin" className="-mx-1 flex gap-1 overflow-x-auto md:mx-0 md:flex-col md:gap-1.5">
          {LINKS.map((l) => {
            const on = pathname.startsWith(l.href);
            return (
              <Link
                key={l.href}
                href={l.href}
                aria-current={on ? "page" : undefined}
                className={`flex shrink-0 items-center justify-between gap-3 rounded-md px-3 py-2 text-sm font-semibold transition-colors md:py-2.5 ${focusRing} ${
                  on ? "bg-ink text-cream" : "text-ink hover:bg-paper-deep"
                }`}
              >
                <span className="flex flex-col leading-tight">
                  {l.label}
                  <span className={`hidden font-mono text-[9px] font-normal tracking-[0.1em] md:block ${on ? "text-cream/60" : "text-muted"}`}>
                    {l.note.toUpperCase()}
                  </span>
                </span>
                {l.href === "/admin/wall" && !!pending && (
                  <span className="rounded-full bg-curtain-red px-1.5 py-0.5 font-mono text-[10px] leading-none text-cream" aria-label={`${pending} waiting`}>
                    {pending}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
        <div className="hidden flex-col gap-1 md:mt-auto md:flex">
          <p className="font-mono text-[10px] tracking-[0.1em] text-muted">SIGNED IN AS</p>
          <p className="truncate text-[13px] font-medium" title={email ?? undefined}>
            {email || "…"}
          </p>
          <button type="button" onClick={signOut} className={`${btnQuiet} -ml-2.5 self-start`}>
            Sign out
          </button>
        </div>
      </aside>
      <div className="min-w-0">
        {email === null ? (
          <p className="p-10 font-mono text-xs tracking-[0.12em] text-muted" aria-busy="true">
            CHECKING YOUR SESSION…
          </p>
        ) : (
          <Ctx.Provider value={{ email, pending, refreshPending, authError }}>
            <div className="mx-auto w-full max-w-[1180px] px-4 py-6 md:px-8 md:py-9">{children}</div>
            <div className="px-4 pb-6 md:hidden">
              <button type="button" onClick={signOut} className={btnQuiet}>
                Sign out ({email})
              </button>
            </div>
          </Ctx.Provider>
        )}
      </div>
    </div>
  );
}

/** Page heading of an admin screen. */
export function AdminHeader({ eyebrow, title, intro, actions }: { eyebrow: string; title: string; intro?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4 md:mb-8">
      <div className="flex max-w-[640px] flex-col gap-2">
        <p className="flex items-center gap-2.5 font-mono text-[11px] font-bold tracking-[0.14em] text-curtain-red">
          <span aria-hidden className="h-0.5 w-6 bg-curtain-red" />
          {eyebrow}
        </p>
        <h1 className="font-display text-[clamp(30px,3.2vw,42px)] leading-[1.05] tracking-[-0.01em]">{title}</h1>
        {intro && <p className="text-sm leading-[22px] text-muted">{intro}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}
