import { createHash, randomBytes, randomInt } from "node:crypto";
import { sql } from "./db";
import { mix, shuffle, themeSequence, type Question } from "./game";
import { REAL_THEME_IDS, THEME_IDS } from "./themeids";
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
  THEME_VOTE_MS,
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
  candidates: string | null;
  vote_round: number;
  picked_theme: string | null;
  picked_tie: boolean;
  players: { id: string; pub: string; nick: string; avatar: string; score: number; prev: number; hits: number; again: boolean | null; vote: string | null }[];
  answers: { player: string; choice: number; points: number; correct: boolean }[];
};

const hash = (s: string) => createHash("sha256").update(s).digest("hex");

function newCode(): string {
  let c = "";
  for (let i = 0; i < 5; i++) c += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return c;
}

/** Sorteia as perguntas de um tema: fáceis e difíceis misturadas, sem repetir (reembaralha se pedirem mais do que existe). */
async function drawItems(n: number, theme: string): Promise<StoredItem[] | null> {
  const rows = (await sql().query(
    "select id, theme, pool, question, options, answer_index, hint, explanation from questions where active and theme = any($1::text[])",
    [theme === "todos" ? REAL_THEME_IDS : [theme]],
  )) as { id: string; theme: string; pool: "S" | "M"; question: string; options: string[]; answer_index: number; hint: string; explanation: string }[];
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
  // "todos": cada pergunta é de um tema diferente da anterior, em ordem sempre variada; dentro do tema, sorteio sem repetir até acabar
  const groups = new Map<string, Question[]>();
  rows.forEach((r, i) => groups.set(r.theme, [...(groups.get(r.theme) ?? []), qs[i]]));
  const keys = [...groups.keys()];
  const seq = themeSequence(keys, n);
  const bags = new Map<string, Question[]>();
  const items: StoredItem[] = [];
  for (const k of seq) {
    let bag = bags.get(k) ?? [];
    if (!bag.length) bag = shuffle(groups.get(k)!);
    const it = mix(bag.pop()!, 0);
    bags.set(k, bag);
    items.push({ id: it.id, q: it.q, o: it.o, a: it.a, e: it.e });
  }
  return items;
}

export async function createRoom(total: number, theme = "pokemon"): Promise<{ code: string; hostToken: string } | null> {
  const n = Math.min(MAX_Q, Math.max(MIN_Q, Math.floor(total)));
  const db = sql();
  await db.query("delete from rooms where expires_at < now()");
  const items = await drawItems(n, theme);
  if (!items) return null;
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
    `select r.phase, r.round, r.total, r.host_hash, r.theme, r.candidates, r.vote_round, r.picked_theme, r.picked_tie,
            extract(epoch from (now() - r.phase_started_at)) * 1000 as el,
            extract(epoch from (now() - r.started_at)) * 1000 as since,
            case when r.phase in ('question','reveal','ranking') then r.items -> r.round else null end as item,
            (select coalesce(json_agg(json_build_object('id', p.id, 'pub', p.pub, 'nick', p.nick, 'avatar', p.avatar, 'score', p.score, 'prev', p.prev_score, 'hits', p.hits, 'again', p.again, 'vote', p.vote)
                                      order by p.score desc, p.nick), '[]'::json)
               from room_players p where p.room = r.code) as players,
            (select coalesce(json_agg(json_build_object('player', a.player, 'choice', a.choice, 'points', a.points, 'correct', a.correct)), '[]'::json)
               from room_answers a where a.room = r.code and a.round = r.round) as answers
       from rooms r where r.code = $1 and r.expires_at > now()`,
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
  } else if (raw.phase === "final") {
    // todos que ficaram querem jogar de novo: abre a votação do tema
    await db.query(
      `with moved as (
         update rooms set phase = 'theme', phase_started_at = now(), candidates = $2, vote_round = 1, expires_at = least(created_at + interval '4 hours', now() + interval '2 hours')
          where code = $1 and phase = 'final' returning code
       )
       update room_players set vote = null where room in (select code from moved)`,
      [code, THEME_IDS.join(",")],
    );
  } else if (raw.phase === "theme") {
    const cands = (raw.candidates ?? THEME_IDS.join(",")).split(",");
    const counts = Object.fromEntries(cands.map((c) => [c, raw.players.filter((p) => p.vote === c).length]));
    const max = Math.max(...Object.values(counts));
    const top = max > 0 ? cands.filter((c) => counts[c] === max) : cands;
    if (top.length === 1) {
      await db.query(
        `update rooms set phase = 'picked', phase_started_at = case when $5::boolean then now() else phase_started_at + make_interval(secs => $4::float8) end, picked_theme = $2, picked_tie = false where code = $1 and phase = 'theme' and vote_round = $3`,
        [code, top[0], raw.vote_round, secs, early],
      );
    } else if (raw.vote_round === 1) {
      // empate: nova votação só entre os empatados
      await db.query(
        `with moved as (
           update rooms set phase_started_at = case when $5::boolean then now() else phase_started_at + make_interval(secs => $4::float8) end, candidates = $2, vote_round = 2
            where code = $1 and phase = 'theme' and vote_round = $3 returning code
         )
         update room_players set vote = null where room in (select code from moved)`,
        [code, top.join(","), raw.vote_round, secs, early],
      );
    } else {
      // empatou de novo: sorteia entre os empatados do último resultado
      await db.query(
        `update rooms set phase = 'picked', phase_started_at = case when $5::boolean then now() else phase_started_at + make_interval(secs => $4::float8) end, picked_theme = $2, picked_tie = true where code = $1 and phase = 'theme' and vote_round = $3`,
        [code, top[randomInt(top.length)], raw.vote_round, secs, early],
      );
    }
  } else if (raw.phase === "picked") {
    // recomeça: novas perguntas do tema escolhido, placar zerado, só quem ficou
    const theme = raw.picked_theme ?? raw.theme;
    const items = await drawItems(raw.total, theme);
    if (!items) return;
    await db.query(
      `with moved as (
         update rooms set phase = 'intro', round = 0, theme = $2, items = $3::jsonb, phase_started_at = now(), started_at = now(),
                candidates = null, vote_round = 0, picked_theme = null, picked_tie = false
          where code = $1 and phase = 'picked' returning code
       ), gone as (
         delete from room_answers where room in (select code from moved)
       )
       update room_players set score = 0, prev_score = 0, hits = 0, again = null, vote = null where room in (select code from moved)`,
      [code, theme, JSON.stringify(items)],
    );
  }
}

export type Viewer = { playerId?: string; hostToken?: string };

export async function getState(code: string, viewer: Viewer): Promise<RoomState | null> {
  let raw = await fetchRaw(code);
  if (!raw) return null;
  for (let i = 0; i < 8; i++) {
    const d = PHASE_MS[raw.phase];
    // todo mundo respondeu: encerra a rodada sem esperar os 20 segundos
    const early =
      (raw.phase === "question" && raw.players.length > 0 && raw.answers.length >= raw.players.length && raw.el >= 1500) ||
      // votação do tema: todos já votaram, não precisa esperar os 10 segundos
      (raw.phase === "theme" && raw.players.length > 0 && raw.players.every((p) => p.vote !== null) && raw.el >= 1500);
    // final: todos os que ficaram já disseram que querem jogar de novo
    const rematch = raw.phase === "final" && raw.players.length > 0 && raw.players.every((p) => p.again === true);
    if (!early && !rematch && (d === undefined || raw.el < d)) break;
    await step(code, raw, early);
    const nx = await fetchRaw(code);
    if (!nx) return null;
    raw = nx;
  }
  if (Math.random() < 0.02) await sql().query("delete from rooms where expires_at < now()");

  const host = !!viewer.hostToken && hash(viewer.hostToken) === raw.host_hash;
  // o id secreto nunca sai do servidor: a lista de jogadores usa só o id público
  const all: PubPlayer[] = raw.players.map((p) => ({ id: p.pub, nick: p.nick, avatar: p.avatar, score: p.score, prev: p.prev, hits: p.hits }));
  const meRaw = viewer.playerId ? raw.players.find((p) => p.id === viewer.playerId) : undefined;
  const meRow = meRaw ? all.find((p) => p.id === meRaw.pub) : undefined;
  const base: RoomState = {
    phase: raw.phase,
    round: raw.round,
    total: raw.total,
    remainingMs: 0,
    playersCount: all.length,
    answered: raw.answers.length,
    sinceStartMs: raw.since,
    theme: raw.theme,
    again: null,
    themeVote: null,
    picked: null,
    question: null,
    reveal: null,
    players: [],
    me: null,
    host,
  };
  // quem não é anfitrião nem está na sala só enxerga o básico (existe, fase, quantos jogadores)
  if (!host && !meRow) return base;

  if (raw.phase === "final") base.again = { yes: raw.players.filter((p) => p.again === true).length, total: raw.players.length };
  if (raw.phase === "theme") {
    const candidates = (raw.candidates ?? THEME_IDS.join(",")).split(",");
    const counts = Object.fromEntries(candidates.map((c) => [c, raw.players.filter((p) => p.vote === c).length]));
    base.themeVote = { candidates, round: raw.vote_round, counts, myVote: meRaw?.vote ?? null };
  }
  if (raw.phase === "picked") base.picked = { theme: raw.picked_theme ?? raw.theme, tie: raw.picked_tie };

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
  if (meRow && meRaw) {
    const mine = raw.answers.find((a) => a.player === meRaw.id);
    const scores = all.map((p) => p.score);
    base.me = {
      pub: meRow.id,
      nick: meRow.nick,
      avatar: meRow.avatar,
      again: meRaw.again ?? null,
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

export async function joinRoom(code: string, nick: string, avatar: string, isHost = false): Promise<{ id: string } | "missing" | "closed" | "started" | "full" | "taken"> {
  const db = sql();
  const id = randomBytes(12).toString("hex");
  // tudo numa instrução só: sala existe e não expirou, ainda está no lobby, apelido não foi expulso e tem vaga
  const ins = (await db.query(
    `insert into room_players (room, id, nick, avatar, is_host)
     select $1, $2, $3, $4, $5
      where exists (select 1 from rooms where code = $1 and phase = 'lobby' and expires_at > now() and not (lower($3) = any(banned)))
        and (select count(*) from room_players where room = $1) < $6
     on conflict do nothing returning id`,
    [code, id, nick, avatar, isHost, MAX_PLAYERS],
  )) as unknown[];
  if (ins.length) return { id };
  const r = (await db.query(
    "select phase, (select count(*) from room_players where room = $1)::int as n, lower($2) = any(banned) as banned from rooms where code = $1 and expires_at > now()",
    [code, nick],
  )) as { phase: Phase; n: number; banned: boolean }[];
  if (!r.length) return "missing";
  if (r[0].phase === "final") return "closed";
  if (r[0].phase !== "lobby") return "started";
  if (r[0].banned) return "taken";
  if (r[0].n >= MAX_PLAYERS) return "full";
  return "taken";
}

/** Sala sem ninguém dentro não tem por que continuar guardada. */
async function dropIfEmpty(code: string): Promise<void> {
  await sql().query("delete from rooms where code = $1 and not exists (select 1 from room_players where room = $1)", [code]);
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

/** Sair da sala em qualquer fase: o jogador some do servidor (apelido e vaga liberados) e a rodada pode fechar sem ele. */
export async function leaveRoom(code: string, playerId: string): Promise<boolean> {
  const r = (await sql().query("delete from room_players where room = $1 and id = $2 returning id", [code, playerId])) as unknown[];
  if (r.length) {
    await dropIfEmpty(code);
    await getState(code, {});
  }
  return r.length > 0;
}

/** Quem quer jogar de novo fica; quem não quer sai da sala (o apelido some junto). */
export async function setAgain(code: string, playerId: string, again: boolean): Promise<boolean> {
  const inFinal = "exists (select 1 from rooms where code = $1 and phase = 'final')";
  if (again) {
    const r = (await sql().query(`update room_players set again = true where room = $1 and id = $2 and ${inFinal} returning id`, [code, playerId])) as unknown[];
    if (r.length) await getState(code, {}); // se foi o último a decidir, já abre a votação
    return r.length > 0;
  }
  const r = (await sql().query(`delete from room_players where room = $1 and id = $2 and ${inFinal} returning id`, [code, playerId])) as unknown[];
  if (r.length) {
    await dropIfEmpty(code);
    await getState(code, {}); // quem sai pode ser o último indeciso
  }
  return r.length > 0;
}

/** Voto no tema da revanche. Vale só até o fim dos 10 segundos e só para os temas em disputa. */
export async function voteTheme(code: string, playerId: string, theme: string): Promise<boolean> {
  const r = (await sql().query(
    `update room_players set vote = $3
      where room = $1 and id = $2
        and exists (select 1 from rooms where code = $1 and phase = 'theme'
                       and extract(epoch from (now() - phase_started_at)) <= $4::float8
                       and $3 = any(string_to_array(coalesce(candidates, ''), ',')))
      returning id`,
    [code, playerId, theme, THEME_VOTE_MS / 1000 + ANSWER_GRACE_SECS],
  )) as unknown[];
  return r.length > 0;
}

export type HostAction = "start" | "skip" | "end" | "kick" | "continue";

export async function hostAction(code: string, token: string, action: HostAction, playerId?: string): Promise<boolean> {
  const db = sql();
  const ok = (await db.query("select 1 from rooms where code = $1 and host_hash = $2 and expires_at > now()", [code, hash(token)])) as unknown[];
  if (!ok.length) return false;
  if (action === "end") {
    await db.query("delete from rooms where code = $1", [code]);
  } else if (action === "continue") {
    // segue só com quem já disse que quer jogar de novo (os que não responderam saem). O criador, que está apertando o botão, conta como quem quer.
    await db.query("update room_players set again = true where room = $1 and is_host and exists (select 1 from rooms where code = $1 and phase = 'final')", [code]);
    await db.query(
      "delete from room_players where room = $1 and again is not true and exists (select 1 from room_players where room = $1 and again = true) and exists (select 1 from rooms where code = $1 and phase = 'final')",
      [code],
    );
    await getState(code, {});
  } else if (action === "kick" && playerId) {
    // o criador conhece só o id público; o apelido expulso não entra de novo nesta sala
    await db.query(
      `with p as (delete from room_players where room = $1 and pub = $2 and not is_host returning lower(nick) as n)
       update rooms set banned = banned || (select array_agg(n) from p) where code = $1 and exists (select 1 from p)`,
      [code, playerId],
    );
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
