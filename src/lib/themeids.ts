/* Só os ids dos temas: leve o bastante para o servidor e para as salas usarem sem carregar as perguntas. */
export type ThemeId = "pokemon" | "dbz" | "cdz" | "yyh";
export const THEME_IDS: ThemeId[] = ["pokemon", "dbz", "cdz", "yyh"];
export const isTheme = (x: unknown): x is ThemeId => typeof x === "string" && (THEME_IDS as string[]).includes(x);
