"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Robot from "./Robot";
import Leaderboard from "./Leaderboard";
import RoomPlay from "./RoomPlay";
import { ThemeCtx } from "./ThemeCtx";
import { ROOM_CODE_RE } from "@/lib/room";
import { THEMES, THEME_KEY, bundledFor, isTheme, musicOf, resolveTheme, themeOf, type ThemeId } from "@/lib/themes";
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
import { audioInit, burst, isMuted, isNatural, musicStart, onTalking, setMusic, sfx, shush, speak, toggleMute, toggleNatural } from "@/lib/sound";
import { flushGames, loadQuestions, queueGame } from "@/lib/sync";

type Mode = "duo" | "friends";
type Screen = "intro" | "setup" | "game" | "end" | "multi";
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
  "Vocês ganharam! O prêmio já está na conta do papai e da mamãe. Agora é só ir com o papai e a mamãe na loja de cartinhas de Pokémon e comprar as cartas de vocês. Que venham as melhores cartas e muita sorte!";
const PRIZE_SAY =
  "Parabéns, Sofia e Matias! Vocês ganharam! E como prêmio, cento e cinquenta reais para cada um. O prêmio já está na conta do papai e da mamãe. Agora é só vocês irem junto com o papai e a mamãe na loja de cartinhas de Pokémon e comprar as cartas de vocês. Que vocês consigam as melhores cartas e tenham muita sorte. Parabéns e feliz aniversário! Agora aproveite o jogo e jogue com seus amiguinhos!";

export default function Game({ initialRoom }: { initialRoom?: string }) {
  const [ready, setReady] = useState(false);
  const [screen, setScreen] = useState<Screen>("intro");
  const [prizeSeen, setPrizeSeen] = useState(false);
  const [prizeSeed, setPrizeSeed] = useState("0");
  const [g, setG] = useState<G | null>(null);
  const [splash, setSplash] = useState<Splash>(null);
  const [talk, setTalk] = useState(false);
  const [muted, setMuted] = useState(false);
  const [natural, setNatural] = useState(true);
  const [rows, setRows] = useState<Row[]>([]);
  const [end, setEnd] = useState<EndInfo | null>(null);
  const [ball, setBall] = useState<"idle" | "shake" | "open" | "done">("idle");
  const [installEvt, setInstallEvt] = useState<InstallEvt | null>(null);
  const [ios, setIos] = useState(false);
  const [saved, setSaved] = useState<SavedGame | null>(null);
  const [roomCode, setRoomCode] = useState<string | null>(null);
  // sala em andamento neste aparelho: dá para voltar para ela depois de recarregar a página
  const readRoomCode = useCallback(() => {
    try {
      const s = JSON.parse(localStorage.getItem("pokequiz_room_cur") ?? "null") as { code?: string; at?: number } | null;
      const ok = !!s && typeof s.code === "string" && ROOM_CODE_RE.test(s.code) && typeof s.at === "number" && Date.now() - s.at < 6 * 3600 * 1000;
      setRoomCode(ok ? s!.code! : null);
    } catch {
      setRoomCode(null);
    }
  }, []);

  const gRef = useRef<G | null>(null);
  const [theme, setTheme] = useState<ThemeId>("pokemon");
  const [pickOpen, setPickOpen] = useState(false);
  const themeRef = useRef<ThemeId>("pokemon");
  const qsRef = useRef<Question[]>(BUNDLED);
  const decksRef = useRef<Decks>({ S: [], M: [] });
  const prizeRef = useRef(false);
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
    saveLocal({ decks: decksRef.current, prizeSeen: prizeRef.current });
  }, [readPrize]);

  /* ---------- resultados agregados: envio em segundo plano, nunca bloqueia o jogo ---------- */
  const syncNow = useCallback(() => flushGames().catch(() => {}), []);

  useEffect(() => {
    queueMicrotask(() => {
      if (location.hash === "#reiniciar") {
        // pede confirmação: um link com #reiniciar não pode apagar o vínculo da família sem querer
        if (window.confirm("Apagar o progresso deste aparelho?")) {
          clearLocal();
          clearGame();
        }
        history.replaceState(null, "", location.pathname + location.search);
      }
      const l = loadLocal();
      decksRef.current = l.decks;
      prizeRef.current = l.prizeSeen;
      setPrizeSeen(l.prizeSeen);
      setSaved(loadGame());
      readRoomCode();
      const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
      setIos(/iPhone|iPad|iPod/.test(navigator.userAgent) && !standalone);
      setReady(true);
      if (initialRoom) {
        setScreen("multi");
      }
      let th: ThemeId = "pokemon";
      try {
        const v = localStorage.getItem(THEME_KEY);
        if (isTheme(v)) th = v;
      } catch {}
      themeRef.current = th;
      setTheme(th);
      qsRef.current = bundledFor(th);
      setMusic(musicOf(th));
      setPrizeSeed(String(Math.random()));
      void loadQuestions(th).then((qs) => {
        if (qs && themeRef.current === th) qsRef.current = qs;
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
      if (e.key === K.decks) decksRef.current = loadLocal().decks;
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
  }, [syncNow, initialRoom, readRoomCode]);

  // M6: a cada troca de tela o foco vai para o conteúdo (leitor de tela e teclado)
  useEffect(() => {
    if (ready) mainRef.current?.focus({ preventScroll: true });
  }, [screen, ready]);
  useEffect(() => {
    if (splash) splashEl.current?.focus({ preventScroll: true });
  }, [splash]);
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
        (cur.mode === "duo" ? "Papai e mamãe, ajudem o Matias na leitura da pergunta." : "Se precisar, peça ajuda a um adulto para ler a pergunta.");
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

  /** Encerra a partida no meio (só da segunda partida em diante: a primeira é a presente a Sofia e Matias, até o prêmio ser visto): esquece o andamento e volta à tela principal (sem contar resultado, sem prêmio). */
  function endGame() {
    if (!window.confirm("Encerrar esta partida? O andamento será apagado e você volta à tela principal.")) return;
    stopTimer();
    shush();
    setSplash(null);
    splashClick.current = null;
    gRef.current = null;
    setG(null);
    clearGame();
    setSaved(null);
    show("intro");
  }

  /** "Nova partida": esquece a partida parada e volta à tela inicial com todas as opções (Sofia e Matias, amigos, vários celulares e tema). */
  function discardSaved() {
    clearGame();
    setSaved(null);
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

  function chooseTheme(id: ThemeId) {
    themeRef.current = id;
    setTheme(id);
    setPickOpen(false);
    try {
      localStorage.setItem(THEME_KEY, id);
    } catch {}
    qsRef.current = bundledFor(id);
    setMusic(musicOf(id));
    void loadQuestions(id).then((qs) => {
      if (qs && themeRef.current === id) qsRef.current = qs;
    });
    speak(themeOf(id).name + "! Vamos jogar?");
  }
  function openRoom() {
    audioInit();
    void musicStart();
    show("multi");
  }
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
          : (win[0] === 0 ? "Sofia é a campeã!" : "Matias é o campeão!") + " Mas " + themeOf(resolveTheme(theme, prizeSeed)).prize.a + " abre pros dois.";
      title = "Parabéns, Sofia e Matias!";
      if (!prizeRef.current) {
        first = true;
        msg = PRIZE_MSG;
      } else msg = "Vocês mandaram muito bem na prova do Professor Carvalhobot. Joguem de novo ou chamem os amiguinhos!";
    } else {
      txt = (win.length > 1 ? "Empate entre " + listNames(win.map((i) => names[i])) + "!" : names[win[0]] + " venceu a prova!") + " Todos abrem " + themeOf(resolveTheme(theme, prizeSeed)).prize.a + ".";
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
    queueGame({ mode, playersCount: names.length, hits, total });
    void syncNow();
  }

  function openBall() {
    setBall("shake");
    speak("Vamos ver o que tem " + (resolveTheme(theme, prizeSeed) === "yyh" ? "no " : "na ") + themeOf(resolveTheme(theme, prizeSeed)).prize.a.replace(/^(a|o) /, "") + "!");
    setTimeout(() => {
      setBall("open");
      sfx("win");
      setTimeout(() => {
        setBall("done");
        if (gRef.current?.mode === "duo" && !prizeRef.current) {
          prizeRef.current = true;
          setPrizeSeen(true);
          persist();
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

  const setRow = (i: number, k: keyof Row, v: string) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, [k]: v } : r)));

  if (!ready) return null;
  const cur = g && g.order[g.qi];
  const total = g ? g.order.length : 8;

  return (
    <ThemeCtx.Provider value={theme}>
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
                <>
                  <p className="hint" role="status">
                    Tem uma partida parada no meio. Quer continuar de onde parou ou começar uma nova?
                  </p>
                  <button className="cta gold" onClick={resume}>
                    Continuar a partida
                  </button>
                  <button className="cta" onClick={discardSaved}>
                    Nova partida
                  </button>
                </>
              )}
              {!saved && prizeSeen && roomCode && (
                <button className="cta gold" onClick={openRoom}>
                  Voltar para a sala {roomCode}
                </button>
              )}
              {!saved && (
                <button className="cta" onClick={start}>
                  {prizeSeen ? "Jogar com Sofia e Matias" : "Começar a prova"}
                </button>
              )}
              {prizeSeen && !saved && (
                <div className="choose">
                  <button onClick={openSetup}>
                    <b>Jogar em um aparelho</b>
                    <small>Todos no mesmo celular, um de cada vez. Cada um escreve o nome e a idade.</small>
                  </button>
                  <button onClick={openRoom}>
                    <b>Jogar em vários celulares</b>
                    <small>Cada um no seu celular, ao mesmo tempo. Uma pessoa cria a sala e os outros entram com o código.</small>
                  </button>
                </div>
              )}
              {prizeSeen && !saved && (
                <div className="themes">
                  <button className="themebtn" aria-expanded={pickOpen} onClick={() => setPickOpen((o) => !o)}>
                    🎨 Trocar de tema <small>(agora: {themeOf(theme).name})</small>
                  </button>
                  {pickOpen && (
                    <div className="themelist">
                      {THEMES.filter((t) => t.id !== theme).map((t) => (
                        <button key={t.id} onClick={() => chooseTheme(t.id)}>
                          <b>
                            {t.emoji} {t.name}
                          </b>
                          <small>{t.blurb}</small>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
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

        {screen === "multi" && <RoomPlay theme={theme} initialCode={initialRoom} onExit={() => {
              show("intro");
              readRoomCode();
            }} />}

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
            {prizeSeen && (
              <button className="again quit" onClick={endGame}>
                Encerrar partida
              </button>
            )}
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
                <div className={"ball bt-" + resolveTheme(theme, prizeSeed) + (ball === "shake" ? " shake" : ball === "open" ? " open" : "")} aria-hidden="true">
                  <div className="h t" />
                  <div className="h b" />
                  <div className="band" />
                  <div className="btn" />
                </div>
              </div>
            )}
            {ball === "idle" && (
              <button className="cta" onClick={openBall}>
                Abrir {themeOf(resolveTheme(theme, prizeSeed)).prize.a}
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
                  <button
                    className="cta gold"
                    onClick={() => {
                      shush();
                      show("intro");
                    }}
                  >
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


    </ThemeCtx.Provider>
  );
}
