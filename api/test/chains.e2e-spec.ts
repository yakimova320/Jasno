import { resolve } from 'node:path';
import { runChains } from '../src/eval/chains.runner.js';

/*
 * Хакатон 04.12.2026: цепочки из двух писем в demo-режиме, без настоящей модели.
 * Кейсы 1–5 из fixtures/chains: решение по второму письму и состояние дела. Песочница удаляется сама.
 * Кейсы 1 и 2 (дубликат) на коде до исправления красные: проверки «письмо уже в деле» там нет.
 */
const BASE = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL ?? 'postgresql://jasno:jasno@localhost:5432/jasno';
const ROOT = resolve(import.meta.dirname, '..', '..');

describe('Цепочки писем (хакатон 04.12, demo)', () => {
  it('дубликат, продолжение и другое дело: решение и состояние дела по всем кейсам', async () => {
    const r = await runChains({
      baseDatabaseUrl: BASE,
      chainsDir: resolve(ROOT, 'fixtures', 'chains'),
      lettersDir: resolve(ROOT, 'fixtures', 'letters'),
      label: 'test',
      env: { NODE_ENV: 'test' },
    });
    expect(r.total).toBe(5);
    const failed = r.chains.filter((c) => !c.ok).map((c) => `${c.id}: ${c.expectedDecision} → ${c.decision}`);
    expect(failed).toEqual([]);
  }, 180_000);

  it('дубликат решает код по хэшу, модель для кейсов 1, 2 и 5 не вызывается', async () => {
    const r = await runChains({
      baseDatabaseUrl: BASE,
      chainsDir: resolve(ROOT, 'fixtures', 'chains'),
      lettersDir: resolve(ROOT, 'fixtures', 'letters'),
      label: 'test',
      only: ['01_same_file_twice', '02_same_letter_reflowed'],
      env: { NODE_ENV: 'test' },
    });
    expect(r.chains.map((c) => c.by)).toEqual(['HASH', 'HASH']);
    expect(r.chains.every((c) => c.quote)).toBe(true);
  }, 120_000);
});
