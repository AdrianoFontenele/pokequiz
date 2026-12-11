"use client";

import { useEffect, useState } from "react";
import type { RoomState } from "./room";

export type Snap = { state: RoomState; at: number; pid?: string };

/** Consulta a sala a cada poucos instantes. Para sozinho quando a sala some (404). */
export function useRoomState(code: string | null, opts: { playerId?: string; hostToken?: string; intervalMs: number }) {
  const [snap, setSnap] = useState<Snap | null>(null);
  const [gone, setGone] = useState(false);
  const { playerId, hostToken, intervalMs } = opts;

  useEffect(() => {
    if (!code) return;
    let stop = false;
    let t: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      let wait = intervalMs;
      try {
        const res = await fetch("/api/rooms/" + code, {
          headers: { ...(hostToken ? { "x-host-token": hostToken } : {}), ...(playerId ? { "x-player-id": playerId } : {}) },
          cache: "no-store",
        });
        if (res.status === 404) {
          if (!stop) setGone(true);
          return;
        }
        if (res.ok) {
          const state = (await res.json()) as RoomState;
          if (!stop) setSnap({ state, at: performance.now(), pid: playerId });
        } else wait = 2500;
      } catch {
        wait = 2500;
      }
      if (!stop) t = setTimeout(tick, wait);
    };
    void tick();
    return () => {
      stop = true;
      if (t) clearTimeout(t);
    };
  }, [code, playerId, hostToken, intervalMs]);

  return { snap, gone };
}

/** Milissegundos que faltam na fase atual, atualizado a cada 100 ms. */
export function useLeft(snap: Snap | null): number {
  const [now, setNow] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setNow(performance.now()), 100);
    return () => clearInterval(id);
  }, []);
  if (!snap) return 0;
  const elapsed = Math.max(0, now - snap.at);
  return Math.max(0, snap.state.remainingMs - elapsed);
}
