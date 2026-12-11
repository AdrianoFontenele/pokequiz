import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { gameSchema } from "@/lib/family";
import { limited, notJson } from "@/lib/ratelimit";

export const runtime = "nodejs";

export async function POST(req: Request) {
  if (await limited(req, "games", 30)) return NextResponse.json({ error: "muitas" }, { status: 429 });
  if (notJson(req)) return NextResponse.json({ error: "tipo_invalido" }, { status: 415 });
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ error: "json_invalido" }, { status: 400 });
  }
  const g = gameSchema.safeParse(json);
  if (!g.success || g.data.hits > g.data.total) {
    return NextResponse.json({ error: "dados_invalidos" }, { status: 400 });
  }
  try {
    const d = g.data;
    await sql().query(
      `insert into games (family_code, mode, players_count, hits, total)
       values ((select code from families where code = $1), $2, $3, $4, $5)`,
      [d.familyCode ?? null, d.mode, d.playersCount, d.hits, d.total],
    );
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "indisponivel" }, { status: 503 });
  }
}
