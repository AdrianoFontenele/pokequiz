import type { Question } from "./game";
import pokemon from "@/data/perguntas.json";
import dbz from "@/data/perguntas-dbz.json";
import cdz from "@/data/perguntas-cdz.json";
import yyh from "@/data/perguntas-yyh.json";

import { REAL_THEME_IDS, THEME_IDS, isRealTheme, isTheme, resolveTheme, type RealThemeId, type ThemeId } from "./themeids";

export { REAL_THEME_IDS, THEME_IDS, isRealTheme, isTheme, resolveTheme };
export type { RealThemeId, ThemeId };
/** O prêmio que abre no fim da partida: Pokébola, Esfera do Dragão, caixa da armadura ou ovo do Puu. */
export type Prize = { A: string; a: string };
export type Theme = { id: ThemeId; name: string; blurb: string; music: string; emoji: string; prize: Prize };

/* Cada tema tem a sua cópia embutida das perguntas (funciona offline) e a sua música.
   O "Todos os temas" mistura as perguntas e toca as 4 músicas em ordem aleatória. */
export const THEMES: Theme[] = [
  { id: "pokemon", name: "Pokémon", blurb: "O quiz original, com o Professor Carvalhobot.", music: "/fundo.m4a", emoji: "⚡", prize: { A: "A Pokébola", a: "a Pokébola" } },
  { id: "dbz", name: "Dragon Ball Z", blurb: "Goku, Vegeta, Freeza e as Esferas do Dragão.", music: "/musica-dbz.m4a", emoji: "🐉", prize: { A: "A Esfera do Dragão", a: "a Esfera do Dragão" } },
  { id: "cdz", name: "Cavaleiros do Zodíaco", blurb: "Seiya, as armaduras e as Doze Casas.", music: "/musica-cdz.m4a", emoji: "🛡️", prize: { A: "A Caixa da Armadura", a: "a Caixa da Armadura" } },
  { id: "yyh", name: "Yu Yu Hakusho", blurb: "Yusuke, Kuwabara, Kurama e Hiei.", music: "/musica-yyh.m4a", emoji: "👻", prize: { A: "O Ovo do Puu", a: "o Ovo do Puu" } },
  { id: "todos", name: "Todos os temas", blurb: "Perguntas e músicas dos 4 temas misturadas. Ninguém sabe qual vem!", music: "", emoji: "🎲", prize: { A: "A Pokébola", a: "a Pokébola" } },
];
/** A música do tema, ou as 4 em ordem aleatória no "todos". */
export const musicOf = (id: ThemeId): string | string[] => (id === "todos" ? THEMES.filter((t) => t.id !== "todos").map((t) => t.music) : themeOf(id).music);
export const themeOf = (id: ThemeId): Theme => THEMES.find((t) => t.id === id) ?? THEMES[0];

const BUNDLES: Record<RealThemeId, Question[]> = {
  pokemon: pokemon as Question[],
  dbz: dbz as Question[],
  cdz: cdz as Question[],
  yyh: yyh as Question[],
};
export const bundledFor = (id: ThemeId): Question[] => (id === "todos" ? REAL_THEME_IDS.flatMap((t) => BUNDLES[t]) : BUNDLES[id]);

export const THEME_KEY = "pokequiz_theme_v1";
