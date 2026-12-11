import { createHash, randomBytes, randomInt } from "node:crypto";
import { sql } from "./db";
import { mix, shuffle, type Question } from "./game";
import {
  ANSWER_GRACE_SECS,
  CODE_ALPHABET,
  INTRO_MS,
  MAX_PLAYERS,
  MAX_Q,
  MIN_Q,
  PHASE_MS,
  RANK_MS,
  REVEAL_MS,
  ROUND_SECS,
  TOP_N,
  rankOf,
  type Phase,
  type PubPlayer,
  type RoomState,
} from "./room";

/* Salas temporárias do jogo "todos juntos". O servidor guarda só o que o jogo precisa e apaga
   tudo no fim: sala encerrada pelo anfitrião, 30 min depois do final ou 4 h depois de criada.
   Nada de IP, nada de idade. O apelido existe só dentro da sala. */

type StoredItem = { id: string; q: string; o: string[]; a: number; e: string };
type Raw = {
  phase: Phase;
  round: number;
  total: number;
  el: number;
  since: number | null;
  item: StoredItem | null;
  host_hash: string;
  theme: string;
  players: { id: string; nick: string; avatar: string; score: number; prev: number; hits: number }[];
  answers: { player: string; choice: number; points: number; correct: boolean }[];
};

const hash = (s: string) => createHash("sha256").update(s).digest("hex");

function newCode(): string {
  let c = "";
  for (let i = 0; i < 5; i++) c += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return c;
}

export async function createRoom(total: number, theme = "pokemon"): Promise<{ code: string; hostToken: string } | null> {
  const n = Math.min(MAX_Q, Math.max(MIN_Q, Math.floor(total)));
  const db = sql();
  await db.query("delete from rooms where expires_at < now()");
  const rows = (await db.query(
    "select id, pool, question, options, answer_index, hint, explanation from questions where active and theme = $1",
    [theme],
  )) as { id: string; pool: "S" | "M"; question: string; options: string[]; answer_index: number; hint: string; explanation: string }[];
  const qs: Question[] = rows.map((r) => ({
    id: r.id,
    pool: r.pool,
    question: r.question,
    options: r.options,
    answerIndex: r.answer_index,
    hint: r.hint,
    explanation: r.explanation,
  }));
  if (qs.length < MIN_Q) return null;
  // sorteio: fáceis e difíceis misturados, sem repetir; se pedirem mais do que existe, reembaralha
  const items: StoredItem[] = [];
  let bag = shuffle(qs);
  while (items.length < n) {
    if (!bag.length) bag = shuffle(qs);
    const it = mix(bag.pop()!, 0);
    items.push({ id: it.id, q: it.q, o: it.o, a: it.a, e: it.e });
  }
  for (let i = 0; i < 5; i++) {
    const code = newCode();
    const hostToken = randomBytes(16).toString("hex");
    const r = (await db.query(
      `insert into rooms (code, host_hash, total, items, theme, expires_at)
       values ($1, $2, $3, $4::jsonb, $5, now() + interval '4 hours')
       on conflict do nothing returning code`,
      [code, hash(hostToken), n, JSON.stringify(items), theme],
    )) as unknown[];
    if (r.length) return { code, hostToken };
  }
  return null;
}

async function fetchRaw(code: string): Promise<Raw | null> {
  const rows = (await sql().query(
    `select r.phase, r.round, r.total, r.host_hash, r.theme,
            extract(epoch from (now() - r.phase_started_at)) * 1000 as el,
            extract(epoch from (now() - r.started_at)) * 1000 as since,
            case when r.phase in ('question','reveal','ranking') then r.items -> r.round else null end as item,
            (select coalesce(json_agg(json_build_object('id', p.id, 'nick', p.nick, 'avatar', p.avatar, 'score', p.score, 'prev', p.prev_score, 'hits', p.hits)
                                      order by p.score desc, p.nick), '[]'::json)
               from room_players p where p.room = r.code) as players,
            (select coalesce(json_agg(json_build_object('player', a.player, 'choice', a.choice, 'points', a.points, 'correct', a.correct)), '[]'::json)
               from room_answers a where a.room = r.code and a.round = r.round) as answers
       from rooms r where r.code = $1`,
    [code],
  )) as (Omit<Raw, "el" | "since"> & { el: string | number; since: string | number | null })[];
  if (!rows.length) return null;
  return { ...rows[0], el: Number(rows[0].el), since: rows[0].since === null ? null : Number(rows[0].since) };
}

/** Avança a fase quando o tempo dela acabou. Cada passo é protegido por (fase, rodada): se dois
    aparelhos tentarem ao mesmo tempo, só um vence e o outro não altera nada. */
async function step(code: string, raw: Raw, early = false): Promise<void> {
  const db = sql();
  const secs = (PHASE_MS[raw.phase] ?? 0) / 1000;
  if (raw.phase === "intro") {
    await db.query(
      "update rooms set phase = 'question', phase_started_at = phase_started_at + make_interval(secs => $3::float8) where code = $1 and phase = 'intro' and round = $2",
      [code, raw.round, secs],
    );
  } else if (raw.phase === "question") {
    // fecha a rodada e soma os pontos de uma vez (a CTE só roda se esta chamada ganhou a corrida)
    await db.query(
      `with moved as (
         update rooms set phase = 'reveal',
               phase_started_at = case when $4::boolean then now() else phase_started_at + make_interval(secs => $3::float8) end
          where code = $1 and phase = 'question' and round = $2 returning code
       )
       update room_players p
          set prev_score = p.score,
              score = p.score + coalesce((select a.points from room_answers a where a.room = p.room and a.player = p.id and a.round = $2::int), 0),
              hits = p.hits + coalesce((select a.correct::int from room_answers a where a.room = p.room and a.player = p.id and a.round = $2::int), 0)
         from moved m where p.room = m.code`,
      [code, raw.round, secs, early],
    );
  } else if (raw.phase === "reveal") {
    await db.query(
      "update rooms set phase = 'ranking', phase_started_at = phase_started_at + make_interval(secs => $3::float8) where code = $1 and phase = 'reveal' and round = $2",
      [code, raw.round, secs],
    );
  } else if (raw.phase === "ranking") {
    if (raw.round + 1 < raw.total) {
      await db.query(
        "update rooms set phase = 'intro', round = round + 1, phase_started_at = phase_started_at + make_interval(secs => $3::float8) where code = $1 and phase = 'ranking' and round = $2",
        [code, raw.round, secs],
      );
    } else {
      await db.query(
        "update rooms set phase = 'final', phase_started_at = now(), expires_at = least(expires_at, now() + interval '30 minutes') where code = $1 and phase = 'ranking' and round = $2",
        [code, raw.round],
      );
    }
  }
}

export type Viewer = { playerId?: string; hostToken?: string };

export async function getState(code: string, viewer: Viewer): Promise<RoomState | null> {
  let raw = await fetchRaw(code);
  if (!raw) return null;
  for (let i = 0; i < 8; i++) {
    const d = PHASE_MS[raw.phase];
    // todo mundo respondeu: encerra a rodada sem esperar os 20 segundos
    const early = raw.phase === "question" && raw.players.length > 0 && raw.answers.length >= raw.players.length && raw.el >= 1500;
    if (d === undefined || (raw.el < d && !early)) break;
    await step(code, raw, early);
    const nx = await fetchRaw(code);
    if (!nx) return null;
    raw = nx;
  }
  if (Math.random() < 0.02) await sql().query("delete from rooms where expires_at < now()");

  const host = !!viewer.hostToken && hash(viewer.hostToken) === raw.host_hash;
  const all: PubPlayer[] = raw.players.map((p) => ({ id: p.id, nick: p.nick, avatar: p.avatar, score: p.score, prev: p.prev, hits: p.hits }));
  const meRow = viewer.playerId ? all.find((p) => p.id === viewer.playerId) : undefined;
  const base: RoomState = {
    phase: raw.phase,
    round: raw.round,
    total: raw.total,
    remainingMs: 0,
    playersCount: all.length,
    answered: raw.answers.length,
    sinceStartMs: raw.since,
    theme: raw.theme,
    question: null,
    reveal: null,
    players: [],
    me: null,
    host,
  };
  // quem não é anfitrião nem está na sala só enxerga o básico (existe, fase, quantos jogadores)
  if (!host && !meRow) return base;

  const d = PHASE_MS[raw.phase];
  base.remainingMs = d === undefined ? 0 : Math.max(0, (raw.phase === "question" ? ROUND_SECS * 1000 : d) - raw.el);
  if (raw.item && raw.phase !== "ranking") {
    base.question = { q: raw.item.q, o: raw.item.o };
  }
  const showResult = raw.phase === "reveal" || raw.phase === "ranking" || raw.phase === "final";
  if (raw.item && (raw.phase === "reveal" || raw.phase === "ranking")) {
    const counts = [0, 0, 0, 0];
    let right = 0;
    let leftSum = 0;
    for (const a of raw.answers) {
      counts[a.choice]++;
      if (a.correct) {
        right++;
        leftSum += (a.points - 500) / 25;
      }
    }
    base.reveal = { correct: raw.item.a, explanation: raw.item.e, counts, rightCount: right, avgLeft: right ? leftSum / right : null };
  }
  if (host || raw.phase === "lobby" || raw.phase === "final") {
    base.players = all; // quem está na sala vê todo mundo no lobby e no ranking final
  } else if (showResult) {
    const top = all.slice(0, TOP_N);
    base.players = meRow && !top.some((p) => p.id === meRow.id) ? [...top, meRow] : top;
  }
  if (meRow) {
    const mine = raw.answers.find((a) => a.player === meRow.id);
    const scores = all.map((p) => p.score);
    base.me = {
      nick: meRow.nick,
      avatar: meRow.avatar,
      score: meRow.score,
      prev: meRow.prev,
      hits: meRow.hits,
      rank: rankOf(scores, meRow.score),
      choice: mine ? mine.choice : null,
      points: showResult ? (mine ? mine.points : 0) : null,
      correct: showResult ? (mine ? mine.correct : false) : null,
    };
  }
  return base;
}

export async function joinRoom(code: string, nick: string, avatar: string): Promise<{ id: string } | "missing" | "closed" | "full" | "taken"> {
  const db = sql();
  const r = (await db.query(
    "select phase, (select count(*) from room_players where room = $1)::int as n from rooms where code = $1",
    [code],
  )) as { phase: Phase; n: number }[];
  if (!r.length) return "missing";
  if (r[0].phase === "final") return "closed";
  if (r[0].n >= MAX_PLAYERS) return "full";
  const id = randomBytes(12).toString("hex");
  const ins = (await db.query(
    "insert into room_players (room, id, nick, avatar) values ($1, $2, $3, $4) on conflict do nothing returning id",
    [code, id, nick, avatar],
  )) as unknown[];
  return ins.length ? { id } : "taken";
}

/** Grava (ou troca) a resposta. Os pontos usam a mesma conta do jogo em um aparelho:
    500 + 25 por segundo que sobrou, medido pelo relógio do servidor. */
export async function answer(code: string, playerId: string, round: number, choice: number): Promise<boolean> {
  const rows = (await sql().query(
    `with r as (
       select items -> $3::int as it, extract(epoch from (now() - phase_started_at)) as el
         from rooms where code = $1 and phase = 'question' and round = $3::int
     )
     insert into room_answers (room, player, round, choice, correct, points)
     select $1, $2, $3::int, $4::int,
            ($4::int = (r.it ->> 'a')::int),
            case when $4::int = (r.it ->> 'a')::int
                 then round(500 + greatest(0, least($5::float8, $5::float8 - r.el)) * 25)::int else 0 end
       from r
      where r.el <= $5::float8 + $6::float8
        and exists (select 1 from room_players where room = $1 and id = $2)
     on conflict (room, player, round) do update
       set choice = excluded.choice, correct = excluded.correct, points = excluded.points, at = now()
     returning 1`,
    [code, playerId, round, choice, ROUND_SECS, ANSWER_GRACE_SECS],
  )) as unknown[];
  return rows.length > 0;
}

export type HostAction = "start" | "skip" | "end" | "kick";

export async function hostAction(code: string, token: string, action: HostAction, playerId?: string): Promise<boolean> {
  const db = sql();
  const ok = (await db.query("select 1 from rooms where code = $1 and host_hash = $2", [code, hash(token)])) as unknown[];
  if (!ok.length) return false;
  if (action === "end") {
    await db.query("delete from rooms where code = $1", [code]);
  } else if (action === "kick" && playerId) {
    await db.query("delete from room_players where room = $1 and id = $2", [code, playerId]);
  } else if (action === "start") {
    await db.query(
      `update rooms set phase = 'intro', round = 0, phase_started_at = now(), started_at = now()
        where code = $1 and phase = 'lobby' and exists (select 1 from room_players where room = $1)`,
      [code],
    );
  } else if (action === "skip") {
    // adianta a fase atual: faz parecer que ela já durou o tempo inteiro
    await db.query(
      `update rooms set phase_started_at = now() - make_interval(secs => case phase
           when 'intro' then ${INTRO_MS / 1000} when 'reveal' then ${REVEAL_MS / 1000} else ${RANK_MS / 1000} end)
        where code = $1 and phase in ('intro', 'reveal', 'ranking')`,
      [code],
    );
    await getState(code, {}); // já aplica a mudança de fase, sem esperar a próxima consulta
  }
  return true;
}
