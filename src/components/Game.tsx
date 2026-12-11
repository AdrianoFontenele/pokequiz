"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Robot from "./Robot";
import Leaderboard from "./Leaderboard";
import {
  BUNDLED,
  GLY,
  TIME,
  K,
  buildOrder,
  clearGame,
  clearLocal,
  listNames,
  loadGame,
  loadLocal,
  medal,
  mergeDecks,
  orderOf,
  points,
  posLabel,
  rankMessage,
  saveGame,
  saveLocal,
  type Decks,
  type Item,
  type Player,
  type Question,
  type SavedGame,
} from "@/lib/game";
import { audioInit, burst, isMuted, isNatural, musicStart, onTalking, sfx, shush, speak, toggleMute, toggleNatural } from "@/lib/sound";
import { createFamily, fetchFamily, flushGames, loadQuestions, pushFamily, queueGame } from "@/lib/sync";

type Mode = "duo" | "friends";
type Screen = "intro" | "setup" | "game" | "end";
type Fb = { ok: boolean; title: string; text: string; retry: boolean; msg: string };
type G = {
  mode: Mode;
  names: string[];
  order: Item[];
  qi: number;
  score: number[];
  prev: number[];
  hits: number;
  tries: number;
  locked: boolean;
  disabled: number[];
  right: number;
  fb: Fb | null;
};
type EndInfo = {
  endp: string;
  rank: { i: number; win: boolean }[];
  score: number[];
  names: string[];
  first: boolean;
  title: string;
  msg: string;
  say: string;
};
type Splash = { h: string; p: string; cls: string } | null;
type Row = { n: string; a: string };
type InstallEvt = Event & { prompt: () => Promise<void> };

const STORY =
  "Oi, Sofia e Matias! Eu sou o Carvalhobot. Muito tempo atrás, o Professor Carvalho, o pesquisador de Pokémon, ficou sem tempo de aplicar as provas dos novos treinadores. Então ele juntou peças, uma faísca de energia do Pikachu e muita curiosidade, e criou um ajudante: eu! Minha missão é fazer a prova e abrir a Pokébola do prêmio pra quem mostrar que merece. Hoje a missão é de vocês!";
const PRIZE_MSG =
  "Vocês ganharam! O prêmio já está na conta da mamãe. Agora é só ir com ela na loja de cartinhas de Pokémon e comprar as cartas de vocês. Que venham as melhores cartas e muita sorte!";
const PRIZE_SAY =
  "Parabéns, Sofia e Matias! Vocês ganharam! E como prêmio, cento e cinquenta reais para cada um. O prêmio já está na conta da mamãe. Agora é só vocês irem junto com ela na loja de cartinhas de Pokémon e comprar as cartas de vocês. Que vocês consigam as melhores cartas e tenham muita sorte. Parabéns e feliz aniversário! Agora aproveite o jogo e jogue com seus amiguinhos!";

export default function Game() {
  const [ready, setReady] = useState(false);
  const [screen, setScreen] = useState<Screen>("intro");
  const [prizeSeen, setPrizeSeen] = useState(false);
  const [code, setCode] = useState<string | null>(null);
  const [g, setG] = useState<G | null>(null);
  const [splash, setSplash] = useState<Splash>(null);
  const [talk, setTalk] = useState(false);
  const [muted, setMuted] = useState(false);
  const [natural, setNatural] = useState(true);
  const [rows, setRows] = useState<Row[]>([]);
  const [end, setEnd] = useState<EndInfo | null>(null);
  const [ball, setBall] = useState<"idle" | "shake" | "open" | "done">("idle");
  const [sheet, setSheet] = useState(false);
  const [joinMsg, setJoinMsg] = useState("");
  const [joinVal, setJoinVal] = useState("");
  const [installEvt, setInstallEvt] = useState<InstallEvt | null>(null);
  const [ios, setIos] = useState(false);
  const [saved, setSaved] = useState<SavedGame | null>(null);

  const gRef = useRef<G | null>(null);
  const qsRef = useRef<Question[]>(BUNDLED);
  const decksRef = useRef<Decks>({ S: [], M: [] });
  const prizeRef = useRef(false);
  const codeRef = useRef<string | null>(null);
  const lastList = useRef<Player[]>([]);
  const lastMode = useRef<Mode | "">("");
  const rulesSeen = useRef(false);
  const timerId = useRef<ReturnType<typeof setInterval> | null>(null);
  const t0 = useRef(0);
  const barRef = useRef<HTMLDivElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const prizeEl = useRef<HTMLDivElement>(null);
  const splashClick = useRef<(() => void) | null>(null);
  const answerRef = useRef<(i: number) => void>(() => {});
  const splashAt = useRef(0);
  const mainRef = useRef<HTMLElement>(null);
  const splashEl = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);

  const commit = (next: G) => {
    gRef.current = next;
    setG(next);
  };
  // outra aba pode ter aberto a Pokébola: o "prêmio já visto" nunca volta de true para false
  const readPrize = useCallback(() => {
    try {
      if (!prizeRef.current && localStorage.getItem(K.prize) === "1") {
        prizeRef.current = true;
        setPrizeSeen(true);
      }
    } catch {}
  }, []);
  const persist = useCallback(() => {
    readPrize();
    saveLocal({ decks: decksRef.current, prizeSeen: prizeRef.current, code: codeRef.current });
  }, [readPrize]);

  /* ---------- sincronização (em segundo plano, nunca bloqueia o jogo) ---------- */
  const syncChain = useRef<Promise<void>>(Promise.resolve());
  const runSync = useCallback(async () => {
    if (!navigator.onLine) return;
    if (!codeRef.current) {
      const c = await createFamily();
      if (!c) return;
      codeRef.current = c;
      setCode(c);
      persist();
    }
    const remote = await fetchFamily(codeRef.current);
    if (remote && remote !== "notfound") {
      decksRef.current = mergeDecks(qsRef.current, decksRef.current, remote.decks);
      if (remote.prizeSeen && !prizeRef.current) {
        prizeRef.current = true;
        setPrizeSeen(true);
      }
      persist();
    }
    if (remote !== "notfound") await pushFamily(codeRef.current, prizeRef.current, decksRef.current);
    await flushGames(codeRef.current);
  }, [persist]);
  // Uma sincronização por vez: evita criar duas famílias ou sobrepor escritas.
  const syncNow = useCallback(() => {
    syncChain.current = syncChain.current.then(runSync).catch(() => {});
    return syncChain.current;
  }, [runSync]);

  useEffect(() => {
    queueMicrotask(() => {
      if (location.hash === "#reiniciar") {
        clearLocal();
        clearGame();
      }
      const l = loadLocal();
      decksRef.current = l.decks;
      prizeRef.current = l.prizeSeen;
      codeRef.current = l.code;
      setPrizeSeen(l.prizeSeen);
      setCode(l.code);
      setSaved(loadGame());
      const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
      setIos(/iPhone|iPad|iPod/.test(navigator.userAgent) && !standalone);
      setReady(true);
      void loadQuestions().then((qs) => {
        if (qs) qsRef.current = qs;
      });
      void syncNow();
    });
    onTalking(setTalk);
    const online = () => void syncNow();
    const beforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallEvt(e as InstallEvt);
    };
    // M4: outra aba mudou o prêmio ou o baralho
    const onStorage = (e: StorageEvent) => {
      if (e.key === K.prize && e.newValue === "1" && !prizeRef.current) {
        prizeRef.current = true;
        setPrizeSeen(true);
      }
      if (e.key === K.decks) decksRef.current = mergeDecks(qsRef.current, decksRef.current, loadLocal().decks);
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener("online", online);
    window.addEventListener("beforeinstallprompt", beforeInstall);
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      void navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("online", online);
      window.removeEventListener("beforeinstallprompt", beforeInstall);
    };
  }, [syncNow]);

  // M6: a cada troca de tela o foco vai para o conteúdo (leitor de tela e teclado)
  useEffect(() => {
    if (ready) mainRef.current?.focus({ preventScroll: true });
  }, [screen, ready]);
  useEffect(() => {
    if (splash) splashEl.current?.focus({ preventScroll: true });
  }, [splash]);
  useEffect(() => {
    if (!sheet) return;
    const prev = document.activeElement as HTMLElement | null;
    const el = sheetRef.current;
    el?.focus();
    const focusables = () => Array.from(el?.querySelectorAll<HTMLElement>("button, input")  ?? []).filter((x) => !(x as HTMLButtonElement).disabled);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return setSheet(false);
      if (e.key !== "Tab") return;
      const f = focusables();
      if (!f.length) return;
      const first = f[0];
      const last = f[f.length - 1];
      const at = document.activeElement;
      if (e.shiftKey && (at === first || at === el)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && at === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      prev?.focus?.();
    };
  }, [sheet]);

  /* ---------- telas ---------- */
  const show = (s: Screen) => {
    setScreen(s);
    window.scrollTo(0, 0);
  };

  const stopTimer = () => {
    if (timerId.current) clearInterval(timerId.current);
    timerId.current = null;
  };
  const resetBar = () => {
    if (barRef.current) barRef.current.style.transform = "scaleX(1)";
  };

  function runTimer() {
    stopTimer();
    t0.current = Date.now();
    resetBar();
    timerId.current = setInterval(() => {
      const left = Math.max(0, TIME - (Date.now() - t0.current) / 1000);
      if (barRef.current) barRef.current.style.transform = "scaleX(" + left / TIME + ")";
      if (left <= 0) {
        stopTimer();
        answerRef.current(-1);
      }
    }, 100);
  }

  function showSplash(h: string, p: string, cls: string, say: string, done: () => void) {
    stopTimer();
    resetBar();
    setSplash({ h, p, cls });
    splashAt.current = Date.now();
    let skipped = false;
    const go = () => {
      setSplash(null);
      splashClick.current = null;
      done();
    };
    speak(say, () => {
      if (!skipped) go();
    });
    splashClick.current = () => {
      if (Date.now() - splashAt.current < 700) return; // toque duplo em "Próxima" não pula a vez do próximo
      skipped = true;
      shush();
      go();
    };
  }

  function turnSplash(cur: G, done: () => void) {
    const it = cur.order[cur.qi];
    const n = cur.names[it.p];
    const tot = cur.score.reduce((a, b) => a + b, 0);
    let h: string;
    let p: string;
    if (cur.qi === 0) {
      h = "Sua vez, " + n + "!";
      p = (cur.mode === "duo" ? "Matias joga logo depois. " : "") + "Boa sorte, treinadores!";
    } else {
      h = cur.mode === "duo" ? (it.p ? "Agora é a vez do " + n + "!" : "Sua vez, " + n + "!") : "Agora é a vez de " + n + "!";
      p =
        cur.hits === 0
          ? "Ainda sem acertos, mas dá tempo de virar o jogo!"
          : "Vocês estão indo bem! Já são " + tot + " pontos e " + cur.hits + " " + (cur.hits === 1 ? "acerto" : "acertos") + ".";
    }
    showSplash(h, p, it.p % 2 ? "p2" : "", h + ". " + p, done);
  }

  function ask(cur: G) {
    const turn = () => turnSplash(cur, runTimer);
    if (cur.qi === 0 && !rulesSeen.current) {
      rulesSeen.current = true;
      const p =
        "São quatro perguntas para cada um. Os pontos vêm da resposta certa e da velocidade na escolha. Quem tiver mais pontos será o campeão! " +
        (cur.mode === "duo" ? "Mamãe, ajude o Matias na leitura da pergunta." : "Se precisar, peça ajuda a um adulto para ler a pergunta.");
      showSplash("Como funciona", p, "", "Como funciona. " + p, turn);
    } else turn();
  }

  function snapshot(cur: G) {
    saveGame({ mode: cur.mode, list: lastList.current, order: cur.order, qi: cur.qi, score: cur.score, prev: cur.prev, hits: cur.hits });
  }

  function resume() {
    if (!saved) return;
    audioInit();
    void musicStart();
    lastList.current = saved.list;
    lastMode.current = saved.mode;
    rulesSeen.current = true;
    const next: G = {
      mode: saved.mode,
      names: saved.list.map((x) => x.n),
      order: saved.order,
      qi: saved.qi,
      score: saved.score,
      prev: saved.prev,
      hits: saved.hits,
      tries: 0,
      locked: false,
      disabled: [],
      right: -1,
      fb: null,
    };
    setSaved(null);
    commit(next);
    show("game");
    ask(next);
  }

  function startGame(list: Player[], mode: Mode) {
    setSaved(null);
    audioInit();
    void musicStart();
    lastList.current = list;
    const built = buildOrder(qsRef.current, decksRef.current, list);
    decksRef.current = built.decks;
    persist();
    if (mode !== lastMode.current) {
      rulesSeen.current = false;
      lastMode.current = mode;
    }
    const zeros = list.map(() => 0);
    const next: G = {
      mode,
      names: list.map((x) => x.n),
      order: built.order,
      qi: 0,
      score: zeros,
      prev: zeros,
      hits: 0,
      tries: 0,
      locked: false,
      disabled: [],
      right: -1,
      fb: null,
    };
    commit(next);
    snapshot(next);
    show("game");
    ask(next);
  }

  const start = () =>
    startGame(
      [
        { n: "Sofia", a: 12 },
        { n: "Matias", a: 9 },
      ],
      "duo",
    );

  function openSetup() {
    if (!rows.length)
      setRows([
        { n: "Sofia", a: "12" },
        { n: "Matias", a: "9" },
      ]);
    show("setup");
  }
  function goFriends() {
    const list = rows.map((r, i) => {
      const n = r.n.trim() || "Jogador " + (i + 1);
      let a = parseInt(r.a, 10);
      if (!(a > 0)) a = 10;
      return { n, a };
    });
    startGame(list, "friends");
  }

  function answer(i: number) {
    const cur = gRef.current;
    if (!cur || cur.locked || cur.fb?.retry) return;
    const it = cur.order[cur.qi];
    const who = cur.names[it.p];
    stopTimer();
    const left = Math.max(0, TIME - (Date.now() - t0.current) / 1000);
    if (i === it.a) {
      const pts = points(left, cur.tries > 0);
      const score = cur.score.slice();
      score[it.p] += pts;
      burst(true);
      sfx("ok");
      const msg = rankMessage(cur.prev, score, cur.names);
      const title = "Acertou, " + who + "! +" + pts;
      commit({ ...cur, score, hits: cur.hits + 1, locked: true, right: it.a, fb: { ok: true, title, text: it.e, retry: false, msg } });
      speak(title + ". " + it.e + (msg ? " " + msg : ""));
    } else if (cur.tries === 0) {
      burst(false);
      sfx("no");
      const title = i < 0 ? "O tempo acabou, " + who + "!" : "Quase, " + who + "!";
      const text = "Dica: " + it.h + " Tente de novo, vale metade dos pontos.";
      commit({ ...cur, tries: 1, disabled: i >= 0 ? [...cur.disabled, i] : cur.disabled, fb: { ok: false, title, text, retry: true, msg: "" } });
      speak(title + ". " + text);
      t0.current = Date.now();
    } else {
      burst(false);
      sfx("no");
      const msg = rankMessage(cur.prev, cur.score, cur.names);
      const title = "Não foi dessa vez, " + who;
      commit({ ...cur, locked: true, right: it.a, fb: { ok: false, title, text: it.e, retry: false, msg } });
      speak(title + ". " + it.e + (msg ? " " + msg : ""));
    }
  }
  useEffect(() => {
    answerRef.current = answer;
  });

  useEffect(() => {
    if (!g?.fb) return;
    const t = setTimeout(() => nextRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }), 450);
    return () => clearTimeout(t);
  }, [g?.fb]);

  function next() {
    const cur = gRef.current;
    if (!cur) return;
    shush();
    if (cur.fb?.retry) {
      commit({ ...cur, fb: null });
      runTimer();
      return;
    }
    const qi = cur.qi + 1;
    if (qi >= cur.order.length) finish(cur);
    else {
      const nx: G = { ...cur, qi, tries: 0, locked: false, prev: cur.score.slice(), disabled: [], right: -1, fb: null };
      commit(nx);
      snapshot(nx);
      ask(nx);
    }
  }

  function finish(cur: G) {
    readPrize();
    show("end");
    const { score, names, mode, hits } = cur;
    const total = cur.order.length;
    const mx = Math.max(...score);
    const win = score.map((v, i) => (v === mx ? i : -1)).filter((i) => i >= 0);
    let txt: string;
    let first = false;
    let title = "Parabéns, treinadores!";
    let msg = "Vocês mandaram muito bem na prova do Professor Carvalhobot. Joguem de novo e descubram quem vira o campeão!";
    if (mode === "duo") {
      txt =
        win.length > 1
          ? "Empate! Sofia e Matias são Treinadores Mestres."
          : (win[0] === 0 ? "Sofia é a campeã!" : "Matias é o campeão!") + " Mas a Pokébola abre pros dois.";
      title = "Parabéns, Sofia e Matias!";
      if (!prizeRef.current) {
        first = true;
        msg = PRIZE_MSG;
      } else msg = "Vocês mandaram muito bem na prova do Professor Carvalhobot. Joguem de novo ou chamem os amiguinhos!";
    } else {
      txt = (win.length > 1 ? "Empate entre " + listNames(win.map((i) => names[i])) + "!" : names[win[0]] + " venceu a prova!") + " Todos abrem a Pokébola.";
    }
    const endp = txt + " Vocês acertaram " + hits + " de " + total + ".";
    setEnd({
      endp,
      rank: orderOf(score).map((i) => ({ i, win: win.includes(i) })),
      score,
      names,
      first,
      title,
      msg,
      say: first ? PRIZE_SAY : title + " " + msg,
    });
    setBall("idle");
    speak("Prova concluída! " + endp);
    persist();
    clearGame();
    queueGame({ familyCode: codeRef.current, mode, playersCount: names.length, hits, total });
    void syncNow();
  }

  function openBall() {
    setBall("shake");
    speak("Vamos ver o que tem na Pokébola!");
    setTimeout(() => {
      setBall("open");
      sfx("win");
      setTimeout(() => {
        setBall("done");
        if (gRef.current?.mode === "duo" && !prizeRef.current) {
          prizeRef.current = true;
          setPrizeSeen(true);
          persist();
          void syncNow();
        }
        setEnd((e) => {
          if (e) speak(e.say);
          return e;
        });
      }, 850);
    }, 1300);
  }
  useEffect(() => {
    if (ball === "done") prizeEl.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [ball]);

  async function join() {
    const c = joinVal.replace(/[^a-z0-9]/gi, "").toUpperCase();
    if (!/^[A-HJ-NP-Z2-9]{6}$/.test(c)) {
      setJoinMsg("O código tem 6 letras e números. Não usamos 0, O, 1 nem I.");
      return;
    }
    setJoinMsg("Procurando…");
    const remote = await fetchFamily(c);
    if (remote === "notfound") return setJoinMsg("Não achei esse código.");
    if (!remote) return setJoinMsg("Sem internet agora. Tente de novo mais tarde.");
    codeRef.current = c;
    setCode(c);
    decksRef.current = mergeDecks(qsRef.current, decksRef.current, remote.decks);
    if (remote.prizeSeen) {
      prizeRef.current = true;
      setPrizeSeen(true);
    }
    persist();
    await pushFamily(c, prizeRef.current, decksRef.current);
    setJoinMsg("Pronto! Este aparelho agora usa o código " + c + ".");
    setJoinVal("");
  }

  const setRow = (i: number, k: keyof Row, v: string) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, [k]: v } : r)));

  if (!ready) return null;
  const cur = g && g.order[g.qi];
  const total = g ? g.order.length : 8;

  return (
    <>
      <div
        ref={splashEl}
        className={"splash" + (splash ? " on" : "")}
        id="splash"
        role="button"
        tabIndex={splash ? 0 : -1}
        aria-hidden={!splash}
        aria-label={splash ? splash.h + ". " + splash.p + " Toque para continuar." : undefined}
        onClick={() => splashClick.current?.()}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            splashClick.current?.();
          }
        }}
      >
        <div id="rbsplash">
          <Robot cls="big" talk={talk} />
        </div>
        <h2 className={splash?.cls ?? ""}>{splash?.h}</h2>
        <p>{splash?.p}</p>
      </div>
      <main ref={mainRef} tabIndex={-1}>
        {screen === "intro" && (
          <section className="screen on" id="intro">
            <button className="gear" aria-label="Configurações" onClick={() => setSheet(true)}>
              ⚙️
            </button>
            <div className="title">
              <div id="rbintro">
                <Robot talk={talk} />
              </div>
              <h1>A Prova do Professor Carvalhobot</h1>
              {prizeSeen ? (
                <p className="story" id="welcome">
                  Oi de novo, treinadores! Eu sou o Carvalhobot. Quem vai encarar a prova hoje?
                </p>
              ) : (
                <>
                  <p className="story" id="story">
                    {STORY}
                  </p>
                  <button
                    className="listen"
                    onClick={() => {
                      audioInit();
                      void musicStart();
                      speak(STORY);
                    }}
                  >
                    🔊 Ouvir a minha história
                  </button>
                </>
              )}
            </div>
            <div className="card duo">
              <div className="pl p1">
                <b>Sofia</b>
                <small>vai primeiro</small>
              </div>
              <div className="pl p2">
                <b>Matias</b>
                <small>joga depois</small>
              </div>
              <p className="hint">
                Quatro perguntas para cada um. Os pontos vêm da resposta certa e da velocidade. Quem tiver mais pontos será o campeão. Errou? Tem mais uma chance.
              </p>
              {saved && (
                <button className="cta gold" onClick={resume}>
                  Continuar a partida
                </button>
              )}
              <button className="cta" onClick={start}>
                {prizeSeen ? (saved ? "Nova partida com Sofia e Matias" : "Jogar com Sofia e Matias") : saved ? "Nova partida" : "Começar a prova"}
              </button>
              {prizeSeen && (
                <button className="friendsbtn" onClick={openSetup}>
                  Jogar com amigos
                </button>
              )}
            </div>
            {installEvt && (
              <button
                className="install"
                onClick={async () => {
                  await installEvt.prompt();
                  setInstallEvt(null);
                }}
              >
                Instalar app
              </button>
            )}
            {ios && <p className="iosdica">Para instalar: toque em Compartilhar e depois em Adicionar à Tela de Início.</p>}
          </section>
        )}

        {screen === "setup" && (
          <section className="screen on" id="setup">
            <div className="title">
              <h1>Quem vai jogar?</h1>
              <p>
                Escreva o nome e a idade de cada treinador. Até 9 anos, as perguntas são mais fáceis. De 10 anos em diante, mais difíceis. O jogo é todo no
                mesmo celular: passem de mão em mão a cada vez.
              </p>
            </div>
            <div className="card">
              <div id="rows">
                {rows.map((r, i) => (
                  <div className="prow" key={i}>
                    <input className="pn" maxLength={14} autoComplete="off" placeholder="Nome" aria-label="Nome do jogador" value={r.n} onChange={(e) => setRow(i, "n", e.target.value)} />
                    <input
                      className="pa"
                      type="number"
                      inputMode="numeric"
                      min={4}
                      max={16}
                      placeholder="Idade"
                      aria-label="Idade"
                      value={r.a}
                      onChange={(e) => setRow(i, "a", e.target.value)}
                    />
                    <button type="button" aria-label="Remover jogador" onClick={() => rows.length > 2 && setRows(rows.filter((_, j) => j !== i))}>
                      ✕
                    </button>
                  </div>
                ))}
              </div>
              {rows.length < 6 && (
                <button className="addbtn" onClick={() => setRows([...rows, { n: "", a: "" }])}>
                  + Adicionar jogador
                </button>
              )}
              <button className="cta" onClick={goFriends}>
                Começar a prova
              </button>
            </div>
            <button className="again" onClick={() => show("intro")}>
              Voltar
            </button>
          </section>
        )}

        {screen === "game" && g && cur && (
          <section className="screen on" id="game">
            <div className="top">
              <span className={"who pc" + (cur.p % 6)} id="who">
                {(g.mode === "duo" ? (cur.p ? "Vez do " : "Vez da ") : "Vez de ") + g.names[cur.p] + " (" + (g.qi + 1) + "/" + total + ")"}
              </span>
              <div className="scores">
                {g.names.map((n, i) => (
                  <span key={i}>
                    {n} {g.score[i]}
                  </span>
                ))}
              </div>
            </div>
            <div className="prog" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={g.hits} aria-label="Acertos">
              <i style={{ width: (g.hits / total) * 100 + "%" }} />
              <em>
                {g.hits} de {total} acertos
              </em>
            </div>
            <div className="timer" aria-hidden="true">
              <i ref={barRef} />
            </div>
            <div className="q" role="heading" aria-level={2}>
              {cur.q}
            </div>
            <div className="opts">
              {cur.o.map((t, i) => (
                <button
                  key={i}
                  className={"opt" + (g.locked ? (i !== g.right ? " dim" : " right") : g.disabled.includes(i) || g.fb?.retry ? " dim" : "")}
                  disabled={g.disabled.includes(i) || !!g.fb?.retry}
                  onClick={() => answer(i)}
                >
                  <span className="g" aria-hidden="true">
                    {GLY[i]}
                  </span>
                  <span>{t}</span>
                </button>
              ))}
            </div>
            <div className="sr" role="status" aria-live="polite">
              {g.fb ? g.fb.title + ". " + g.fb.text : ""}
            </div>
            <div className={"fb" + (g.fb ? " on " + (g.fb.ok ? "ok" : "no") : "")} id="fb">
              <div id="rbfb">
                <Robot cls="sm" talk={talk} />
              </div>
              {g.fb && (
                <>
                  <h2>{g.fb.title}</h2>
                  <p>{g.fb.text}</p>
                  <div className="lbmsg">{g.fb.msg}</div>
                  {!g.fb.retry && <Leaderboard key={g.qi} names={g.names} prev={g.prev} score={g.score} />}
                  <button className="cta gold" ref={nextRef} onClick={next}>
                    {g.fb.retry ? "Tentar de novo" : g.qi === total - 1 ? "Ver resultado" : "Próxima"}
                  </button>
                </>
              )}
            </div>
          </section>
        )}

        {screen === "end" && end && (
          <section className="screen on" id="end">
            <div className="title">
              <div id="rbend">
                <Robot talk={talk} />
              </div>
              <h1>Prova concluída!</h1>
              <p>{end.endp}</p>
            </div>
            <div className="rank">
              {end.rank.map(({ i, win }) => (
                <div key={i} className={win ? "w" : ""}>
                  <small>
                    {medal(posLabel(end.score, i))} {end.names[i]}
                  </small>
                  <b>{end.score[i]}</b>
                </div>
              ))}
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
            {ball === "idle" && (
              <button className="cta" onClick={openBall}>
                Abrir a Pokébola
              </button>
            )}
            {ball === "done" && (
              <div className="prize on" ref={prizeEl}>
                <div id="rbprize">
                  <Robot cls="sm" talk={talk} />
                </div>
                <h2>{end.title}</h2>
                {end.first && (
                  <>
                    <div className="amt">R$ 150</div>
                    <h2 style={{ fontSize: "1.6rem" }}>para cada um</h2>
                  </>
                )}
                <p className="msg">{end.msg}</p>
                {end.first && <p className="bday">Feliz aniversário! 🎂</p>}
                {end.first && <p className="msg friendsmsg">Agora aproveite o jogo e jogue com seus amiguinhos!</p>}
              </div>
            )}
            {ball === "done" && (
              <>
                {prizeSeen && (
                  <button className="cta gold" onClick={openSetup}>
                    Jogar com amiguinhos
                  </button>
                )}
                <button
                  className="cta"
                  onClick={() => {
                    shush();
                    if (g?.mode === "duo") start();
                    else startGame(lastList.current, "friends");
                  }}
                >
                  {g?.mode === "duo" ? "Jogar de novo com Sofia e Matias" : "Jogar de novo com os mesmos"}
                </button>
                <button
                  className="again"
                  onClick={() => {
                    shush();
                    show("intro");
                  }}
                >
                  Início
                </button>
              </>
            )}
          </section>
        )}
      </main>

      <button
        className="mute"
        aria-label="Ligar ou desligar a voz do professor"
        onClick={() => {
          setMuted(toggleMute());
        }}
      >
        {muted || isMuted() ? "🔇" : "🔊"}
      </button>
      <button
        className="mute vox"
        onClick={() => {
          setNatural(toggleNatural());
        }}
      >
        {natural && isNatural() ? "Voz: natural" : "Voz: robô"}
      </button>


      {sheet && (
        <div className="sheet" role="dialog" aria-modal="true" aria-label="Configurações" ref={sheetRef} tabIndex={-1}>
          <div className="card">
            <h2>Configurações</h2>
            <small>
              Este é o código da sua família. Ele guarda o prêmio já aberto e as perguntas já usadas. Para jogar em outro celular, entre com o mesmo código lá.
            </small>
            <div className="code">{code ?? "······"}</div>
            {!code && <small>O código aparece quando houver internet.</small>}
            <small>Entrar com um código de outro aparelho:</small>
            <div className="row">
              <input value={joinVal} autoComplete="off" autoCapitalize="characters" aria-label="Código da família" onChange={(e) => setJoinVal(e.target.value.replace(/[^a-z0-9]/gi, "").toUpperCase().slice(0, 6))} />
              <button onClick={join}>Entrar</button>
            </div>
            {joinMsg && <small className={/^Pronto/.test(joinMsg) ? "" : "err"}>{joinMsg}</small>}
            {installEvt && (
              <button
                className="friendsbtn"
                onClick={async () => {
                  await installEvt.prompt();
                  setInstallEvt(null);
                }}
              >
                Instalar app
              </button>
            )}
            {ios && <small>Para instalar no iPhone: toque em Compartilhar e depois em Adicionar à Tela de Início.</small>}
            <button className="close" onClick={() => setSheet(false)}>
              Fechar
            </button>
          </div>
        </div>
      )}
    </>
  );
}
