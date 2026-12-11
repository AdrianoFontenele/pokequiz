"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import QR from "./QR";
import Robot from "./Robot";
import RoomBoard from "./RoomBoard";
import { GLY, listNames, medal } from "@/lib/game";
import { AVATARS, ROOM_CODE_RE, ROUND_SECS, THEME_VOTE_MS, rankOf, roundComment, type RoomState } from "@/lib/room";
import { useLeft, useRoomState } from "@/lib/useRoom";
import { audioInit, burst, musicSeek, musicStart, setMusic, sfx } from "@/lib/sound";
import { ThemeCtx, useTheme } from "./ThemeCtx";
import { THEMES, isTheme, musicOf, resolveTheme, themeOf, type ThemeId } from "@/lib/themes";

type Saved = { code: string; id: string; nick: string; avatar: string; token?: string; at?: number };
const SAVED_MAX_MS = 6 * 3600 * 1000; // a sala some em até 4 h: o que ficou guardado no aparelho não vale mais que isso
const CUR = "pokequiz_room_cur";
const PRESETS = [4, 6, 8, 10, 12, 15];

function loadSaved(): Saved | null {
  try {
    const s = JSON.parse(localStorage.getItem(CUR) ?? "null") as Saved | null;
    if (s && ROOM_CODE_RE.test(s.code) && typeof s.id === "string" && typeof s.nick === "string") {
      if (typeof s.at === "number" && Date.now() - s.at < SAVED_MAX_MS) return s;
      localStorage.removeItem(CUR); // velho demais (ou sem data): esquece o apelido e o código
    }
  } catch {}
  return null;
}
function saveCur(s: Saved | null) {
  try {
    if (s) localStorage.setItem(CUR, JSON.stringify({ ...s, at: Date.now() }));
    else localStorage.removeItem(CUR);
  } catch {}
}

const JSON_H = { "Content-Type": "application/json" };
const pickAvatar = () => AVATARS[Math.floor(Math.random() * AVATARS.length)].e;

type Stage = "menu" | "create" | "code" | "profile" | "room";

/* Jogo em vários celulares, sem tela principal: alguém cria a sala, os outros entram pelo código
   (ou pelo QR Code), cada um escolhe apelido e personagem, e todos jogam no próprio celular. */
export default function RoomPlay({ theme, initialCode, onExit }: { theme: string; initialCode?: string; onExit: () => void }) {
  const [roomTheme, setRoomTheme] = useState<ThemeId | null>(null);
  const ctxTheme = useTheme();
  // ao sair da sala, a música volta a ser a do tema do aparelho
  useEffect(() => () => setMusic(musicOf(ctxTheme)), [ctxTheme]);
  return (
    <ThemeCtx.Provider value={roomTheme ?? ctxTheme}>
      <RoomPlayInner theme={theme} initialCode={initialCode} onExit={onExit} onRoomTheme={setRoomTheme} />
    </ThemeCtx.Provider>
  );
}

function RoomPlayInner({ theme, initialCode, onExit, onRoomTheme }: { theme: string; initialCode?: string; onExit: () => void; onRoomTheme: (t: ThemeId) => void }) {
  const [stage, setStage] = useState<Stage>("menu");
  const [saved, setSaved] = useState<Saved | null>(null);
  const [mode, setMode] = useState<"create" | "join">("join");
  const [code, setCode] = useState(initialCode ?? "");
  const [total, setTotal] = useState(10);
  const [nick, setNick] = useState("");
  const [avatar, setAvatar] = useState("🦫");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    queueMicrotask(() => {
      setAvatar(pickAvatar());
      const s = loadSaved();
      if (s && (!initialCode || s.code === initialCode.toUpperCase())) {
        setSaved(s);
        setStage("room");
      } else if (initialCode) {
        setMode("join");
        setStage("profile");
      }
    });
  }, [initialCode]);

  function leave(clear: boolean, notice?: string) {
    if (clear) saveCur(null);
    setSaved(null);
    setMsg(notice ?? "");
    setStage("menu");
  }

  async function submitProfile() {
    const n = nick.trim();
    if (!n) return setMsg("Escreva um apelido.");
    setBusy(true);
    setMsg("");
    audioInit();
    void musicStart();
    try {
      if (mode === "create") {
        const r = await fetch("/api/rooms", { method: "POST", headers: JSON_H, body: JSON.stringify({ total, theme, nick: n, avatar }) });
        const j = (await r.json().catch(() => ({}))) as { code?: string; hostToken?: string; id?: string; nick?: string };
        if (r.ok && j.code && j.id && j.hostToken) {
          const sv = { code: j.code, id: j.id, nick: j.nick ?? n, avatar, token: j.hostToken };
          saveCur(sv);
          setSaved(sv);
          setStage("room");
        } else setMsg(r.status === 429 ? "Muitas salas criadas. Espere um minuto." : "Não deu para criar a sala agora. Tente de novo.");
      } else {
        const c = code.toUpperCase();
        const r = await fetch("/api/rooms/" + c + "/join", { method: "POST", headers: JSON_H, body: JSON.stringify({ nick: n, avatar }) });
        const j = (await r.json().catch(() => ({}))) as { id?: string; nick?: string; error?: string };
        if (r.ok && j.id) {
          const sv = { code: c, id: j.id, nick: j.nick ?? n, avatar };
          saveCur(sv);
          setSaved(sv);
          setStage("room");
        } else
          setMsg(
            j.error === "apelido_em_uso"
              ? "Já tem alguém com esse apelido. Escolha outro."
              : j.error === "sala_cheia"
                ? "A sala está cheia."
                : j.error === "sala_encerrada"
                  ? "Essa sala já terminou."
                  : j.error === "ja_comecou"
                    ? "Essa partida já começou. Peça uma sala nova para o criador."
                  : j.error === "nao_encontrado"
                    ? "Não achei essa sala. Confira o código."
                    : "Não deu para entrar agora. Tente de novo.",
          );
      }
    } catch {
      setMsg("Sem internet. Tente de novo.");
    }
    setBusy(false);
  }

  if (stage === "room" && saved) return <InRoom saved={saved} onLeave={leave} onExit={onExit} onRoomTheme={onRoomTheme} />;

  if (stage === "menu") {
    return (
      <section className="screen on" id="roommenu">
        <div className="title">
          <h1>Vários celulares</h1>
          <p>Cada um joga no seu celular, ao mesmo tempo. Uma pessoa cria a sala e passa o código para os outros.</p>
        </div>
        {msg && (
          <p className="err" role="status">
            {msg}
          </p>
        )}
        <div className="card choose">
          <button
            onClick={() => {
              setMode("create");
              setStage("create");
            }}
          >
            <b>Criar uma sala</b>
            <small>Eu escolho quantas perguntas e passo o código para os amigos entrarem.</small>
          </button>
          <button
            onClick={() => {
              setMode("join");
              setStage("code");
            }}
          >
            <b>Entrar em uma sala</b>
            <small>Alguém já criou a sala e me passou o código de 5 letras.</small>
          </button>
        </div>
        <button className="again" onClick={onExit}>
          Voltar
        </button>
      </section>
    );
  }

  if (stage === "create") {
    return (
      <section className="screen on" id="roomcreate">
        <div className="title">
          <h1>Criar sala</h1>
          <p>Quantas perguntas vamos ter?</p>
        </div>
        <div className="card">
          <div className="chips presets">
            {PRESETS.map((n) => (
              <button key={n} className={"chipbtn" + (total === n ? " on" : "")} onClick={() => setTotal(n)}>
                {n}
              </button>
            ))}
          </div>
          <p className="hint">As perguntas são sorteadas, fáceis e difíceis misturadas, iguais para todos. Cada rodada dura {ROUND_SECS} segundos.</p>
          <button className="cta" onClick={() => setStage("profile")}>
            Continuar
          </button>
        </div>
        <button className="again" onClick={() => setStage("menu")}>
          Voltar
        </button>
      </section>
    );
  }

  if (stage === "code") {
    const ok = ROOM_CODE_RE.test(code.toUpperCase());
    return (
      <section className="screen on" id="roomcode">
        <div className="title">
          <h1>Entrar em uma sala</h1>
          <p>Digite o código de 5 letras que apareceu no celular de quem criou a sala.</p>
        </div>
        <div className="card">
          <input
            className="nickin codein"
            value={code}
            maxLength={5}
            autoCapitalize="characters"
            autoComplete="off"
            placeholder="CÓDIGO"
            aria-label="Código da sala"
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
            onKeyDown={(e) => e.key === "Enter" && ok && setStage("profile")}
          />
          <button className="cta" disabled={!ok} onClick={() => setStage("profile")}>
            Continuar
          </button>
        </div>
        <button className="again" onClick={() => setStage("menu")}>
          Voltar
        </button>
      </section>
    );
  }

  return (
    <section className="screen on" id="roomprofile">
      <div className="title">
        <h1>Quem é você?</h1>
        <p>Escolha um apelido e um personagem. Não use o seu nome completo.</p>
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
          onKeyDown={(e) => e.key === "Enter" && void submitProfile()}
        />
        <div className="avatars" role="radiogroup" aria-label="Escolha o seu personagem">
          {AVATARS.map((a) => (
            <button key={a.e} role="radio" aria-checked={avatar === a.e} aria-label={a.n} className={"av" + (avatar === a.e ? " on" : "")} onClick={() => setAvatar(a.e)}>
              {a.e}
            </button>
          ))}
        </div>
        {msg && <p className="err">{msg}</p>}
        <button className="cta" disabled={busy} onClick={() => void submitProfile()}>
          Pronto!
        </button>
      </div>
      <button className="again" onClick={() => (initialCode ? onExit() : setStage(mode === "create" ? "create" : "code"))}>
        Voltar
      </button>
    </section>
  );
}

function InRoom({ saved, onLeave, onExit, onRoomTheme }: { saved: Saved; onLeave: (clear: boolean, notice?: string) => void; onExit: () => void; onRoomTheme: (t: ThemeId) => void }) {
  const { code, id, token } = saved;
  const { snap, gone } = useRoomState(code, { playerId: id, hostToken: token, intervalMs: 1000 });
  const left = useLeft(snap);
  const s = snap?.state ?? null;
  const [sel, setSel] = useState<{ round: number; choice: number; sent: boolean } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const selRef = useRef(sel);
  useEffect(() => {
    selRef.current = sel;
  }, [sel]);
  const [comment, setComment] = useState("");
  const synced = useRef(false);
  const snapRef = useRef<RoomState | null>(null);
  useEffect(() => {
    snapRef.current = s;
  });

  // robô e prêmio seguem o tema da sala, não o do aparelho
  const roomThemeId = s?.theme;
  useEffect(() => {
    if (isTheme(roomThemeId)) {
      onRoomTheme(roomThemeId);
      setMusic(musicOf(roomThemeId)); // a música também segue o tema da sala
    }
  }, [roomThemeId, onRoomTheme]);

  // sala encerrada, expirada ou jogador removido: volta ao menu
  useEffect(() => {
    if (gone) queueMicrotask(() => onLeave(true, "A sala foi encerrada."));
    else if (snap && snap.pid === id && !snap.state.me) queueMicrotask(() => onLeave(true, "Você não está mais nessa sala."));
  }, [gone, snap, id, onLeave]);

  // música no mesmo ponto em todos os celulares: o relógio é o do servidor
  useEffect(() => {
    if (!snap || synced.current || snap.state.sinceStartMs === null) return;
    if (!(["intro", "question", "reveal", "ranking"] as string[]).includes(snap.state.phase)) return;
    synced.current = true;
    audioInit();
    void musicStart();
    const elapsed = (snap.state.sinceStartMs + (performance.now() - snap.at)) / 1000;
    setTimeout(() => musicSeek(elapsed), 400);
  }, [snap]);

  const phaseKey = s ? s.phase + ":" + s.round : "";
  useEffect(() => {
    const st = snapRef.current;
    if (!st) return;
    if (st.phase === "theme") {
      // nova partida a caminho: zera a escolha da rodada e sincroniza a música de novo no início
      synced.current = false;
      queueMicrotask(() => {
        setSel(null);
        setNote(null);
      });
    }
    if (st.phase === "reveal" && st.reveal) {
      const ok = st.me?.correct === true;
      sfx(ok ? "ok" : "no");
      burst(ok);
      const c = roundComment({ right: st.reveal.rightCount, answered: st.answered, players: st.playersCount, avgLeft: st.reveal.avgLeft });
      queueMicrotask(() => setComment(c));
    } else if (st.phase === "final") {
      sfx("win");
    }
  }, [phaseKey]);

  async function pick(i: number) {
    if (!s || s.phase !== "question") return;
    const round = s.round;
    const next = { round, choice: i, sent: false };
    selRef.current = next;
    setSel(next);
    setNote(null);
    void send(round, i, 0);
  }
  // só vira "enviada" com a resposta confirmada pelo servidor; sem rede, tenta de novo enquanto houver tempo
  async function send(round: number, choice: number, tries: number) {
    const still = () => selRef.current?.round === round && selRef.current.choice === choice;
    try {
      const r = await fetch("/api/rooms/" + code + "/answer", { method: "POST", headers: JSON_H, body: JSON.stringify({ playerId: id, round, choice }) });
      if (!still()) return;
      if (r.ok) {
        setSel({ round, choice, sent: true });
        setNote(null);
        return;
      }
      if (r.status === 409) {
        setSel(null);
        setNote("O tempo acabou: essa resposta não valeu.");
        return;
      }
    } catch {}
    if (!still()) return;
    setNote("Sem internet. Tentando enviar de novo…");
    if (tries < 14) setTimeout(() => void send(round, choice, tries + 1), 1500);
  }
  async function act(action: "start" | "skip" | "end" | "continue") {
    if (!token) return;
    await fetch("/api/rooms/" + code + "/host", { method: "POST", headers: { ...JSON_H, "x-host-token": token }, body: JSON.stringify({ action }) }).catch(() => {});
  }
  // no final a sala não é apagada: os outros ainda estão vendo o ranking (ela some sozinha em 30 min)
  async function again(yes: boolean) {
    await fetch("/api/rooms/" + code + "/again", { method: "POST", headers: JSON_H, body: JSON.stringify({ playerId: id, again: yes }) }).catch(() => {});
    if (!yes) {
      onLeave(true);
      onExit();
    }
  }
  async function vote(theme: string) {
    await fetch("/api/rooms/" + code + "/vote", { method: "POST", headers: JSON_H, body: JSON.stringify({ playerId: id, theme }) }).catch(() => {});
  }
  async function finish(del: boolean) {
    if (token && del) await act("end");
    onLeave(true);
    onExit();
  }
  async function quit() {
    if (token && !window.confirm("Encerrar a sala? Todos saem do jogo.")) return;
    if (!token && !window.confirm("Sair da sala?")) return;
    // quem sai de verdade some da sala (apelido e vaga liberados, a rodada não espera por ele)
    if (!token) await fetch("/api/rooms/" + code + "/leave", { method: "POST", headers: JSON_H, body: JSON.stringify({ playerId: id }) }).catch(() => {});
    await finish(true);
  }

  const url = (typeof location !== "undefined" ? location.origin : "") + "/sala/" + code;
  const share = typeof navigator !== "undefined" && "share" in navigator;

  if (!s) {
    return (
      <section className="screen on">
        <div className="title">
          <p>Conectando…</p>
        </div>
      </section>
    );
  }
  const me = s.me;
  const choice = sel && sel.round === s.round ? sel.choice : me ? me.choice : null;
  const bar = (
    <div className="hostbar">
      {token && (s.phase === "reveal" || s.phase === "ranking") && <button onClick={() => void act("skip")}>Pular ⏭</button>}
      {s.phase !== "final" && <button onClick={() => void quit()}>{token ? "Encerrar sala" : "Sair"}</button>}
    </div>
  );

  if (s.phase === "lobby") {
    return (
      <section className="screen on" id="roomlobby">
        <div className="title">
          <h1>Sala {code}</h1>
          <p>
            {token ? "Passe este código para os amigos. Quando todos entrarem, toque em Iniciar." : "Você está dentro! Aguarde o criador da sala iniciar o jogo."}
          </p>
        </div>
        {token && (
          <div className="qrbox">
            <div className="roomcode">{code}</div>
            <QR text={url} label={"QR Code para entrar na sala " + code} />
            {share && (
              <button
                className="again"
                onClick={() => void navigator.share({ title: "PokéQuiz", text: "Entre na minha sala do PokéQuiz! Código: " + code, url }).catch(() => {})}
              >
                Compartilhar o convite
              </button>
            )}
          </div>
        )}
        <div className="card lobbycard">
          <h2>
            {s.playersCount} {s.playersCount === 1 ? "jogador" : "jogadores"} na sala
          </h2>
          <div className="chips">
            {s.players.map((p) => (
              <span key={p.id} className="chip">
                {p.avatar} {p.nick}
              </span>
            ))}
          </div>
          <p className="hint">{s.total} perguntas, sorteadas na hora.</p>
          {token ? (
            <button className="cta gold" disabled={!s.playersCount} onClick={() => void act("start")}>
              Iniciar o jogo
            </button>
          ) : (
            <p className="roomhint">Esperando o criador da sala iniciar…</p>
          )}
        </div>
        {bar}
      </section>
    );
  }

  if (s.phase === "intro") {
    return (
      <section className="screen on" id="roomintro">
        <div className="title bigtitle">
          <div className="rbbig">
            <Robot cls="big" talk={false} />
          </div>
          <h1>{s.round === s.total - 1 ? "Rodada final!" : "Rodada " + (s.round + 1)}</h1>
          <p>
            {s.round + 1} de {s.total}. Preparem-se!
          </p>
        </div>
        {bar}
      </section>
    );
  }

  if ((s.phase === "question" || s.phase === "reveal") && s.question) {
    const rv = s.reveal;
    return (
      <section className="screen on" id="roomq">
        <div className="top">
          <span className="who pc0">
            {me?.avatar} {me?.nick} · {s.round + 1}/{s.total}
          </span>
          <div className="scores">
            <span>{me?.score ?? 0} pts</span>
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
            <button
              key={i}
              className={"opt" + (rv ? (i === rv.correct ? " right" : " dim") : choice === i ? " sel" : choice !== null ? " dim" : "")}
              disabled={s.phase !== "question"}
              onClick={() => void pick(i)}
            >
              <span className="g" aria-hidden="true">
                {GLY[i]}
              </span>
              <span>{t}</span>
              {rv && <b className="cnt">{rv.counts[i]}</b>}
            </button>
          ))}
        </div>
        {!rv && (
          <p className="roomhint" role="status">
            {note ?? (choice === null ? "Escolha uma resposta. Vale quem for mais rápido!" : sel && sel.round === s.round && !sel.sent ? "Enviando a resposta…" : "Resposta enviada! Pode trocar até o tempo acabar.")}
            {" "}({s.answered} de {s.playersCount} responderam)
          </p>
        )}
        {rv && (
          <div className={"fb on " + (me?.correct ? "ok" : "no")} style={{ display: "block" }} role="status">
            <div className="rbsm">
              <Robot cls="sm" talk={false} />
            </div>
            <h2>{me?.correct ? "Acertou! +" + (me.points ?? 0) : choice === null ? "Faltou responder" : "Não foi dessa vez"}</h2>
            <p>{rv.explanation}</p>
            <p>
              {rv.rightCount} de {s.playersCount} acertaram. {comment}
            </p>
          </div>
        )}
        {bar}
      </section>
    );
  }

  if (s.phase === "ranking") {
    const inTop = s.players.some((p) => p.id === s.me?.pub && s.players.indexOf(p) < 10);
    return (
      <section className="screen on" id="roomrank">
        <div className="title">
          <h1>Ranking</h1>
          <p>
            Rodada {s.round + 1} de {s.total}
          </p>
        </div>
        <RoomBoard key={s.round} players={s.players} meId={s.me?.pub} />
        {!inTop && me && (
          <p className="roomhint">
            Você está em {medal(me.rank)} lugar com {me.score} pontos.
          </p>
        )}
        {bar}
      </section>
    );
  }

  if (s.phase === "theme" && s.themeVote) {
    const tv = s.themeVote;
    return (
      <section className="screen on" id="roomtheme">
        <div className="title">
          <h1>{tv.round === 2 ? "Empate! Votem de novo" : "Qual tema vamos jogar?"}</h1>
          <p>{tv.round === 2 ? "Só os temas empatados continuam na votação." : "Escolha o tema da próxima partida. Vence o mais votado."}</p>
        </div>
        <div className="timer" aria-hidden="true">
          <i style={{ transform: `scaleX(${Math.min(1, left / THEME_VOTE_MS)})` }} />
        </div>
        <div className="themevote">
          {THEMES.filter((t) => tv.candidates.includes(t.id)).map((t) => (
            <button key={t.id} className={"tv" + (tv.myVote === t.id ? " on" : "")} aria-pressed={tv.myVote === t.id} onClick={() => void vote(t.id)}>
              <span className="em">{t.emoji}</span>
              <b>{t.name}</b>
              <i className="n">{tv.counts[t.id] ?? 0}</i>
            </button>
          ))}
        </div>
        <p className="roomhint" role="status">
          {tv.myVote ? "Voto registrado! Pode trocar até acabar o tempo." : "Toque no tema que você quer."}
        </p>
      </section>
    );
  }

  if (s.phase === "picked" && s.picked) {
    const t = themeOf(isTheme(s.picked.theme) ? s.picked.theme : "pokemon");
    return (
      <section className="screen on" id="roompicked">
        <div className="title bigtitle">
          <div className="bigemoji" aria-hidden="true">
            {t.emoji}
          </div>
          <h1>{t.name}</h1>
          <p>{s.picked.tie ? "Empatou de novo, então eu sorteei entre os empatados!" : "Foi o tema mais votado!"} A partida já vai começar.</p>
        </div>
      </section>
    );
  }

  return <Final s={s} meId={s.me?.pub ?? ""} code={code} isHost={!!token} onAgain={(y) => void again(y)} onContinue={() => void act("continue")} onEnd={() => void quit()} />;
}

function Final({ s, meId, code, isHost, onAgain, onContinue, onEnd }: { s: RoomState; meId: string; code: string; isHost: boolean; onAgain: (yes: boolean) => void; onContinue: () => void; onEnd: () => void }) {
  const theme = resolveTheme(useTheme(), code);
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
  const all = useMemo(() => [...s.players].sort((a, b) => b.score - a.score || a.nick.localeCompare(b.nick)), [s.players]);
  const scores = all.map((p) => p.score);
  const winners = all.filter((p) => p.score === all[0]?.score).map((p) => p.avatar + " " + p.nick);
  const me = s.me;
  return (
    <section className="screen on" id="roomfinal">
      <div className="title">
        <div className="rbbig">
          <Robot cls="big" talk={false} />
        </div>
        <h1>Fim de jogo!</h1>
      </div>
      {ball !== "done" && (
        <div className="ballwrap">
          <div className={"ball bt-" + theme + (ball === "shake" ? " shake" : ball === "open" ? " open" : "")} aria-hidden="true">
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
              {all[0]?.score ?? 0} pontos.
              {me ? ` Você ficou em ${medal(me.rank)} lugar com ${me.score} pontos e ${me.hits} ${me.hits === 1 ? "acerto" : "acertos"}.` : ""}
            </p>
          </div>
          <div className="finalrank">
            {all.map((p) => (
              <div key={p.id} className={"frow" + (p.id === meId ? " w" : "")}>
                <span className="pos">{medal(rankOf(scores, p.score))}</span>
                <span className="nm">
                  {p.avatar} {p.nick}
                </span>
                <span className="hits">
                  {p.hits} {p.hits === 1 ? "acerto" : "acertos"}
                </span>
                <span className="sc">{p.score}</span>
              </div>
            ))}
          </div>
          {me?.again ? (
            <p className="roomhint" role="status">
              Você quer jogar de novo! Esperando os outros decidirem ({s.again?.yes ?? 0} de {s.again?.total ?? 0} já querem).
            </p>
          ) : (
            <button className="cta gold" onClick={() => onAgain(true)}>
              Jogar de novo
            </button>
          )}
          {isHost && (s.again?.yes ?? 0) > 0 && (s.again?.yes ?? 0) < (s.again?.total ?? 0) && (
            <button className="again" onClick={onContinue}>
              Seguir só com quem já decidiu
            </button>
          )}
          {isHost ? (
            <button className="again" onClick={onEnd}>
              Encerrar sala
            </button>
          ) : (
            <button className="again" onClick={() => onAgain(false)}>
              Sair
            </button>
          )}
        </>
      )}
    </section>
  );
}
