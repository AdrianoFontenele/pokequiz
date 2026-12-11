// Gera src/data/perguntas-<tema>.json a partir de scripts/temas/<tema>.txt.
// Formato da linha: pergunta|certa|errada1|errada2|errada3|dica|explicação  (seções "# M" fáceis e "# S" difíceis)
import { readFileSync, writeFileSync } from "node:fs";

const TEMAS = { dbz: "DBZ", cdz: "CDZ", yyh: "YYH" };
let bad = 0;
for (const [file, pre] of Object.entries(TEMAS)) {
  const out = [];
  const seen = new Set();
  let pool = "M";
  const n = { M: 0, S: 0 };
  for (const raw of readFileSync(`scripts/temas/${file}.txt`, "utf8").split(/\r?\n/)) {
    const l = raw.trim();
    if (!l) continue;
    if (l.startsWith("# ")) {
      pool = l[2];
      continue;
    }
    const f = l.split("|");
    const err = (m) => {
      bad++;
      console.error(`${file}: ${m}: ${l.slice(0, 70)}`);
    };
    if (f.length !== 7) {
      err("campos=" + f.length);
      continue;
    }
    const [question, right, w1, w2, w3, hint, explanation] = f;
    const opts = [right, w1, w2, w3];
    if (new Set(opts).size !== 4) {
      err("opções repetidas");
      continue;
    }
    if (seen.has(question)) {
      err("pergunta repetida");
      continue;
    }
    seen.add(question);
    n[pool]++;
    const k = out.length;
    const options = opts.slice();
    const ai = k % 4;
    [options[0], options[ai]] = [options[ai], options[0]]; // a certa varia de posição
    out.push({ id: `${pre}-${pool}${String(n[pool]).padStart(2, "0")}`, pool, question, options, answerIndex: ai, hint, explanation });
  }
  writeFileSync(`src/data/perguntas-${file}.json`, JSON.stringify(out, null, 2) + "\n");
  console.log(file, out.length, n);
}
process.exit(bad ? 1 : 0);
