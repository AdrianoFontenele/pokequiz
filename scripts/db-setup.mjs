// Aplica db/schema.sql e faz o seed das perguntas. Uso: npm run db:setup
// Lê DATABASE_URL do ambiente ou de .env.local. Nunca imprime o valor.
import { readFileSync, existsSync } from "node:fs";
import { neon } from "@neondatabase/serverless";

function loadEnv() {
  if (process.env.DATABASE_URL || !existsSync(".env.local")) return;
  for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*DATABASE_URL\s*=\s*"?([^"\r\n]*)"?\s*$/);
    if (m) process.env.DATABASE_URL = m[1];
  }
}
loadEnv();

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL não definida (use .env.local).");
  process.exit(1);
}
const host = new URL(process.env.DATABASE_URL).hostname;
console.log("Banco alvo:", host);

const sql = neon(process.env.DATABASE_URL);

const schema = readFileSync("db/schema.sql", "utf8")
  .split(";")
  .map((s) => s.trim())
  .filter(Boolean);
for (const stmt of schema) await sql.query(stmt);
console.log("Schema aplicado.");

const perguntas = JSON.parse(readFileSync("PokeQuiz_arquivos/perguntas.json", "utf8"));
for (const q of perguntas) {
  await sql.query(
    `insert into questions (id, pool, question, options, answer_index, hint, explanation)
     values ($1,$2,$3,$4::jsonb,$5,$6,$7)
     on conflict (id) do update set pool=excluded.pool, question=excluded.question,
       options=excluded.options, answer_index=excluded.answer_index,
       hint=excluded.hint, explanation=excluded.explanation`,
    [q.id, q.pool, q.question, JSON.stringify(q.options), q.answerIndex, q.hint, q.explanation],
  );
}
const [{ n }] = await sql.query("select count(*)::int as n from questions");
console.log(`Seed concluído: ${n} perguntas no banco.`);
