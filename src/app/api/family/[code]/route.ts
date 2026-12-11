import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { codeSchema, familyPutSchema } from "@/lib/family";
import { limited, notJson } from "@/lib/ratelimit";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ code: string }> };

export async function GET(req: Request, ctx: Ctx) {
  if (await limited(req, "get", 120)) return NextResponse.json({ error: "muitas" }, { status: 429 });
  const parsed = codeSchema.safeParse((await ctx.params).code.toUpperCase());
  if (!parsed.success) return NextResponse.json({ error: "codigo_invalido" }, { status: 400 });
  try {
    const rows = (await sql().query("select prize_seen, decks from families where code = $1", [
      parsed.data,
    ])) as { prize_seen: boolean; decks: { S: string[]; M: string[] } }[];
    if (!rows.length) return NextResponse.json({ error: "nao_encontrado" }, { status: 404 });
    return NextResponse.json(
      { prizeSeen: rows[0].prize_seen, decks: rows[0].decks },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json({ error: "indisponivel" }, { status: 503 });
  }
}

export async function PUT(req: Request, ctx: Ctx) {
  if (await limited(req, "put", 60)) return NextResponse.json({ error: "muitas" }, { status: 429 });
  if (notJson(req)) return NextResponse.json({ error: "tipo_invalido" }, { status: 415 });
  const code = codeSchema.safeParse((await ctx.params).code.toUpperCase());
  if (!code.success) return NextResponse.json({ error: "codigo_invalido" }, { status: 400 });
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ error: "json_invalido" }, { status: 400 });
  }
  const body = familyPutSchema.safeParse(json);
  if (!body.success) return NextResponse.json({ error: "dados_invalidos" }, { status: 400 });
  try {
    // só ids de perguntas que existem
    const known = (await sql().query("select id from questions")) as { id: string }[];
    const set = new Set(known.map((k) => k.id));
    const clean = {
      S: body.data.decks.S.filter((i) => set.has(i)),
      M: body.data.decks.M.filter((i) => set.has(i)),
    };
    // prize_seen nunca volta de true para false
    const rows = (await sql().query(
      `update families set prize_seen = prize_seen or $2, decks = $3::jsonb, updated_at = now()
       where code = $1 returning code`,
      [code.data, body.data.prizeSeen, JSON.stringify(clean)],
    )) as unknown[];
    if (!rows.length) return NextResponse.json({ error: "nao_encontrado" }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "indisponivel" }, { status: 503 });
  }
}
