/* Jogo em sala ("todos juntos"): constantes e tipos usados pelo servidor e pelas telas.
   Este arquivo não importa nada pesado: a página do jogador não carrega o banco de perguntas. */

export const ROUND_SECS = 20; // mesmo tempo do jogo em um aparelho (TIME em game.ts)
export const INTRO_MS = 4000; // "Rodada N" antes da pergunta
export const REVEAL_MS = 7000; // resposta certa + comentário
export const RANK_MS = 9000; // ranking subindo
export const CLOSE_GRACE_MS = 1000; // espera depois do tempo para respostas que já estão a caminho
export const ANSWER_GRACE_SECS = 0.8; // tolerância ao aceitar uma resposta
export const MIN_Q = 4;
export const MAX_Q = 15;
export const MAX_PLAYERS = 60;
export const TOP_N = 10;

export const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // sem 0/O/1/I
export const ROOM_CODE_RE = /^[A-HJ-NP-Z2-9]{5}$/;

export const THEME_VOTE_MS = 10000; // tempo para votar no tema da revanche
export const PICKED_MS = 4000; // mostra o tema escolhido antes de recomeçar

export type Phase = "lobby" | "intro" | "question" | "reveal" | "ranking" | "final" | "theme" | "picked";

/** Duração de cada fase que avança sozinha. Lobby e final esperam o anfitrião. */
export const PHASE_MS: Partial<Record<Phase, number>> = {
  intro: INTRO_MS,
  question: ROUND_SECS * 1000 + CLOSE_GRACE_MS,
  reveal: REVEAL_MS,
  ranking: RANK_MS,
  theme: THEME_VOTE_MS,
  picked: PICKED_MS,
};

export const AVATARS: { e: string; n: string }[] = [
  { e: "🦫", n: "Capivara" },
  { e: "🦆", n: "Pato" },
  { e: "🧑‍🎤", n: "Roqueiro" },
  { e: "🐱", n: "Gatinho" },
  { e: "🐶", n: "Cachorrinho" },
  { e: "🦊", n: "Raposa" },
  { e: "🐼", n: "Panda" },
  { e: "🦄", n: "Unicórnio" },
  { e: "🐸", n: "Sapo" },
  { e: "🐙", n: "Polvo" },
  { e: "🦖", n: "Dinossauro" },
  { e: "🐧", n: "Pinguim" },
  { e: "🚀", n: "Foguete" },
  { e: "🤖", n: "Robô" },
  { e: "🥷", n: "Ninja" },
  { e: "🧙", n: "Mago" },
  { e: "🐢", n: "Tartaruga" },
  { e: "🦁", n: "Leão" },
  { e: "🐵", n: "Macaquinho" },
  { e: "👽", n: "Alienígena" },
];
export const isAvatar = (e: unknown): e is string => typeof e === "string" && AVATARS.some((a) => a.e === e);

export type PubPlayer = { id: string; nick: string; avatar: string; score: number; prev: number; hits: number };

export type RoomState = {
  phase: Phase;
  round: number;
  total: number;
  remainingMs: number;
  playersCount: number;
  answered: number;
  question: { q: string; o: string[] } | null;
  reveal: { correct: number; explanation: string; counts: number[]; rightCount: number; avgLeft: number | null } | null;
  players: PubPlayer[];
  /** ms desde que o jogo começou (para sincronizar a música). Nulo no lobby. */
  sinceStartMs: number | null;
  theme: string;
  /** final: quantos já disseram que querem jogar de novo */
  again: { yes: number; total: number } | null;
  /** votação do tema da revanche */
  themeVote: { candidates: string[]; round: number; counts: Record<string, number>; myVote: string | null } | null;
  /** tema escolhido (tie = foi sorteado por empate) */
  picked: { theme: string; tie: boolean } | null;
  me: { pub: string; nick: string; avatar: string; again: boolean | null; score: number; prev: number; hits: number; rank: number; choice: number | null; points: number | null; correct: boolean | null } | null;
  host: boolean;
};

/** Apelido: sem controles nem < >, espaços simplificados, até 14 caracteres. */
export function cleanNick(raw: string): string {
  const s = raw
    .normalize("NFKC") // letras de largura total viram letras normais
    .replace(/[\u0000-\u001f\u007f<>]/g, " ")
    .replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff\u00ad]/g, "") // invisíveis e de direção do texto
    .replace(/\p{M}{3,}/gu, "") // letras empilhadas de acentos
    .replace(/\s+/g, " ")
    .trim();
  const n = Array.from(s).slice(0, 14).join("").trim();
  return /[\p{L}\p{N}]/u.test(n) ? n : ""; // precisa ter pelo menos uma letra ou número visível
}

/** Posição com empate: quem tem a mesma pontuação divide o lugar. */
export function rankOf(scores: number[], score: number): number {
  return scores.filter((s) => s > score).length + 1;
}

const pick = <T,>(l: T[]): T => l[Math.floor(Math.random() * l.length)];

/** Frase do professor depois de cada rodada, de acordo com acertos e velocidade. */
export function roundComment(a: { right: number; answered: number; players: number; avgLeft: number | null }): string {
  const { right, answered, players, avgLeft } = a;
  if (answered === 0) return pick(["Ninguém respondeu! Acordem, treinadores!", "Silêncio total por aqui. Vamos lá, a próxima vale!"]);
  if (right === 0) return pick(["Nossa, ninguém acertou! Essa era difícil mesmo!", "Zero acertos! Essa pegou todo mundo de surpresa."]);
  const ratio = right / Math.max(1, players);
  if (players > 1 && right === players) {
    return pick(["Eita, essa foi fácil! Todo mundo acertou!", "Todos acertaram! Que turma craque!", "Ninguém errou essa! Vocês estão afiados!"]);
  }
  if (ratio >= 0.5 && avgLeft !== null && avgLeft < 8) {
    return pick(["O povo foi devagar dessa vez, hein? Mas acertou!", "Pensaram bastante nessa, mas a maioria acertou."]);
  }
  if (ratio >= 0.5 && avgLeft !== null && avgLeft > 15) {
    return pick(["Foi na velocidade do raio! Vocês são rápidos!", "Que rapidez! Respostas voando por aqui."]);
  }
  if (ratio >= 0.7) return pick(["Dessa vez muita gente acertou!", "A turma está mandando bem!", "Quase todo mundo acertou essa!"]);
  if (ratio >= 0.35) return pick(["Metade da turma acertou. Está equilibrado!", "Alguns acertaram, outros ainda vão aprender essa."]);
  return pick(["Dessa vez muita gente errou, mas a próxima é de vocês!", "Essa foi difícil! Poucos acertaram.", "Pegadinha do professor! Quase ninguém acertou."]);
}
