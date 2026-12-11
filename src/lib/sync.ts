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

export async function postGame(g: {
  familyCode: string | null;
  mode: "duo" | "friends";
  playersCount: number;
  hits: number;
  total: number;
}): Promise<void> {
  await call("/api/games", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...g, familyCode: g.familyCode ?? undefined }),
  });
}
