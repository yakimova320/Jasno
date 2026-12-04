import { z } from 'zod';

/** Ответ compare.v1 (хакатон 04.12): новое письмо против писем дела с тем же номером. */
export const CompareSchema = z.object({
  decision: z.enum(['DUPLICATE', 'CONTINUATION', 'NEW_CASE']),
  /** цитата из нового письма; кодом проверяется, что она есть в его тексте */
  quote: z.string().trim().min(3).max(400),
  /** одно предложение по-русски */
  reason: z.string().trim().min(5).max(300),
});
export type CompareResult = z.infer<typeof CompareSchema>;
