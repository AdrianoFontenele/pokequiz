/* Só os ids dos temas: leve o bastante para o servidor e para as salas usarem sem carregar as perguntas. */
export type RealThemeId = "pokemon" | "dbz" | "cdz" | "yyh";
/** "todos" não é um tema de verdade: mistura perguntas e músicas dos 4. */
export type ThemeId = RealThemeId | "todos";
export const REAL_THEME_IDS: RealThemeId[] = ["pokemon", "dbz", "cdz", "yyh"];
export const THEME_IDS: ThemeId[] = [...REAL_THEME_IDS, "todos"];
export const isTheme = (x: unknown): x is ThemeId => typeof x === "string" && (THEME_IDS as string[]).includes(x);
export const isRealTheme = (x: unknown): x is RealThemeId => typeof x === "string" && (REAL_THEME_IDS as string[]).includes(x);

/** Em "todos" o prêmio (e o robô) é de um dos 4, sorteado de forma estável a partir de uma semente (o código da sala). */
export function resolveTheme(t: ThemeId, seed: string): RealThemeId {
  if (t !== "todos") return t;
  let h = 0;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return REAL_THEME_IDS[h % REAL_THEME_IDS.length];
}
