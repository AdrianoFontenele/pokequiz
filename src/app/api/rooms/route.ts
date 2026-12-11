import { NextResponse } from "next/server";
import { z } from "zod";
import { limited, notJson } from "@/lib/ratelimit";
import { MAX_Q, MIN_Q } from "@/lib/room";
import { THEME_IDS } from "@/lib/themes";
import { createRoom } from "@/lib/roomdb";

export const runtime = "nodejs";

const body = z.object({ total: z.number().int().min(MIN_Q).max(MAX_Q), theme: z.enum(THEME_IDS as [string, ...string[]]).default("pokemon") });

export async function POST(req: Request) {
  if (await limited(req, "room", 8)) return NextResponse.json({ error: "muitas" }, { status: 429 });
  if (notJson(req)) return NextResponse.json({ error: "tipo_invalido" }, { status: 415 });
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "dados_invalidos" }, { status: 400 });
  try {
    const room = await createRoom(parsed.data.total, parsed.data.theme);
    if (!room) return NextResponse.json({ error: "tente_de_novo" }, { status: 503 });
    return NextResponse.json(room, { status: 201 });
  } catch {
    return NextResponse.json({ error: "indisponivel" }, { status: 503 });
  }
}
