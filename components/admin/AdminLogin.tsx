"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useId, useState, type FormEvent } from "react";
import { api, errorMessage } from "@/lib/api";
import { btnPrimary, input, label, panel } from "./ui";

/** Only paths inside the admin panel are followed after signing in. */
const safeNext = (v: string | null) => (v && /^\/admin(\/[\w-]*)*$/.test(v) && v !== "/admin/login" ? v : "/admin/wall");

/** Admin sign-in (derived screen, approved 11 Dec 2026). The session is an httpOnly cookie (K29). */
export function AdminLogin() {
  const router = useRouter();
  const next = safeNext(useSearchParams().get("next"));
  const ids = useId();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.adminLogin(email, password);
      router.replace(next);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-paper px-4 py-10">
      <form onSubmit={submit} className={`${panel} flex w-full max-w-[400px] flex-col gap-5 p-7`} aria-describedby={error ? `${ids}-err` : undefined}>
        <div className="flex items-center justify-between">
          <span className="font-display text-[22px] italic">photo/booth</span>
          <span className="rounded-xs bg-ink px-2 py-0.5 font-mono text-[10px] font-bold tracking-[0.14em] text-cream">ADMIN</span>
        </div>
        <h1 className="font-display text-[32px] leading-[1.05]">
          Sign in to the <em className="text-curtain-red">darkroom.</em>
        </h1>
        <label className="flex flex-col gap-1.5">
          <span className={label}>EMAIL</span>
          <input className={input} type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className={label}>PASSWORD</span>
          <input
            className={input}
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {error && (
          <p id={`${ids}-err`} role="alert" className="text-[13px] text-curtain-red">
            {error}
          </p>
        )}
        <button type="submit" disabled={busy} className={`${btnPrimary} min-h-12 text-sm tracking-[0.12em]`}>
          {busy ? "SIGNING IN…" : "SIGN IN"}
        </button>
        {process.env.NEXT_PUBLIC_API_MODE !== "live" && (
          <p className="font-mono text-[10px] leading-4 text-muted">
            DEMO MODE · the demo account is in lib/api/mock/fixtures/admin-account.json (see README).
          </p>
        )}
      </form>
    </main>
  );
}
