// Gera public/qr-missao-treinador.svg (QR Code com correção de erro H, módulos arredondados
// azul-marinho, moldura amarela e azul, Pokébola no centro). Uso: npm run qr -- <url>
import { writeFileSync } from "node:fs";
import QRCode from "qrcode";

const url = process.argv[2] || "https://pokequiz-poke-quiz1.vercel.app";
const qr = QRCode.create(url, { errorCorrectionLevel: "H" });
const n = qr.modules.size;
const data = qr.modules.data;

const NAVY = "#14275e", BLUE = "#2a4fb8", GOLD = "#ffcb05", RED = "#e5383b", INK = "#10193a";
const W = 1000, H = 1420;
const cell = 20;
const qrSize = n * cell;
const px = (W - qrSize) / 2;
const py = 360;
const cx = px + qrSize / 2, cy = py + qrSize / 2;
const ballR = 56;
const clear = ballR + 16; // zona livre em volta da Pokébola (bem abaixo do limite de correção H)

const inFinder = (r, c) => (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);
let mods = "";
for (let r = 0; r < n; r++) {
  for (let c = 0; c < n; c++) {
    if (!data[r * n + c]) continue;
    if (inFinder(r, c)) continue; // olhos do QR são desenhados sólidos, abaixo
    const x = px + c * cell, y = py + r * cell;
    const mx = x + cell / 2, my = y + cell / 2;
    if (Math.hypot(mx - cx, my - cy) < clear) continue;
    mods += `<rect x="${x + 0.5}" y="${y + 0.5}" width="${cell - 1}" height="${cell - 1}" rx="${cell * 0.3}"/>`;
  }
}

let eyes = "";
for (const [er, ec] of [[0, 0], [0, n - 7], [n - 7, 0]]) {
  const x = px + ec * cell, y = py + er * cell, o = cell * 7, i = cell * 3;
  eyes += `<path fill-rule="evenodd" d="M${x + 18} ${y}h${o - 36}a18 18 0 0 1 18 18v${o - 36}a18 18 0 0 1 -18 18h${-(o - 36)}a18 18 0 0 1 -18 -18v${-(o - 36)}a18 18 0 0 1 18 -18zM${x + cell + 10} ${y + cell}h${o - 2 * cell - 20}a10 10 0 0 1 10 10v${o - 2 * cell - 20}a10 10 0 0 1 -10 10h${-(o - 2 * cell - 20)}a10 10 0 0 1 -10 -10v${-(o - 2 * cell - 20)}a10 10 0 0 1 10 -10z"/>`;
  eyes += `<rect x="${x + cell * 2}" y="${y + cell * 2}" width="${i}" height="${i}" rx="10"/>`;
}

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
<title>QR Code: Missão Treinador, PokéQuiz do Carvalhobot</title>
<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${BLUE}"/><stop offset="1" stop-color="#0d1a40"/></linearGradient></defs>
<rect width="${W}" height="${H}" fill="url(#bg)"/>
<rect x="28" y="28" width="${W - 56}" height="${H - 56}" rx="56" fill="none" stroke="${GOLD}" stroke-width="16"/>
<rect x="52" y="52" width="${W - 104}" height="${H - 104}" rx="40" fill="none" stroke="${NAVY}" stroke-width="6"/>
<text x="${W / 2}" y="185" text-anchor="middle" font-family="'Lilita One','Arial Black',sans-serif" font-size="96" fill="${GOLD}" stroke="${NAVY}" stroke-width="10" paint-order="stroke">Missão: Treinador</text>
<text x="${W / 2}" y="252" text-anchor="middle" font-family="'Nunito',Arial,sans-serif" font-weight="800" font-size="40" fill="#dbe6ff">A Prova do Professor Carvalhobot</text>
<rect x="${px - 76}" y="${py - 76}" width="${qrSize + 152}" height="${qrSize + 152}" rx="48" fill="#fff" stroke="${GOLD}" stroke-width="12"/>
<g fill="${NAVY}">${mods}${eyes}</g>
<g transform="translate(${cx} ${cy})">
  <circle r="${ballR}" fill="#fff" stroke="${INK}" stroke-width="9"/>
  <path d="M ${-ballR} 0 A ${ballR} ${ballR} 0 0 1 ${ballR} 0 Z" fill="${RED}" stroke="${INK}" stroke-width="9" stroke-linejoin="round"/>
  <rect x="${-ballR}" y="-5" width="${ballR * 2}" height="10" fill="${INK}"/>
  <circle r="19" fill="#fff" stroke="${INK}" stroke-width="9"/>
</g>
<text x="${W / 2}" y="${py + qrSize + 175}" text-anchor="middle" font-family="'Lilita One','Arial Black',sans-serif" font-size="72" fill="${GOLD}" stroke="${NAVY}" stroke-width="8" paint-order="stroke">Aponte a câmera e jogue!</text>
<text x="${W / 2}" y="${py + qrSize + 240}" text-anchor="middle" font-family="'Nunito',Arial,sans-serif" font-weight="800" font-size="34" fill="#dbe6ff">${url.replace(/^https?:\/\//, "")}</text>
</svg>
`;
writeFileSync("public/qr-missao-treinador.svg", svg);
console.log("QR gerado para", url, "| módulos:", n, "| nível de correção: H");
