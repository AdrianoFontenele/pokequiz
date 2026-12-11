import { createHmac } from "node:crypto";
import { sql } from "./db";

// Limite simples por IP, em janelas de 1 minuto. O IP nunca é guardado: só um hash.
export async function limited(req: Request, scope: string, max: number): Promise<boolean> {
  const fwd = req.headers.get("x-forwarded-for") ?? "";
  const ip = fwd.split(",")[0]?.trim() || "desconhecido";
  // HMAC com um segredo do servidor: o hash do IP não dá para desfazer por força bruta se o banco vazar
  const key = scope + ":" + createHmac("sha256", process.env.RATE_SALT ?? process.env.DATABASE_URL ?? "pokequiz").update(ip).digest("hex").slice(0, 24);
  const bucket = Math.floor(Date.now() / 60000);
  try {
    const rows = (await sql().query(
      `insert into rate_limits (key, bucket) values ($1, $2)
       on conflict (key, bucket) do update set count = rate_limits.count + 1
       returning count`,
      [key, bucket],
    )) as { count: number }[];
    if (Math.random() < 0.02) {
      await sql().query("delete from rate_limits where bucket < $1", [bucket - 5]);
    }
    return (rows[0]?.count ?? 1) > max;
  } catch {
    return false; // se o limitador falhar, não derruba o jogo
  }
}

/** Só aceita JSON de verdade: bloqueia o POST "simples" de outros sites (text/plain, sem preflight). */
export function notJson(req: Request): boolean {
  return !(req.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json");
}
