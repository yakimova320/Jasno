/**
 * pnpm eval:chains — цепочки из двух писем (хакатон 04.12.2026): «письмо уже есть в деле».
 * По умолчанию demo (без модели). --real: настоящая модель из api/.env, только для кейсов 3–5.
 * --label before|after: имя отчёта reports/chains-<label>.json (по умолчанию after).
 * --only 01_same_file_twice,03_repeat_new_deadline: часть кейсов.
 * Своя временная схема PostgreSQL и хранилище, удаляются и при ошибке (как у pnpm eval).
 */
import 'reflect-metadata';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadEnvFiles } from '../config/load-env-files.js';
import { chainsTable, runChains } from '../eval/chains.runner.js';

const apiDir = resolve(import.meta.dirname, '..', '..');
loadEnvFiles(apiDir);
const arg = (name: string) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const label = arg('--label') ?? 'after';
if (!/^[a-z0-9-]+$/.test(label)) throw new Error('--label: латиница, цифры и дефис');
const real = process.argv.includes('--real');
const only = arg('--only')?.split(',').map((s) => s.trim()).filter(Boolean);
const root = resolve(apiDir, '..');

const result = await runChains({
  baseDatabaseUrl: process.env.DATABASE_URL ?? 'postgresql://jasno:jasno@localhost:5432/jasno',
  chainsDir: resolve(root, 'fixtures', 'chains'),
  lettersDir: resolve(root, 'fixtures', 'letters'),
  label,
  real,
  only: real ? (only ?? ['03_repeat_new_deadline', '04_receipt_confirmation', '05_other_case_number']) : only,
  log: (line) => console.log(line),
});
const outDir = resolve(root, 'reports');
mkdirSync(outDir, { recursive: true });
writeFileSync(resolve(outDir, `chains-${label}.json`), JSON.stringify(result, null, 2) + '\n');
console.log(`\n${chainsTable(result)}`);
console.log(`\nМодель: ${result.provider} / ${result.model}; обращений к модели ${result.modelCalls}`);
console.log(`Отчёт: reports/chains-${label}.json`);
process.exitCode = result.passed === result.total ? 0 : 1;
