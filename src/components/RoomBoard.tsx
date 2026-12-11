"use client";

import { useEffect, useState } from "react";
import { medal } from "@/lib/game";
import { TOP_N, rankOf, type PubPlayer } from "@/lib/room";

const ROW = 56;

function useCount(from: number, to: number, run: boolean) {
  const [v, setV] = useState(from);
  useEffect(() => {
    if (!run) return;
    const t0 = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / 1100);
      setV(Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3))));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [from, to, run]);
  return run ? v : from;
}

function Row({ p, from, to, label, after, me }: { p: PubPlayer; from: number; to: number; label: string; after: boolean; me: boolean }) {
  const shown = useCount(p.prev, p.score, after);
  const slot = after ? to : from;
  return (
    <div className={"rmrow" + (to < from ? " up" : "") + (me ? " me" : "")} style={{ transform: `translateY(${Math.min(slot, TOP_N) * ROW}px)`, opacity: slot >= TOP_N ? 0 : 1 }}>
      <span className="pos">{label}</span>
      <span className="nm">
        {p.avatar} {p.nick}
      </span>
      <span className="sc">{shown}</span>
      <i className="mv">{to < from ? "▲" : ""}</i>
    </div>
  );
}

/* Ranking ao vivo da tela principal: mostra os 10 primeiros. Cada jogador desliza da posição
   anterior para a nova e os pontos vão subindo. Quem entra no top 10 sobe de baixo; quem sai desce. */
export default function RoomBoard({ players, meId }: { players: PubPlayer[]; meId?: string }) {
  const [after, setAfter] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setAfter(true), 700);
    return () => clearTimeout(t);
  }, []);
  const nowOrder = [...players].sort((a, b) => b.score - a.score || a.nick.localeCompare(b.nick));
  const prevOrder = [...players].sort((a, b) => b.prev - a.prev || a.nick.localeCompare(b.nick));
  const slotNow = new Map(nowOrder.map((p, i) => [p.id, i]));
  const slotPrev = new Map(prevOrder.map((p, i) => [p.id, i]));
  const scoresNow = players.map((p) => p.score);
  const scoresPrev = players.map((p) => p.prev);
  const rows = players.filter((p) => (slotNow.get(p.id) ?? 99) < TOP_N || (slotPrev.get(p.id) ?? 99) < TOP_N);
  return (
    <div className="rmboard" style={{ height: Math.min(TOP_N, players.length) * ROW }}>
      {rows.map((p) => (
        <Row
          key={p.id}
          p={p}
          from={slotPrev.get(p.id) ?? 0}
          to={slotNow.get(p.id) ?? 0}
          after={after}
          me={p.id === meId}
          label={medal(rankOf(after ? scoresNow : scoresPrev, after ? p.score : p.prev))}
        />
      ))}
    </div>
  );
}
