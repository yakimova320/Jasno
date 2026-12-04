/**
 * pnpm eval:chains — цепочки из двух писем (хакатон 04.12.2026): «письмо уже есть в деле».
 * По умолчанию demo (без модели). --real: настоящая модель из api/.env, только для кейсов 3–5.
 * --label before|after: имя отчёта reports/chains-<label>.json (по умолчанию after).
 * Есть LANGSMITH_API_KEY и пакет langsmith: кейсы уходят датасетом, прогон — экспериментом chains-<label>.
 * --upload reports/chains-before.json: отправить уже сохранённый отчёт в LangSmith без нового прогона.
 * --only 01_same_file_twice,03_repeat_new_deadline: часть кейсов.
 * Своя временная схема PostgreSQL и хранилище, удаляются и при ошибке (как у pnpm eval).
 */
import 'reflect-metadata';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadEnvFiles } from '../config/load-env-files.js';
import { chainsTable, loadChains, runChains, type ChainsResult } from '../eval/chains.runner.js';
import { sendToLangSmith } from '../eval/langsmith.js';

const apiDir = resolve(import.meta.dirname, '..', '..');
loadEnvFiles(apiDir);
const arg = (name: string) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const upload = arg('--upload');
const label = arg('--label') ?? 'after';
if (!/^[a-z0-9-]+$/.test(label)) throw new Error('--label: латиница, цифры и дефис');
const real = process.argv.includes('--real');
const only = arg('--only')?.split(',').map((s) => s.trim()).filter(Boolean);
const root = resolve(apiDir, '..');

if (upload) {
  // уже сохранённый отчёт («до») в LangSmith, без нового прогона: pnpm eval:chains -- --upload reports/chains-before.json
  const saved = JSON.parse(readFileSync(resolve(root, upload), 'utf8')) as ChainsResult;
  const ls = await sendToLangSmith(saved, loadChains(resolve(root, 'fixtures', 'chains')), process.env, (l) => console.log(l));
  console.log(ls ? `LangSmith: эксперимент ${ls.experiment}, датасет jasno-chains` : 'LangSmith: нужен LANGSMITH_API_KEY в окружении и пакет langsmith, ничего не отправлено');
  process.exit(0);
}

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
// LangSmith (необязательно): есть LANGSMITH_API_KEY и пакет langsmith — датасет и эксперимент chains-<label>
try {
  const ls = await sendToLangSmith(result, loadChains(resolve(root, 'fixtures', 'chains')), process.env, (l) => console.log(l));
  if (ls) console.log(`LangSmith: эксперимент ${ls.experiment}, датасет jasno-chains`);
  else if (process.env.LANGSMITH_API_KEY) console.log('LangSmith: ничего не отправлено');
} catch (e) {
  console.log(`LangSmith: сбой отправки, таблица и отчёт не затронуты (${e instanceof Error ? e.message : String(e)})`);
}
process.exitCode = result.passed === result.total ? 0 : 1;
