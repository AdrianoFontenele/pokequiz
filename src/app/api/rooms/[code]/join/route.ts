import { NextResponse } from "next/server";
import { z } from "zod";
import { limited, notJson } from "@/lib/ratelimit";
import { ROOM_CODE_RE, cleanNick, isAvatar } from "@/lib/room";
import { joinRoom } from "@/lib/roomdb";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ code: string }> };
const body = z.object({ nick: z.string().max(60), avatar: z.string().max(12) });

export async function POST(req: Request, ctx: Ctx) {
  // limite folgado: uma turma inteira costuma entrar pelo mesmo Wi-Fi (mesmo IP)
  if (await limited(req, "join", 150)) return NextResponse.json({ error: "muitas" }, { status: 429 });
  if (notJson(req)) return NextResponse.json({ error: "tipo_invalido" }, { status: 415 });
  const code = (await ctx.params).code.toUpperCase();
  if (!ROOM_CODE_RE.test(code)) return NextResponse.json({ error: "codigo_invalido" }, { status: 400 });
  const parsed = body.safeParse(await req.json().catch(() => null));
  const nick = parsed.success ? cleanNick(parsed.data.nick) : "";
  if (!nick || !parsed.success || !isAvatar(parsed.data.avatar)) return NextResponse.json({ error: "apelido_invalido" }, { status: 400 });
  try {
    const r = await joinRoom(code, nick, parsed.data.avatar);
    if (r === "missing") return NextResponse.json({ error: "nao_encontrado" }, { status: 404 });
    if (r === "started") return NextResponse.json({ error: "ja_comecou" }, { status: 409 });
    if (r === "closed") return NextResponse.json({ error: "sala_encerrada" }, { status: 409 });
    if (r === "full") return NextResponse.json({ error: "sala_cheia" }, { status: 409 });
    if (r === "taken") return NextResponse.json({ error: "apelido_em_uso" }, { status: 409 });
    return NextResponse.json({ id: r.id, nick }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "indisponivel" }, { status: 503 });
  }
}
