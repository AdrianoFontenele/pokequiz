import type { Question } from "./game";

/* Comunicação com o servidor. O estado do jogo é todo local (localStorage); o servidor só
   entrega as perguntas e recebe resultados agregados. Tudo aqui falha em silêncio. */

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

export async function loadQuestions(theme = "pokemon"): Promise<Question[] | null> {
  if (theme === "todos") {
    const all = await Promise.all(["pokemon", "dbz", "cdz", "yyh"].map((t) => loadQuestions(t)));
    return all.every(Boolean) ? all.flatMap((x) => x!) : null;
  }
  const r = await call("/api/questions?theme=" + encodeURIComponent(theme));
  if (!r || !r.ok) return null;
  const data = (await r.json()) as Question[];
  return Array.isArray(data) && data.length >= 8 ? data : null;
}

export type GameResult = {
  mode: "duo" | "friends";
  playersCount: number;
  hits: number;
  total: number;
};

async function sendGame(g: GameResult): Promise<boolean> {
  const r = await call("/api/games", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(g),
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
export async function flushGames(): Promise<void> {
  if (typeof navigator !== "undefined" && !navigator.onLine) return; // offline: fica na fila
  const q = readQueue();
  if (!q.length) return;
  writeQueue([]); // evita envio duplo se outra aba também enviar
  const failed: GameResult[] = [];
  for (const g of q) {
    if (!(await sendGame(g))) failed.push(g);
  }
  if (failed.length) writeQueue([...failed, ...readQueue()]);
}
