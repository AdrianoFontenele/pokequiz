import { NextResponse } from "next/server";
import { z } from "zod";
import { limited, notJson } from "@/lib/ratelimit";
import { MAX_Q, MIN_Q, cleanNick, isAvatar } from "@/lib/room";
import { THEME_IDS } from "@/lib/themeids";
import { createRoom, joinRoom } from "@/lib/roomdb";

export const runtime = "nodejs";

const body = z.object({ nick: z.string().max(60), avatar: z.string().max(12), total: z.number().int().min(MIN_Q).max(MAX_Q), theme: z.enum(THEME_IDS as [string, ...string[]]).default("pokemon") });

export async function POST(req: Request) {
  if (await limited(req, "room", 8)) return NextResponse.json({ error: "muitas" }, { status: 429 });
  if (notJson(req)) return NextResponse.json({ error: "tipo_invalido" }, { status: 415 });
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "dados_invalidos" }, { status: 400 });
  const nick = cleanNick(parsed.data.nick);
  if (!nick || !isAvatar(parsed.data.avatar)) return NextResponse.json({ error: "apelido_invalido" }, { status: 400 });
  try {
    const room = await createRoom(parsed.data.total, parsed.data.theme);
    if (!room) return NextResponse.json({ error: "tente_de_novo" }, { status: 503 });
    // quem cria a sala já entra nela como primeiro jogador
    const me = await joinRoom(room.code, nick, parsed.data.avatar, true);
    if (typeof me === "string") return NextResponse.json({ error: "tente_de_novo" }, { status: 503 });
    return NextResponse.json({ ...room, id: me.id, nick }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "indisponivel" }, { status: 503 });
  }
}
