import { z } from "zod";

/** Resultado agregado de uma partida. Nunca carrega nomes, idades nem identificador de aparelho. */
export const gameSchema = z.object({
  mode: z.enum(["duo", "friends"]),
  playersCount: z.number().int().min(2).max(6),
  hits: z.number().int().min(0).max(60),
  total: z.number().int().min(1).max(60),
});
