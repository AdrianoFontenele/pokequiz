import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { newCode } from "@/lib/family";
import { limited } from "@/lib/ratelimit";

export const runtime = "nodejs";

export async function POST(req: Request) {
  if (await limited(req, "family", 10)) return NextResponse.json({ error: "muitas" }, { status: 429 });
  try {
    for (let i = 0; i < 5; i++) {
      const code = newCode();
      const rows = (await sql().query(
        "insert into families (code) values ($1) on conflict do nothing returning code",
        [code],
      )) as { code: string }[];
      if (rows.length) return NextResponse.json({ code }, { status: 201 });
    }
    return NextResponse.json({ error: "tente_de_novo" }, { status: 503 });
  } catch {
    return NextResponse.json({ error: "indisponivel" }, { status: 503 });
  }
}
