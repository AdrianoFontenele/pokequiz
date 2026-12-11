import type { Question } from "./game";
import pokemon from "@/data/perguntas.json";
import dbz from "@/data/perguntas-dbz.json";
import cdz from "@/data/perguntas-cdz.json";
import yyh from "@/data/perguntas-yyh.json";

export type ThemeId = "pokemon" | "dbz" | "cdz" | "yyh";
/** O prêmio que abre no fim da partida: Pokébola, Esfera do Dragão, caixa da armadura ou ovo do Puu. */
export type Prize = { A: string; a: string };
export type Theme = { id: ThemeId; name: string; blurb: string; music: string; emoji: string; prize: Prize };

/* Cada tema tem a sua cópia embutida das perguntas (funciona offline) e a sua música.
   Os temas novos usam, por enquanto, a música do Pokémon (as deles chegam depois). */
export const THEMES: Theme[] = [
  { id: "pokemon", name: "Pokémon", blurb: "O quiz original, com o Professor Carvalhobot.", music: "/fundo.m4a", emoji: "⚡", prize: { A: "A Pokébola", a: "a Pokébola" } },
  { id: "dbz", name: "Dragon Ball Z", blurb: "Goku, Vegeta, Freeza e as Esferas do Dragão.", music: "/fundo.m4a", emoji: "🐉", prize: { A: "A Esfera do Dragão", a: "a Esfera do Dragão" } },
  { id: "cdz", name: "Cavaleiros do Zodíaco", blurb: "Seiya, as armaduras e as Doze Casas.", music: "/fundo.m4a", emoji: "🛡️", prize: { A: "A Caixa da Armadura", a: "a Caixa da Armadura" } },
  { id: "yyh", name: "Yu Yu Hakusho", blurb: "Yusuke, Kuwabara, Kurama e Hiei.", music: "/fundo.m4a", emoji: "👻", prize: { A: "O Ovo do Puu", a: "o Ovo do Puu" } },
];
export const THEME_IDS = THEMES.map((t) => t.id) as ThemeId[];
export const isTheme = (x: unknown): x is ThemeId => typeof x === "string" && (THEME_IDS as string[]).includes(x);
export const themeOf = (id: ThemeId): Theme => THEMES.find((t) => t.id === id) ?? THEMES[0];

const BUNDLES: Record<ThemeId, Question[]> = {
  pokemon: pokemon as Question[],
  dbz: dbz as Question[],
  cdz: cdz as Question[],
  yyh: yyh as Question[],
};
export const bundledFor = (id: ThemeId): Question[] => BUNDLES[id];

export const THEME_KEY = "pokequiz_theme_v1";
