import { NextResponse } from "next/server";
import { ROOM_CODE_RE } from "@/lib/room";
import { getState } from "@/lib/roomdb";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ code: string }> };

export async function GET(req: Request, ctx: Ctx) {
  const code = (await ctx.params).code.toUpperCase();
  if (!ROOM_CODE_RE.test(code)) return NextResponse.json({ error: "codigo_invalido" }, { status: 400 });
  const playerId = new URL(req.url).searchParams.get("p") ?? undefined;
  const hostToken = req.headers.get("x-host-token") ?? undefined;
  try {
    const state = await getState(code, { playerId: playerId?.slice(0, 40), hostToken: hostToken?.slice(0, 80) });
    if (!state) return NextResponse.json({ error: "nao_encontrado" }, { status: 404 });
    return NextResponse.json(state);
  } catch {
    return NextResponse.json({ error: "indisponivel" }, { status: 503 });
  }
}
