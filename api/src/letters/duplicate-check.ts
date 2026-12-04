import { createHash } from 'node:crypto';
import { normalize } from './claim-check.js';

/*
 * Проверка «письмо уже есть в деле» (хакатон 04.12.2026). Чистые функции без базы и модели.
 * Хэш считается на лету из расшифрованного текста в памяти запроса и нигде не хранится:
 * новых открытых производных текста письма нет (docs/encryption.md).
 */

/** Нормализованный текст для сравнения: нижний регистр, пробелы и переносы схлопнуты (claim-check.normalize). */
export function normalizeForHash(text: string): string {
  return normalize(text);
}

export function letterHash(text: string): string {
  return createHash('sha256').update(normalizeForHash(text)).digest('hex');
}

/** Номер дела для сравнения: только буквы и цифры в нижнем регистре (как в LettersService.suggestions). */
export function normCaseNumber(s: string): string {
  return s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

export type LetterDecision = 'DUPLICATE' | 'CONTINUATION' | 'NEW_CASE';

export interface LetterCheck {
  decision: LetterDecision;
  /** цитата из нового письма (обязательно есть в его тексте) */
  quote: string | null;
  /** одно предложение по-русски */
  reason: string;
  /** при DUPLICATE: письмо дела, с которым совпал текст */
  duplicateOfLetterId?: string;
  /** кто принял решение: хэш в коде, модель или правило по номеру дела */
  by: 'HASH' | 'MODEL' | 'CASE_NUMBER';
}

/** Первое письмо дела с тем же нормализованным текстом. */
export function findDuplicate(
  newText: string,
  caseLetters: { id: string; text: string }[],
): string | null {
  const h = letterHash(newText);
  return caseLetters.find((l) => letterHash(l.text) === h)?.id ?? null;
}

/** Цитата для решения без модели: строка с номером дела, иначе первая непустая строка текста. */
export function pickQuote(text: string): string | null {
  const lines = text
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  return (
    lines.find((l) => /Aktenzeichen|Az\.|Geschäftszeichen/i.test(l)) ??
    lines[0] ??
    null
  );
}

/** Цитата обязана быть в тексте нового письма (после нормализации). */
export function quoteInText(quote: string, text: string): boolean {
  const q = normalizeForHash(quote);
  return q.length > 0 && normalizeForHash(text).includes(q);
}

/** Есть ли пересечение номеров дела (оба списка уже нормализованы normCaseNumber). */
export function sameCaseNumber(a: string[], b: string[]): boolean {
  const set = new Set(b);
  return a.some((n) => set.has(n));
}
