"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { GLY, medal } from "@/lib/game";
import { ROUND_SECS, ROOM_CODE_RE } from "@/lib/room";
import { useLeft, useRoomState } from "@/lib/useRoom";

type Saved = { id: string; nick: string };
const key = (code: string) => "pokequiz_room_" + code;

/* Celular do jogador: entra pelo QR Code, escolhe o apelido e responde. */
export default function RoomPlayer({ code }: { code: string }) {
  const valid = ROOM_CODE_RE.test(code);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [ready, setReady] = useState(false);
  const [nick, setNick] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [sel, setSel] = useState<{ round: number; choice: number } | null>(null);

  useEffect(() => {
    queueMicrotask(() => {
      try {
        const s = JSON.parse(localStorage.getItem(key(code)) ?? "null") as Saved | null;
        if (s && typeof s.id === "string" && typeof s.nick === "string") setSaved(s);
      } catch {}
      setReady(true);
    });
  }, [code]);

  const { snap, gone } = useRoomState(valid ? code : null, { playerId: saved?.id, intervalMs: 1200 });
  const left = useLeft(snap);
  const s = snap?.state;

  // quem foi removido (ou a sala reiniciou) volta para a tela do apelido
  useEffect(() => {
    // só vale para uma resposta pedida já com o id deste jogador (a anterior ainda não o conhecia)
    if (saved && s && snap?.pid === saved.id && !s.me) {
      queueMicrotask(() => {
        try {
          localStorage.removeItem(key(code));
        } catch {}
        setSaved(null);
      });
    }
  }, [saved, s, snap, code]);

  async function join() {
    const n = nick.trim();
    if (!n) return setMsg("Escreva um apelido.");
    setBusy(true);
    setMsg("");
    try {
      const r = await fetch("/api/rooms/" + code + "/join", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nick: n }) });
      const j = (await r.json().catch(() => ({}))) as { id?: string; nick?: string; error?: string };
      if (r.ok && j.id) {
        const sv = { id: j.id, nick: j.nick ?? n };
        try {
          localStorage.setItem(key(code), JSON.stringify(sv));
        } catch {}
        setSaved(sv);
      } else
        setMsg(
          j.error === "apelido_em_uso"
            ? "Já tem alguém com esse apelido. Escolha outro."
            : j.error === "sala_cheia"
              ? "A sala está cheia."
              : j.error === "sala_encerrada"
                ? "Essa sala já terminou."
                : j.error === "nao_encontrado"
                  ? "Não achei essa sala."
                  : "Não deu para entrar agora. Tente de novo.",
        );
    } catch {
      setMsg("Sem internet. Tente de novo.");
    }
    setBusy(false);
  }

  async function pick(i: number) {
    if (!saved || !s || s.phase !== "question") return;
    setSel({ round: s.round, choice: i });
    try {
      await fetch("/api/rooms/" + code + "/answer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ playerId: saved.id, round: s.round, choice: i }),
      });
    } catch {}
  }

  const box = (children: React.ReactNode) => (
    <main className="roomplayer">
      <section className="screen on">{children}</section>
    </main>
  );

  if (!valid || gone) {
    return box(
      <div className="title">
        <h1>Sala não encontrada</h1>
        <p>Essa sala não existe ou já foi encerrada. Peça um QR Code novo a quem está jogando na tela principal.</p>
        <Link className="cta" href="/" style={{ display: "block", marginTop: 20 }}>
          Ir para o início
        </Link>
      </div>,
    );
  }
  if (!ready || !snap || !s) return box(<div className="title"><p>Conectando…</p></div>);

  if (!saved) {
    if (s.phase === "final") {
      return box(
        <div className="title">
          <h1>Essa sala já terminou</h1>
          <p>O jogo acabou. Peça uma sala nova para jogar de novo.</p>
        </div>,
      );
    }
    return box(
      <>
        <div className="title">
          <h1>Entrar no jogo</h1>
          <p>Escolha um apelido para aparecer no ranking. Não use o seu nome completo.</p>
        </div>
        <div className="card">
          <input
            className="nickin"
            value={nick}
            maxLength={14}
            autoComplete="off"
            placeholder="Seu apelido"
            aria-label="Seu apelido"
            onChange={(e) => setNick(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void join()}
          />
          {msg && <p className="err">{msg}</p>}
          <button className="cta" disabled={busy} onClick={() => void join()}>
            Entrar
          </button>
        </div>
      </>,
    );
  }

  const me = s.me;
  const choice = sel && sel.round === s.round ? sel.choice : me ? me.choice : null;
  const who = saved.nick;

  if (s.phase === "lobby") {
    return box(
      <div className="title">
        <h1>Você está dentro!</h1>
        <p>
          {who}, aguarde: o jogo começa quando o anfitrião apertar o botão. Já tem {s.playersCount} {s.playersCount === 1 ? "jogador" : "jogadores"} na sala.
        </p>
      </div>,
    );
  }
  if (s.phase === "intro") {
    return box(
      <div className="title">
        <h1>
          Rodada {s.round + 1} de {s.total}
        </h1>
        <p>Prepare-se, {who}! Olhe para a tela principal.</p>
      </div>,
    );
  }
  if (s.phase === "question" && s.question) {
    return box(
      <>
        <div className="top">
          <span className="who pc0">
            {who} · {s.round + 1}/{s.total}
          </span>
          <div className="scores">
            <span>{me?.score ?? 0} pts</span>
          </div>
        </div>
        <div className="timer" aria-hidden="true">
          <i style={{ transform: `scaleX(${Math.min(1, left / (ROUND_SECS * 1000))})` }} />
        </div>
        <div className="q" role="heading" aria-level={2}>
          {s.question.q}
        </div>
        <div className="opts">
          {s.question.o.map((t, i) => (
            <button key={i} className={"opt" + (choice === i ? " sel" : choice !== null ? " dim" : "")} onClick={() => void pick(i)}>
              <span className="g" aria-hidden="true">
                {GLY[i]}
              </span>
              <span>{t}</span>
            </button>
          ))}
        </div>
        <p className="roomhint" role="status">
          {choice === null ? "Escolha uma resposta. Vale quem for mais rápido!" : "Resposta enviada! Pode trocar até o tempo acabar."}
        </p>
      </>,
    );
  }
  if (s.phase === "reveal" || s.phase === "ranking") {
    const ok = me?.correct;
    return box(
      <>
        <div className={"fb on " + (ok ? "ok" : "no")} style={{ display: "block" }}>
          <h2>{ok ? "Acertou! +" + (me?.points ?? 0) : choice === null ? "Faltou responder" : "Não foi dessa vez"}</h2>
          <p>
            Você tem {me?.score ?? 0} pontos e está em {medal(me?.rank ?? 0)} lugar de {s.playersCount}.
          </p>
        </div>
        {s.phase === "ranking" && (
          <div className="rank">
            {s.players.slice(0, 5).map((p) => (
              <div key={p.id} className={p.id === saved.id ? "w" : ""}>
                <small>{p.nick}</small>
                <b>{p.score}</b>
              </div>
            ))}
          </div>
        )}
      </>,
    );
  }
  if (s.phase === "final") {
    return box(
      <>
        <div className="title">
          <h1>Fim de jogo!</h1>
          <p>
            {who}, você ficou em {medal(me?.rank ?? 0)} lugar com {me?.score ?? 0} pontos e {me?.hits ?? 0} {me?.hits === 1 ? "acerto" : "acertos"}.
          </p>
        </div>
        <div className="rank">
          {s.players.slice(0, 3).map((p) => (
            <div key={p.id} className={p.id === saved.id ? "w" : ""}>
              <small>{p.nick}</small>
              <b>{p.score}</b>
            </div>
          ))}
        </div>
        <Link className="cta gold" href="/" style={{ display: "block", textAlign: "center" }}>
          Voltar ao início
        </Link>
      </>,
    );
  }
  return box(<div className="title"><p>Aguarde…</p></div>);
}
