import { NextResponse } from "next/server";
import { z } from "zod";
import { limited, notJson } from "@/lib/ratelimit";
import { ROOM_CODE_RE } from "@/lib/room";
import { hostAction } from "@/lib/roomdb";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ code: string }> };
const body = z.object({ action: z.enum(["start", "skip", "end", "kick", "continue"]), playerId: z.string().max(40).optional() });

export async function POST(req: Request, ctx: Ctx) {
  if (await limited(req, "act", 600)) return NextResponse.json({ error: "muitas" }, { status: 429 });
  if (notJson(req)) return NextResponse.json({ error: "tipo_invalido" }, { status: 415 });
  const code = (await ctx.params).code.toUpperCase();
  const token = req.headers.get("x-host-token") ?? "";
  if (!ROOM_CODE_RE.test(code) || !token) return NextResponse.json({ error: "dados_invalidos" }, { status: 400 });
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "dados_invalidos" }, { status: 400 });
  try {
    const ok = await hostAction(code, token.slice(0, 80), parsed.data.action, parsed.data.playerId);
    return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "nao_autorizado" }, { status: 403 });
  } catch {
    return NextResponse.json({ error: "indisponivel" }, { status: 503 });
  }
}
