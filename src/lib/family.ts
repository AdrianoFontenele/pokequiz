import { randomInt } from "node:crypto";
import { z } from "zod";

// 6 caracteres, sem 0/O/1/I
export const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const codeSchema = z.string().regex(/^[A-HJ-NP-Z2-9]{6}$/);

export function newCode(): string {
  let c = "";
  for (let i = 0; i < 6; i++) c += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return c;
}

const ids = z.array(z.string().min(1).max(8)).max(60);
export const familyPutSchema = z.object({
  prizeSeen: z.boolean(),
  decks: z.object({ S: ids, M: ids }),
});
export type FamilyPut = z.infer<typeof familyPutSchema>;

export const gameSchema = z.object({
  familyCode: codeSchema.optional(),
  mode: z.enum(["duo", "friends"]),
  playersCount: z.number().int().min(2).max(6),
  hits: z.number().int().min(0).max(60),
  total: z.number().int().min(1).max(60),
});
