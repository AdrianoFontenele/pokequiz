import bundled from "@/data/perguntas.json";

export type Pool = "S" | "M";
export type Question = {
  id: string;
  pool: Pool;
  question: string;
  options: string[];
  answerIndex: number;
  hint: string;
  explanation: string;
};
export type Decks = { S: string[]; M: string[] };
export type Player = { n: string; a: number };
export type Item = { p: number; id: string; q: string; o: string[]; a: number; h: string; e: string };

export const BUNDLED = bundled as Question[];
export const TIME = 20;
export const GLY = ["▲", "◆", "●", "■"];

export function shuffle<T>(a: T[]): T[] {
  const r = a.slice();
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [r[i], r[j]] = [r[j], r[i]];
  }
  return r;
}

export const poolOf = (age: number): Pool => (age >= 10 ? "S" : "M");

export function idsOf(qs: Question[], pool: Pool): string[] {
  return qs.filter((q) => q.pool === pool).map((q) => q.id);
}

/** Baralho por pool: sem repetir até esgotar, depois reembaralha. */
/** O tema de uma pergunta pelo id (as do Pokémon não têm prefixo; as outras são DBZ-, CDZ- e YYH-). */
export const themeKey = (id: string) => (id.includes("-") ? id.split("-")[0] : "POKE");

/** Sequência de temas para o "Todos os temas": nunca o mesmo tema duas vezes seguidas e sem ordem repetida.
 *  Cada volta é uma ordem embaralhada dos temas, diferente da volta anterior, e o primeiro de uma volta nunca é o último da anterior. */
export function themeSequence(keys: string[], n: number): string[] {
  if (keys.length < 2) return Array.from({ length: n }, () => keys[0]);
  const out: string[] = [];
  let prev: string[] = [];
  while (out.length < n) {
    let cyc = shuffle(keys);
    for (let t = 0; t < 50 && (cyc.join() === prev.join() || (out.length && cyc[0] === out[out.length - 1])); t++) cyc = shuffle(keys);
    out.push(...cyc);
    prev = cyc;
  }
  return out.slice(0, n);
}

/** Sorteia uma pergunta; com `theme`, só desse tema (as cartas que sobraram de outro tema ficam guardadas). */
export function draw(qs: Question[], decks: Decks, pool: Pool, theme?: string): { q: Question; decks: Decks } {
  return drawOne(theme ? qs.filter((q) => themeKey(q.id) === theme) : qs, decks, pool);
}

function drawOne(qs: Question[], decks: Decks, pool: Pool): { q: Question; decks: Decks } {
  const byId = new Map(qs.map((q) => [q.id, q]));
  // o baralho guarda as cartas de todos os temas; só mexe nas do tema atual
  const others = decks[pool].filter((id) => !byId.has(id));
  let deck = decks[pool].filter((id) => byId.has(id));
  if (!deck.length) deck = shuffle(idsOf(qs, pool));
  const [id, ...rest] = deck;
  return { q: byId.get(id)!, decks: { ...decks, [pool]: [...rest, ...others] } };
}

export function mix(q: Question, p: number): Item {
  const idx = shuffle([0, 1, 2, 3]);
  const right = q.options[q.answerIndex];
  const o = idx.map((i) => q.options[i]);
  return { p, id: q.id, q: q.question, o, a: o.indexOf(right), h: q.hint, e: q.explanation };
}

/** 4 perguntas por jogador, alternando a vez. */
export function buildOrder(qs: Question[], decks: Decks, players: Player[]): { order: Item[]; decks: Decks } {
  const order: Item[] = [];
  let d = decks;
  // tema por pergunta: com vários temas na lista, cada pergunta é de um tema diferente da anterior
  const keys = [...new Set(qs.map((q) => themeKey(q.id)))];
  const seq = keys.length > 1 ? themeSequence(keys, 4 * players.length) : [];
  for (let r = 0; r < 4; r++) {
    for (let i = 0; i < players.length; i++) {
      const res = draw(qs, d, poolOf(players[i].a), seq[r * players.length + i]);
      d = res.decks;
      order.push(mix(res.q, i));
    }
  }
  return { order, decks: d };
}

export const points = (left: number, second: boolean) => Math.round((500 + left * 25) * (second ? 0.5 : 1));

export function orderOf(sc: number[]): number[] {
  return sc.map((_, i) => i).sort((a, b) => sc[b] - sc[a] || a - b);
}
export function posLabel(sc: number[], i: number): number {
  let r = 1;
  sc.forEach((v) => {
    if (v > sc[i]) r++;
  });
  return r;
}
export const medal = (r: number) => (r === 1 ? "🏆" : r === 2 ? "🥈" : r === 3 ? "🥉" : r + "º");

export function rankMessage(prev: number[], score: number[], names: string[]): string {
  const before = orderOf(prev);
  const after = orderOf(score);
  let msg = "";
  let best = 99;
  names.forEach((_, a) =>
    names.forEach((_2, b) => {
      if (a !== b && prev[a] < prev[b] && score[a] > score[b]) {
        const r = posLabel(score, a);
        if (r < best) {
          best = r;
          msg = names[a] + " ultrapassou " + names[b] + "!";
        }
      }
    }),
  );
  if (!msg) {
    const ld = after[0];
    const solo = score[ld] > (score[after[1]] ?? 0);
    const wasSolo = prev[before[0]] > (prev[before[1]] ?? 0);
    if (solo && score[ld] > 0 && (!wasSolo || before[0] !== ld)) msg = names[ld] + " está na frente!";
  }
  return msg;
}

/* ---------- estado local (fonte primária) ---------- */
export const K = { decks: "pokequiz_decks_v2", prize: "pokequiz_prize_v2" };

export type Local = { decks: Decks; prizeSeen: boolean };

export function loadLocal(): Local {
  let decks: Decks = { S: [], M: [] };
  let prizeSeen = false;
  try {
    const d = JSON.parse(localStorage.getItem(K.decks) ?? "null");
    const ids = (a: unknown): a is string[] => Array.isArray(a) && a.length <= 400 && a.every((x) => typeof x === "string" && x.length <= 10);
    if (d && ids(d.S) && ids(d.M)) decks = d;
    prizeSeen = localStorage.getItem(K.prize) === "1";
    localStorage.removeItem("pokequiz_code_v1"); // código de família: recurso removido
  } catch {}
  return { decks, prizeSeen };
}
export function saveLocal(l: Local) {
  try {
    localStorage.setItem(K.decks, JSON.stringify(l.decks));
    localStorage.setItem(K.prize, l.prizeSeen ? "1" : "0");
  } catch {}
}
export function clearLocal() {
  try {
    Object.values(K).forEach((k) => localStorage.removeItem(k));
  } catch {}
}

/** "A", "A e B", "A, B e C" */
export function listNames(n: string[]): string {
  if (n.length <= 1) return n.join("");
  return n.slice(0, -1).join(", ") + " e " + n[n.length - 1];
}

/* ---------- partida em andamento (retomar depois de recarregar) ---------- */
const GKEY = "pokequiz_game_v1";
export type SavedGame = {
  mode: "duo" | "friends";
  list: Player[];
  order: Item[];
  qi: number;
  score: number[];
  prev: number[];
  hits: number;
};
export function saveGame(s: SavedGame) {
  try {
    localStorage.setItem(GKEY, JSON.stringify(s));
  } catch {}
}
export function clearGame() {
  try {
    localStorage.removeItem(GKEY);
  } catch {}
}
export function loadGame(): SavedGame | null {
  try {
    const s = JSON.parse(localStorage.getItem(GKEY) ?? "null") as SavedGame | null;
    if (!s || (s.mode !== "duo" && s.mode !== "friends")) return null;
    const n = s.list?.length;
    if (!Array.isArray(s.list) || n < 2 || n > 6 || !Array.isArray(s.order) || s.order.length !== n * 4) return null;
    if (!Number.isInteger(s.qi) || s.qi < 0 || s.qi >= s.order.length) return null;
    if (!s.list.every((x) => x && typeof x.n === "string" && typeof x.a === "number")) return null;
    if (s.score?.length !== n || s.prev?.length !== n) return null;
    const ok = s.order.every((i) => typeof i.q === "string" && Array.isArray(i.o) && i.o.length === 4 && i.a >= 0 && i.a < 4 && i.p >= 0 && i.p < n);
    return ok ? s : null;
  } catch {
    return null;
  }
}
