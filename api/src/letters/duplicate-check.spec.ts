import { describe, expect, it } from 'vitest';
import { demoCompare } from '../llm/adapters/demo-compare.js';
import { CompareSchema } from '../llm/schemas/compare.schema.js';
import {
  findDuplicate,
  letterHash,
  normCaseNumber,
  normalizeForHash,
  pickQuote,
  quoteInText,
  sameCaseNumber,
} from './duplicate-check.js';

const A = 'Jobcenter Musterstadt\n\nAktenzeichen: JC-2026-1001\nBitte antworten Sie bis zum 30.11.2026.';

describe('Проверка «письмо уже в деле»', () => {
  it('хэш не зависит от регистра, пробелов и переносов строк', () => {
    const reflowed = '  JOBCENTER   Musterstadt \n\n\n aktenzeichen:  JC-2026-1001  Bitte antworten\nSie bis zum 30.11.2026. ';
    expect(letterHash(reflowed)).toBe(letterHash(A));
    expect(normalizeForHash(reflowed)).toBe(normalizeForHash(A));
  });

  it('другая дата даёт другой хэш', () => {
    expect(letterHash(A.replace('30.11.2026', '07.12.2026'))).not.toBe(letterHash(A));
  });

  it('findDuplicate возвращает письмо дела с тем же текстом, иначе null', () => {
    const inCase = [
      { id: 'l1', text: 'Другое письмо' },
      { id: 'l2', text: A },
    ];
    expect(findDuplicate(A.toUpperCase(), inCase)).toBe('l2');
    expect(findDuplicate('Совсем новый текст', inCase)).toBeNull();
    expect(findDuplicate(A, [])).toBeNull();
  });

  it('номера дела сравниваются без знаков и регистра', () => {
    expect(normCaseNumber('JC-2026/1001')).toBe('jc20261001');
    expect(sameCaseNumber([normCaseNumber('JC-2026-1001')], [normCaseNumber('jc 2026 1001')])).toBe(true);
    expect(sameCaseNumber([normCaseNumber('JC-2026-1001')], [normCaseNumber('JC-2026-9000')])).toBe(false);
  });

  it('цитата обязана быть в тексте нового письма', () => {
    expect(quoteInText('Aktenzeichen:  JC-2026-1001', A)).toBe(true);
    expect(quoteInText('Этого в письме нет', A)).toBe(false);
    expect(quoteInText('   ', A)).toBe(false);
    expect(pickQuote(A)).toBe('Aktenzeichen: JC-2026-1001');
  });

  it('demo compare: тот же текст — DUPLICATE, новая дата — CONTINUATION, ответ проходит схему', () => {
    const same = demoCompare(A, `--- Письмо 1 ---\n${A}`);
    expect(same.decision).toBe('DUPLICATE');
    const next = demoCompare(A.replace('30.11.2026', '07.12.2026'), `--- Письмо 1 ---\n${A}`);
    expect(next.decision).toBe('CONTINUATION');
    expect(next.reason).toContain('07.12.2026');
    for (const r of [same, next]) {
      expect(CompareSchema.parse(r)).toEqual(r);
      expect(quoteInText(r.quote, A) || quoteInText(r.quote, A.replace('30.11.2026', '07.12.2026'))).toBe(true);
    }
  });

  it('схема compare отвергает неизвестное решение и пустую цитату', () => {
    expect(CompareSchema.safeParse({ decision: 'MAYBE', quote: 'abc', reason: 'нет' }).success).toBe(false);
    expect(CompareSchema.safeParse({ decision: 'DUPLICATE', quote: '', reason: 'тот же текст' }).success).toBe(false);
  });
});
