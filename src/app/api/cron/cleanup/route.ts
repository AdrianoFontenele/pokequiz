import { NextResponse } from "next/server";
import { sql } from "@/lib/db";

export const runtime = "nodejs";

/** Limpeza diária (cron da Vercel): apaga salas vencidas, com os apelidos e respostas, e contadores de limite antigos.
 *  Só apaga o que já venceu, então não há problema em qualquer um chamar. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== "Bearer " + secret) return NextResponse.json({ error: "nao_autorizado" }, { status: 401 });
  try {
    const rooms = (await sql().query("delete from rooms where expires_at < now() returning code")) as unknown[];
    await sql().query("delete from rate_limits where bucket < $1", [Math.floor(Date.now() / 60000) - 10]);
    return NextResponse.json({ ok: true, rooms: rooms.length }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "indisponivel" }, { status: 503 });
  }
}
