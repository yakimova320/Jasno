import { normalize } from '../../letters/claim-check.js';
import { pickQuote } from '../../letters/duplicate-check.js';

/*
 * Demo-режим compare.v1 (хакатон 04.12): ответ без модели, по тексту и датам.
 * Тот же текст после нормализации: DUPLICATE. Номер дела тот же, даты или текст другие: CONTINUATION.
 * Решение NEW_CASE по номеру дела принимает код до модели, сюда оно не доходит.
 */
const DATE = /\d{1,2}\.\d{1,2}\.\d{4}/g;

export function demoCompare(newLetter: string, caseLetters: string) {
  const quote = pickQuote(newLetter) ?? newLetter.slice(0, 80);
  const same = normalize(caseLetters).includes(normalize(newLetter));
  if (same)
    return {
      decision: 'DUPLICATE',
      quote,
      reason: 'Текст нового письма совпадает с письмом, которое уже в деле.',
    };
  const known = new Set(caseLetters.match(DATE) ?? []);
  const fresh = (newLetter.match(DATE) ?? []).filter((d) => !known.has(d));
  return {
    decision: 'CONTINUATION',
    quote,
    reason: fresh.length
      ? `В письме есть новая дата ${fresh[0]}, оно продолжает дело.`
      : 'Письмо с тем же номером дела, но с другим содержанием: оно продолжает дело.',
  };
}
