"use client";

import { useEffect, useRef, useState } from "react";
import Robot from "./Robot";
import QR from "./QR";
import RoomBoard from "./RoomBoard";
import { GLY, listNames, medal } from "@/lib/game";
import { MAX_Q, MIN_Q, ROUND_SECS, rankOf, roundComment, type RoomState } from "@/lib/room";
import { useLeft, useRoomState } from "@/lib/useRoom";
import { burst, sfx, speak } from "@/lib/sound";

type Hosting = { code: string; token: string };
const HKEY = "pokequiz_host_v1";
const PRESETS = [4, 8, 10, 15, 20, 30];

async function api(path: string, init?: RequestInit) {
  try {
    return await fetch(path, { cache: "no-store", ...init });
  } catch {
    return null;
  }
}

/* Tela principal do jogo "todos juntos": cria a sala, mostra o QR Code, conduz as rodadas e o ranking. */
export default function RoomHost({ talk, theme, onExit }: { talk: boolean; theme: string; onExit: () => void }) {
  const [hosting, setHosting] = useState<Hosting | null>(null);
  const [booted, setBooted] = useState(false);
  const [total, setTotal] = useState(10);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    queueMicrotask(() => {
      try {
        const h = JSON.parse(localStorage.getItem(HKEY) ?? "null") as Hosting | null;
        if (h && typeof h.code === "string" && typeof h.token === "string") setHosting(h);
      } catch {}
      setBooted(true);
    });
  }, []);

  const { snap, gone } = useRoomState(hosting ? hosting.code : null, { hostToken: hosting?.token, intervalMs: 1000 });
  const s = snap?.state ?? null;
  const left = useLeft(snap);
  const snapRef = useRef<RoomState | null>(null);
  useEffect(() => {
    snapRef.current = s;
  });

  // sala sumiu (encerrada ou expirou): volta para a criação
  useEffect(() => {
    if (gone) {
      queueMicrotask(() => {
        try {
          localStorage.removeItem(HKEY);
        } catch {}
        setHosting(null);
      });
    }
  }, [gone]);

  // o professor fala a cada fase (só aqui, na tela principal)
  const phaseKey = s ? s.phase + ":" + s.round : "";
  useEffect(() => {
    const st = snapRef.current;
    if (!st) return;
    if (st.phase === "lobby") return;
    if (st.phase === "intro") {
      const last = st.round === st.total - 1;
      const lead = st.players[0];
      let t = last ? "Rodada final! Tudo pode mudar!" : st.round === 0 ? "Rodada 1. Valendo! Boa sorte, treinadores!" : "Rodada " + (st.round + 1) + ". Vamos lá!";
      if (st.round > 0 && lead) t += " " + lead.nick + " está na frente.";
      speak(t);
    } else if (st.phase === "reveal" && st.reveal) {
      burst(true);
      sfx("ok");
      speak(roundComment({ right: st.reveal.rightCount, answered: st.answered, players: st.playersCount, avgLeft: st.reveal.avgLeft }));
    } else if (st.phase === "final") {
      sfx("win");
      const top = [...st.players].sort((a, b) => b.score - a.score);
      const win = top.filter((p) => p.score === top[0]?.score).map((p) => p.nick);
      if (win.length) speak("Prova concluída! O campeão é " + listNames(win) + " com " + top[0].score + " pontos! Parabéns!");
    }
  }, [phaseKey]);

  async function create() {
    setBusy(true);
    setMsg("");
    const r = await api("/api/rooms", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ total, theme }) });
    if (r && r.ok) {
      const j = (await r.json()) as { code: string; hostToken: string };
      const h = { code: j.code, token: j.hostToken };
      try {
        localStorage.setItem(HKEY, JSON.stringify(h));
      } catch {}
      setHosting(h);
    } else setMsg(r && r.status === 429 ? "Muitas salas criadas. Espere um minuto." : "Não deu para criar a sala agora. Tente de novo.");
    setBusy(false);
  }

  async function act(action: "start" | "skip" | "end" | "kick", playerId?: string) {
    if (!hosting) return;
    await api("/api/rooms/" + hosting.code + "/host", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-host-token": hosting.token },
      body: JSON.stringify({ action, playerId }),
    });
  }

  async function end(ask = true) {
    if (ask && !window.confirm("Encerrar a sala? Todos saem do jogo.")) return;
    await act("end");
    try {
      localStorage.removeItem(HKEY);
    } catch {}
    setHosting(null);
  }

  if (!booted) return null;

  if (!hosting) {
    return (
      <section className="screen on" id="hostsetup">
        <div className="title">
          <h1>Todos juntos</h1>
          <p>Esta tela vira o placar do jogo. Cada um joga no seu celular, entrando pelo QR Code. Quantas perguntas vamos ter?</p>
        </div>
        <div className="card">
          <div className="chips presets">
            {PRESETS.map((n) => (
              <button key={n} className={"chipbtn" + (total === n ? " on" : "")} onClick={() => setTotal(n)}>
                {n}
              </button>
            ))}
          </div>
          <label className="totalrow">
            <span>Outro número (de {MIN_Q} a {MAX_Q}):</span>
            <input
              type="number"
              inputMode="numeric"
              min={MIN_Q}
              max={MAX_Q}
              value={total}
              aria-label="Número de perguntas"
              onChange={(e) => setTotal(Math.min(MAX_Q, Math.max(MIN_Q, Math.floor(Number(e.target.value)) || MIN_Q)))}
            />
          </label>
          <p className="hint">As perguntas vêm sorteadas, fáceis e difíceis misturadas, iguais para todos. Cada rodada dura {ROUND_SECS} segundos.</p>
          {msg && <p className="err">{msg}</p>}
          <button className="cta" disabled={busy} onClick={() => void create()}>
            Criar sala
          </button>
        </div>
        <button className="again" onClick={onExit}>
          Voltar
        </button>
      </section>
    );
  }

  if (!s) return <section className="screen on"><div className="title"><p>Conectando…</p></div></section>;

  const url = (typeof location !== "undefined" ? location.origin : "") + "/sala/" + hosting.code;
  const controls = (
    <div className="hostbar">
      {(s.phase === "intro" || s.phase === "reveal" || s.phase === "ranking") && (
        <button onClick={() => void act("skip")}>Pular ⏭</button>
      )}
      <button onClick={() => void end()}>Encerrar sala</button>
    </div>
  );

  if (s.phase === "lobby") {
    return (
      <section className="screen on" id="hostlobby">
        <div className="title">
          <h1>Entrem no jogo!</h1>
          <p>Abram a câmera do celular e leiam o QR Code. Depois é só escolher um apelido.</p>
        </div>
        <div className="lobbygrid">
          <div className="qrbox">
            <QR text={url} label={"QR Code para entrar na sala " + hosting.code} />
            <div className="roomcode">{hosting.code}</div>
            <small>{url.replace(/^https?:\/\//, "")}</small>
          </div>
          <div className="card lobbycard">
            <h2>
              {s.playersCount} {s.playersCount === 1 ? "jogador" : "jogadores"} na sala
            </h2>
            <div className="chips">
              {s.players.map((p) => (
                <span key={p.id} className="chip">
                  {p.nick}
                  <button aria-label={"Remover " + p.nick} onClick={() => void act("kick", p.id)}>
                    ✕
                  </button>
                </span>
              ))}
              {!s.players.length && <small>Ninguém entrou ainda…</small>}
            </div>
            <p className="hint">{s.total} perguntas, sorteadas na hora.</p>
            <button className="cta gold" disabled={!s.playersCount} onClick={() => void act("start")}>
              Começar o jogo
            </button>
          </div>
        </div>
        {controls}
      </section>
    );
  }

  if (s.phase === "intro") {
    return (
      <section className="screen on" id="hostintro">
        <div className="title bigtitle">
          <div className="rbbig">
            <Robot cls="big" talk={talk} />
          </div>
          <h1>
            {s.round === s.total - 1 ? "Rodada final!" : "Rodada " + (s.round + 1)}
          </h1>
          <p>
            {s.round + 1} de {s.total}. Preparem-se!
          </p>
        </div>
        {controls}
      </section>
    );
  }

  if ((s.phase === "question" || s.phase === "reveal") && s.question) {
    const rv = s.reveal;
    const total = Math.max(1, s.playersCount);
    return (
      <section className="screen on" id="hostq">
        <div className="top">
          <span className="who pc0">
            Rodada {s.round + 1} de {s.total}
          </span>
          <div className="scores">
            <span>
              {s.answered} de {s.playersCount} responderam
            </span>
          </div>
        </div>
        <div className="timer" aria-hidden="true">
          <i style={{ transform: `scaleX(${s.phase === "question" ? Math.min(1, left / (ROUND_SECS * 1000)) : 0})` }} />
        </div>
        <div className="q" role="heading" aria-level={2}>
          {s.question.q}
        </div>
        <div className="opts">
          {s.question.o.map((t, i) => (
            <div key={i} className={"opt static" + (rv ? (i === rv.correct ? " right" : " dim") : "")}>
              <span className="g" aria-hidden="true">
                {GLY[i]}
              </span>
              <span>{t}</span>
              {rv && <b className="cnt">{rv.counts[i]}</b>}
            </div>
          ))}
        </div>
        {rv && (
          <div className="fb on ok" style={{ display: "block" }}>
            <div className="rbsm">
              <Robot cls="sm" talk={talk} />
            </div>
            <h2>
              {rv.rightCount} de {total} acertaram
            </h2>
            <p>{rv.explanation}</p>
          </div>
        )}
        {controls}
      </section>
    );
  }

  if (s.phase === "ranking") {
    return (
      <section className="screen on" id="hostrank">
        <div className="title">
          <h1>Ranking</h1>
          <p>
            Rodada {s.round + 1} de {s.total}
          </p>
        </div>
        <RoomBoard key={s.round} players={s.players} />
        {controls}
      </section>
    );
  }

  return <HostFinal key={hosting.code} s={s} talk={talk} onAgain={() => void end(false)} onExit={() => void end(false).then(onExit)} />;
}

function HostFinal({ s, talk, onAgain, onExit }: { s: RoomState; talk: boolean; onAgain: () => void; onExit: () => void }) {
  const [ball, setBall] = useState<"idle" | "shake" | "open" | "done">("idle");
  useEffect(() => {
    const t1 = setTimeout(() => setBall("shake"), 500);
    const t2 = setTimeout(() => setBall("open"), 1900);
    const t3 = setTimeout(() => setBall("done"), 2800);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
    };
  }, []);
  const all = [...s.players].sort((a, b) => b.score - a.score || a.nick.localeCompare(b.nick));
  const scores = all.map((p) => p.score);
  const winners = all.filter((p) => p.score === all[0]?.score).map((p) => p.nick);
  return (
    <section className="screen on" id="hostfinal">
      <div className="title">
        <div className="rbbig">
          <Robot cls="big" talk={talk} />
        </div>
        <h1>Fim de jogo!</h1>
      </div>
      {ball !== "done" && (
        <div className="ballwrap">
          <div className={"ball" + (ball === "shake" ? " shake" : ball === "open" ? " open" : "")} aria-hidden="true">
            <div className="h t" />
            <div className="h b" />
            <div className="band" />
            <div className="btn" />
          </div>
        </div>
      )}
      {ball === "done" && (
        <>
          <div className="prize on">
            <h2>{winners.length > 1 ? "Empate no topo!" : "🏆 Campeão"}</h2>
            <div className="amt champ">{listNames(winners)}</div>
            <p className="msg">
              {all[0]?.score ?? 0} pontos. Parabéns! Todo mundo jogou muito bem.
            </p>
          </div>
          <div className="finalrank">
            {all.map((p, i) => (
              <div key={p.id} className={"frow" + (i === 0 ? " w" : "")}>
                <span className="pos">{medal(rankOf(scores, p.score))}</span>
                <span className="nm">{p.nick}</span>
                <span className="hits">
                  {p.hits} {p.hits === 1 ? "acerto" : "acertos"}
                </span>
                <span className="sc">{p.score}</span>
              </div>
            ))}
          </div>
          <button className="cta" onClick={onAgain}>
            Jogar de novo
          </button>
          <button className="again" onClick={onExit}>
            Início
          </button>
        </>
      )}
    </section>
  );
}
