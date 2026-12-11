import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { limited } from "@/lib/ratelimit";
import { isRealTheme } from "@/lib/themeids";

export const runtime = "nodejs";

type Row = {
  id: string;
  pool: "S" | "M";
  question: string;
  options: string[];
  answer_index: number;
  hint: string;
  explanation: string;
};

export async function GET(req: Request) {
  // só chega aqui quando o cache da CDN não resolve (ex.: ?x=aleatório); o app usa a cópia embutida se der 429
  if (await limited(req, "questions", 60)) return NextResponse.json({ error: "muitas" }, { status: 429 });
  const t = new URL(req.url).searchParams.get("theme") ?? "pokemon";
  if (!isRealTheme(t)) return NextResponse.json({ error: "tema_invalido" }, { status: 400 });
  try {
    const rows = (await sql().query(
      "select id, pool, question, options, answer_index, hint, explanation from questions where active and theme = $1 order by id",
      [t],
    )) as Row[];
    const body = rows.map((r) => ({
      id: r.id,
      pool: r.pool,
      question: r.question,
      options: r.options,
      answerIndex: r.answer_index,
      hint: r.hint,
      explanation: r.explanation,
    }));
    return NextResponse.json(body, {
      headers: { "Cache-Control": "public, max-age=60, s-maxage=300, stale-while-revalidate=3600" },
    });
  } catch {
    return NextResponse.json({ error: "indisponivel" }, { status: 503 });
  }
}
