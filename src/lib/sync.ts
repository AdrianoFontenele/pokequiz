import type { Decks, Question } from "./game";

/* Sincronização em segundo plano com o servidor. Tudo aqui falha em silêncio:
   o estado local é a fonte primária e o jogo funciona offline. */

async function call(path: string, init?: RequestInit): Promise<Response | null> {
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 8000);
    const res = await fetch(path, { ...init, signal: ctl.signal });
    clearTimeout(t);
    return res;
  } catch {
    return null;
  }
}

export async function loadQuestions(): Promise<Question[] | null> {
  const r = await call("/api/questions");
  if (!r || !r.ok) return null;
  const data = (await r.json()) as Question[];
  return Array.isArray(data) && data.length >= 8 ? data : null;
}

export async function createFamily(): Promise<string | null> {
  const r = await call("/api/family", { method: "POST" });
  if (!r || !r.ok) return null;
  const { code } = (await r.json()) as { code: string };
  return code;
}

export type Remote = { prizeSeen: boolean; decks: Decks };
export async function fetchFamily(code: string): Promise<Remote | "notfound" | null> {
  const r = await call("/api/family/" + encodeURIComponent(code));
  if (!r) return null;
  if (r.status === 404 || r.status === 400) return "notfound";
  if (!r.ok) return null;
  return (await r.json()) as Remote;
}

export async function pushFamily(code: string, prizeSeen: boolean, decks: Decks): Promise<void> {
  await call("/api/family/" + encodeURIComponent(code), {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prizeSeen, decks }),
  });
}

export type GameResult = {
  familyCode: string | null;
  mode: "duo" | "friends";
  playersCount: number;
  hits: number;
  total: number;
};

async function sendGame(g: GameResult): Promise<boolean> {
  const r = await call("/api/games", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...g, familyCode: g.familyCode ?? undefined }),
  });
  // 4xx = dado inválido (não adianta repetir); só rede/5xx/429 voltam para a fila
  return !!r && (r.ok || (r.status >= 400 && r.status < 500 && r.status !== 429));
}

/* Fila local: resultado de partida jogada offline não se perde. */
const QKEY = "pokequiz_games_q_v1";
function readQueue(): GameResult[] {
  try {
    const q = JSON.parse(localStorage.getItem(QKEY) ?? "[]");
    return Array.isArray(q) ? q.slice(-50) : [];
  } catch {
    return [];
  }
}
function writeQueue(q: GameResult[]) {
  try {
    localStorage.setItem(QKEY, JSON.stringify(q.slice(-50)));
  } catch {}
}
export function queueGame(g: GameResult) {
  writeQueue([...readQueue(), g]);
}
export async function flushGames(code: string | null): Promise<void> {
  const q = readQueue();
  if (!q.length) return;
  writeQueue([]); // evita envio duplo se outra aba também sincronizar
  const failed: GameResult[] = [];
  for (const g of q) {
    if (!(await sendGame({ ...g, familyCode: g.familyCode ?? code }))) failed.push(g);
  }
  if (failed.length) writeQueue([...failed, ...readQueue()]);
}
