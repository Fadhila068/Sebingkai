"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Eyebrow, primaryButton, primaryDisabled } from "@/components/ui/Button";
import { api, ApiClientError, type PublicRoomInfo } from "@/lib/api";
import { TogetherRoomView } from "./TogetherRoomView";

const GUEST_AUTH_KEY = "photobooth.together.guest.v1";

export function JoinRoomView() {
  const searchParams = useSearchParams();
  const initialCode = searchParams.get("code")?.toUpperCase() ?? "";

  const [code, setCode] = useState(initialCode);
  const [guestName, setGuestName] = useState("");
  const [roomInfo, setRoomInfo] = useState<PublicRoomInfo | null>(null);
  const [joined, setJoined] = useState<{ room: PublicRoomInfo; token: string; name: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!initialCode) return;
    api
      .getRoom(initialCode)
      .then((res) => setRoomInfo(res.room))
      .catch((err) => {
        setError(err instanceof ApiClientError ? err.message : "Room not found.");
      });
  }, [initialCode]);

  async function lookupRoom() {
    const trimmed = code.trim().toUpperCase();
    if (!trimmed) return;
    setError(null);
    setBusy(true);
    try {
      const res = await api.getRoom(trimmed);
      setRoomInfo(res.room);
    } catch (err) {
      setRoomInfo(null);
      setError(err instanceof ApiClientError ? err.message : "Room not found.");
    } finally {
      setBusy(false);
    }
  }

  async function handleJoin(e: React.FormEvent) {
    e.preventDefault();
    const trimmedCode = code.trim().toUpperCase();
    const trimmedName = guestName.trim();
    if (!trimmedCode || !trimmedName || trimmedName.length > 20) {
      setError("Enter a valid room code and your name (max 20 characters).");
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const res = await api.joinRoom(trimmedCode, trimmedName);
      try {
        sessionStorage.setItem(
          GUEST_AUTH_KEY,
          JSON.stringify({ code: res.room.code, token: res.guestToken, name: trimmedName }),
        );
      } catch {
        // Ignore storage errors in private mode.
      }
      setJoined({ room: res.room, token: res.guestToken, name: trimmedName });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not join this room.");
    } finally {
      setBusy(false);
    }
  }

  if (joined) {
    return (
      <TogetherRoomView
        role="guest"
        name={joined.name}
        room={joined.room}
        token={joined.token}
      />
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-[520px] flex-col gap-6 rounded-md border-[1.5px] border-(--color-dashed) bg-cream p-6 shadow-[3px_3px_0_var(--color-ink)] md:p-8">
      <div className="flex flex-col gap-2">
        <Eyebrow>TOGETHER · JOIN A BOOTH</Eyebrow>
        <h1 className="font-display text-3xl italic md:text-4xl">Step In Together.</h1>
        <p className="text-sm text-muted">
          Enter the room code shared by your partner and your name (free, no email required).
        </p>
      </div>

      <form onSubmit={handleJoin} className="flex flex-col gap-4">
        <label className="flex flex-col gap-1.5">
          <span className="font-mono text-xs font-bold tracking-[0.14em]">ROOM CODE</span>
          <div className="flex gap-2">
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="ABCD1234"
              maxLength={16}
              className="h-12 flex-1 rounded-md border-[1.5px] border-ink bg-cream px-4 font-mono text-base uppercase outline-none"
            />
            <button
              type="button"
              onClick={lookupRoom}
              disabled={busy || !code.trim()}
              className="rounded-md border-[1.5px] border-ink px-4 font-mono text-xs font-bold"
            >
              CHECK
            </button>
          </div>
        </label>

        {roomInfo && (
          <div className="rounded-md bg-paper-deep/60 p-3 text-xs">
            <p className="font-semibold">
              Room {roomInfo.code} · {roomInfo.status.toUpperCase()} · {roomInfo.seatsLeft} seat left
            </p>
            {roomInfo.hostMessage && <p className="mt-1 italic text-muted">“{roomInfo.hostMessage}”</p>}
          </div>
        )}

        <label className="flex flex-col gap-1.5">
          <span className="font-mono text-xs font-bold tracking-[0.14em]">YOUR NAME (MAX 20)</span>
          <input
            value={guestName}
            onChange={(e) => setGuestName(e.target.value.slice(0, 20))}
            placeholder="Ayu"
            maxLength={20}
            className="h-12 rounded-md border-[1.5px] border-ink bg-cream px-4 text-base outline-none"
          />
        </label>

        {error && <p className="text-sm font-medium text-curtain-red">{error}</p>}

        <button
          type="submit"
          disabled={busy || !code.trim() || !guestName.trim()}
          className={`${primaryButton} ${primaryDisabled} min-h-[52px] text-sm tracking-[0.12em]`}
        >
          {busy ? "JOINING…" : "JOIN ROOM FREE →"}
        </button>
      </form>

      <Link href="/booth" className="text-center text-xs font-medium text-muted underline underline-offset-2 hover:text-ink">
        Or start your own booth instead
      </Link>
    </div>
  );
}
