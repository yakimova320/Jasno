import { describe, expect, it } from 'vitest';
import { decisionCorrect, sendToLangSmith, stateCorrect } from './langsmith.js';
import type { ChainsResult } from './chains.runner.js';

const out = { decision: 'DUPLICATE', by: 'HASH', quote: 'Aktenzeichen: JC-2026-1001', reason: 'Тот же текст.', state: { cases: 1, letters: 1, activeDeadlines: ['2026-11-30'] } };

describe('LangSmith: оценки и работа без ключа', () => {
  it('decision_correct: 1 при совпадении решения, иначе 0', () => {
    expect(decisionCorrect(out, { expectedDecision: 'DUPLICATE' })).toEqual({ key: 'decision_correct', score: 1 });
    expect(decisionCorrect(out, { expectedDecision: 'CONTINUATION' }).score).toBe(0);
    expect(decisionCorrect(undefined, { expectedDecision: 'DUPLICATE' }).score).toBe(0);
  });

  it('state_correct: 1 при совпадении состояния дела, иначе 0', () => {
    expect(stateCorrect(out, { expectedCaseState: { cases: 1, letters: 1, activeDeadlines: ['2026-11-30'] } }).score).toBe(1);
    expect(stateCorrect(out, { expectedCaseState: { cases: 1, letters: 2, activeDeadlines: ['2026-11-30'] } }).score).toBe(0);
    expect(stateCorrect({ ...out, state: null }, { expectedCaseState: {} }).score).toBe(0);
  });

  it('без LANGSMITH_API_KEY ничего не отправляется и нет ошибки', async () => {
    const result = { label: 'after', chains: [] } as unknown as ChainsResult;
    await expect(sendToLangSmith(result, [], {})).resolves.toBeNull();
  });
});
