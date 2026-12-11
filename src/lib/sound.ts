/* Voz (Web Speech), música de fundo e efeitos (Web Audio). Só roda no navegador. */

let AC: AudioContext | null = null;
let master: GainNode | null = null;
let duck: GainNode | null = null;
let musicOn = false;
let musicKey = "/fundo.m4a";
let tracks: string[] = ["/fundo.m4a"];
let musicNode: AudioBufferSourceNode | null = null;
const bufs = new Map<string, AudioBuffer>();
let musicOffset = 0;
let chipTimer: ReturnType<typeof setInterval> | null = null;
let mStep = 0;
let mNext = 0;

let natural = true;
let muted = false;
let ptVoice: SpeechSynthesisVoice | null = null;
let gen = 0;
let pending: (() => void) | null = null; // fala em andamento que ainda vai continuar o fluxo do jogo
let talkingCb: (on: boolean) => void = () => {};

const SS: SpeechSynthesis | null = typeof window !== "undefined" && "speechSynthesis" in window ? window.speechSynthesis : null;

export function onTalking(cb: (on: boolean) => void) {
  talkingCb = cb;
}
export const isMuted = () => muted;
export const isNatural = () => natural;

function pickVoice() {
  if (!SS) return;
  const v = SS.getVoices().filter((x) => /^pt/i.test(x.lang));
  const score = (x: SpeechSynthesisVoice) => {
    const n = x.name + " ";
    let r = 0;
    if (/^pt[-_]BR/i.test(x.lang)) r += 10;
    if (/natural|neural|online/i.test(n)) r += 8;
    if (/premium|enhanced|siri/i.test(n)) r += 6;
    if (/google|luciana|felipe|francisca|antonio|thalita|microsoft/i.test(n)) r += 3;
    return r;
  };
  v.sort((a, b) => score(b) - score(a));
  ptVoice = v[0] ?? null;
}
if (SS) {
  pickVoice();
  SS.onvoiceschanged = pickVoice;
}

function talking(on: boolean) {
  if (AC && duck) duck.gain.setTargetAtTime(on ? 0.18 : 0.6, AC.currentTime, 0.12);
  talkingCb(on);
}

export function shush() {
  gen++;
  pending = null;
  if (SS) SS.cancel();
  talking(false);
}

/* Quebra o texto em frases curtas. Navegadores como o Chrome cortam falas longas
   no meio, e fatiar também deixa o robô terminar tudo sem pressa. */
function chunks(text: string): string[] {
  const out: string[] = [];
  for (const s of text.split(/(?<=[.!?…])\s+/)) {
    let rest = s.trim();
    while (rest.length > 160) {
      const cut = rest.lastIndexOf(", ", 160);
      const at = cut > 40 ? cut + 1 : rest.lastIndexOf(" ", 160);
      out.push(rest.slice(0, at).trim());
      rest = rest.slice(at).trim();
    }
    if (rest) out.push(rest);
  }
  return out;
}

export function speak(text: string, cb?: () => void) {
  const mine = ++gen;
  let done = false;
  const fin = () => {
    if (done) return;
    done = true;
    if (pending === fin) pending = null;
    talking(false);
    // se outra fala (ou o botão de silenciar) tomou a vez, esta não continua o fluxo
    if (cb && mine === gen) cb();
  };
  pending = cb ? fin : null;
  if (muted || !SS) {
    // sem voz, dá tempo de ler: proporcional ao texto (mínimo 1,9 s)
    setTimeout(fin, Math.max(1900, text.length * 70));
    return fin;
  }
  try {
    SS.cancel();
    const parts = chunks(text);
    let started = false;
    parts.forEach((part, i) => {
      const u = new SpeechSynthesisUtterance(part);
      u.lang = "pt-BR";
      if (ptVoice) u.voice = ptVoice;
      u.pitch = natural ? 1.05 : 0.6;
      u.rate = natural ? 1 : 0.95;
      u.onstart = () => {
        started = true;
        talking(true);
      };
      const last = i === parts.length - 1;
      u.onend = () => {
        if (last) setTimeout(fin, 500);
      };
      u.onerror = (e) => {
        if (e.error === "canceled" || e.error === "interrupted") return; // fomos nós que cortamos
        if (last) setTimeout(fin, 800);
      };
      SS.speak(u);
    });
    // se a voz nunca começar (bloqueada pelo navegador), segue sem travar o jogo
    setTimeout(() => {
      if (!started) fin();
    }, 3000);
    // rede de segurança proporcional ao tamanho do texto, nunca corta uma fala em andamento
    setTimeout(fin, 6000 + text.length * 110);
  } catch {
    setTimeout(fin, 1900);
  }
  return fin;
}

export function toggleNatural(): boolean {
  natural = !natural;
  // com uma fala do jogo em andamento, só troca a voz das próximas (não corta nem trava o fluxo)
  if (pending) return natural;
  speak(natural ? "Olá! Esta é a minha voz natural." : "Bip bop! Esta é a minha voz de robô.");
  return natural;
}

export function toggleMute(): boolean {
  muted = !muted;
  if (muted) {
    // silencia sem derrubar o fluxo: o jogo segue como se a fala tivesse acabado
    if (SS) SS.cancel();
    talking(false);
    const f = pending;
    if (f) setTimeout(f, 600);
  }
  audioInit();
  if (master) master.gain.value = muted ? 0 : 1;
  return muted;
}

export function audioInit() {
  if (AC) {
    if (AC.state === "suspended") void AC.resume();
    return;
  }
  try {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    AC = new Ctor();
    master = AC.createGain();
    master.gain.value = muted ? 0 : 1;
    master.connect(AC.destination);
    duck = AC.createGain();
    duck.gain.value = 0.6;
    duck.connect(master);
  } catch {
    AC = null;
  }
}

const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
function tone(f: number, t: number, d: number, type: OscillatorType, v: number, dest: AudioNode) {
  if (!AC) return;
  const o = AC.createOscillator();
  const g = AC.createGain();
  o.type = type;
  o.frequency.value = f;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(v, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  o.connect(g);
  g.connect(dest);
  o.start(t);
  o.stop(t + d + 0.03);
}

/* musiquinha 8 bits de reserva (como no protótipo) */
const LEAD = [72, 0, 76, 0, 79, 76, 0, 72, 74, 0, 77, 0, 81, 77, 0, 74, 76, 0, 79, 0, 83, 79, 76, 0, 77, 76, 74, 72, 74, 0, 67, 0];
const BASS = [48, 50, 52, 53];
function chipTick() {
  if (!AC || !duck) return;
  while (mNext < AC.currentTime + 0.4) {
    const i = mStep % 32;
    const L = LEAD[i];
    if (L) tone(hz(L), mNext, 0.2, "square", 0.05, duck);
    if (i % 2 === 0) tone(hz(BASS[Math.floor(i / 8)] + (i % 8 === 4 ? 7 : 0)), mNext, 0.26, "triangle", 0.12, duck);
    mNext += 0.2;
    mStep++;
  }
}
function startChip() {
  if (chipTimer || !AC) return;
  mNext = AC.currentTime + 0.1;
  chipTimer = setInterval(chipTick, 120);
}

/** Uma faixa só (toca em laço) ou várias (modo aleatório: terminou uma, sorteia a próxima, sem repetir a mesma em seguida). */
export function setMusic(urls: string | string[]) {
  const list = Array.isArray(urls) ? urls : [urls];
  const key = list.join("|");
  if (key === musicKey) return;
  musicKey = key;
  tracks = list;
  musicOffset = 0;
  if (musicOn) {
    musicOn = false;
    void musicStart();
  }
}

function stopNode() {
  if (musicNode) {
    musicNode.onended = null;
    try {
      musicNode.stop();
    } catch {}
    musicNode = null;
  }
}

async function loadTrack(url: string): Promise<AudioBuffer> {
  const have = bufs.get(url);
  if (have) return have;
  if (!AC) throw new Error("sem áudio");
  const res = await fetch(url);
  if (!res.ok) throw new Error("sem áudio");
  const buf = await AC.decodeAudioData(await res.arrayBuffer());
  bufs.set(url, buf);
  return buf;
}

/** Faz a música tocar a partir de `sec` segundos (todos os celulares da sala usam o mesmo relógio). Só vale com uma faixa. */
export function musicSeek(sec: number) {
  musicOffset = Math.max(0, sec);
  if (!AC || !duck || !musicOn || tracks.length !== 1) return;
  const buf = bufs.get(tracks[0]);
  if (!buf) return;
  stopNode();
  const src = AC.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  src.connect(duck);
  src.start(0, musicOffset % buf.duration);
  musicNode = src;
}

function pickRandom(except: string): string {
  const pool = tracks.length > 1 ? tracks.filter((u) => u !== except) : tracks;
  return pool[Math.floor(Math.random() * pool.length)];
}

export async function musicStart() {
  audioInit();
  if (!AC || !duck || musicOn) return;
  musicOn = true;
  const mine = musicKey;
  stopNode();
  if (chipTimer) {
    clearInterval(chipTimer);
    chipTimer = null;
  }
  try {
    if (tracks.length === 1) {
      const buf = await loadTrack(tracks[0]);
      if (musicKey !== mine || !musicOn) return;
      const src = AC.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.connect(duck);
      src.start(0, musicOffset % buf.duration);
      musicNode = src;
      return;
    }
    // modo aleatório: ninguém sabe qual vai começar nem qual vem depois
    const playNext = async (prev: string) => {
      const url = pickRandom(prev);
      const buf = await loadTrack(url);
      if (musicKey !== mine || !musicOn || !AC || !duck) return;
      const src = AC.createBufferSource();
      src.buffer = buf;
      src.connect(duck);
      src.onended = () => {
        if (musicNode === src && musicKey === mine && musicOn) void playNext(url).catch(() => {});
      };
      stopNode();
      src.start(0);
      musicNode = src;
    };
    await playNext("");
  } catch {
    if (musicKey === mine) startChip();
  }
}

export function sfx(kind: "ok" | "no" | "win") {
  if (!AC || !master || muted) return;
  const t = AC.currentTime + 0.02;
  if (kind === "ok") [659, 784, 1047].forEach((f, i) => tone(f, t + i * 0.09, 0.18, "square", 0.12, master!));
  else if (kind === "no") {
    tone(196, t, 0.22, "sawtooth", 0.1, master);
    tone(147, t + 0.2, 0.35, "sawtooth", 0.1, master);
  } else [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => tone(f, t + i * 0.13, 0.3, "square", 0.12, master!));
}

export function burst(ok: boolean) {
  const set = ok ? ["⭐", "✨", "🌟"] : ["💫", "☁️"];
  const n = ok ? 18 : 7;
  for (let i = 0; i < n; i++) {
    const s = document.createElement("span");
    s.className = "star";
    s.textContent = set[i % set.length];
    const a = Math.random() * Math.PI * 2;
    const d = 90 + Math.random() * (ok ? 170 : 70);
    s.style.setProperty("--dx", Math.cos(a) * d + "px");
    s.style.setProperty("--dy", Math.sin(a) * d + (ok ? 0 : 60) + "px");
    s.style.setProperty("--r", Math.random() * 360 - 180 + "deg");
    document.body.appendChild(s);
    setTimeout(() => s.remove(), 1000);
  }
}
