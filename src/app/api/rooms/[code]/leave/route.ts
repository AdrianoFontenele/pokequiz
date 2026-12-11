import { NextResponse } from "next/server";
import { z } from "zod";
import { limited, notJson } from "@/lib/ratelimit";
import { ROOM_CODE_RE } from "@/lib/room";
import { leaveRoom } from "@/lib/roomdb";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ code: string }> };
const body = z.object({ playerId: z.string().min(8).max(40) });

export async function POST(req: Request, ctx: Ctx) {
  if (await limited(req, "act", 600)) return NextResponse.json({ error: "muitas" }, { status: 429 });
  if (notJson(req)) return NextResponse.json({ error: "tipo_invalido" }, { status: 415 });
  const code = (await ctx.params).code.toUpperCase();
  if (!ROOM_CODE_RE.test(code)) return NextResponse.json({ error: "codigo_invalido" }, { status: 400 });
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "dados_invalidos" }, { status: 400 });
  try {
    await leaveRoom(code, parsed.data.playerId);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "indisponivel" }, { status: 503 });
  }
}
