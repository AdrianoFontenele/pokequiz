"use client";

import { useEffect, useState } from "react";
import { medal, orderOf, posLabel } from "@/lib/game";

const LBH = 48;

/* Ranking animado: as linhas partem da ordem anterior e deslizam para a nova. */
export default function Leaderboard({ names, prev, score }: { names: string[]; prev: number[]; score: number[] }) {
  const [after, setAfter] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setAfter(true), 350);
    return () => clearTimeout(t);
  }, []);

  const before = orderOf(prev);
  const now = orderOf(score);
  const cur = after ? score : prev;
  const order = after ? now : before;

  return (
    <div className="lb" id="lb" style={{ height: names.length * LBH }}>
      {names.map((nm, i) => {
        const up = before.indexOf(i) > now.indexOf(i);
        return (
          <div key={i} className={"lbr" + (up ? " up" : "")} style={{ top: order.indexOf(i) * LBH }}>
            <span className="pos">{medal(posLabel(cur, i))}</span>
            <span className="nm">{nm}</span>
            <span className="sc">{cur[i]}</span>
            <i className="mv">{up ? "▲" : ""}</i>
          </div>
        );
      })}
    </div>
  );
}
