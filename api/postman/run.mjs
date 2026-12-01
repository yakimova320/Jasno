// pnpm postman — прогон коллекции Postman одной командой (REV-B1, #186).
//
// Поднимает свой API: своя схема базы postman_<время>, LLM_MODE=demo (без сети и расходов),
// без файлов .env, ENCRYPTION_REQUIRED=false (Postman не умеет шифрование браузера E01),
// демо-кабинет (seed) и служебный токен n8n. Потом newman, потом схема и файлы удаляются.
// Нужна запущенная база: pnpm db:up.
import { execFileSync, execSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { rmSync } from 'node:fs';
import { resolve } from 'node:path';
import pg from 'pg';
import { generateRecoverySecret } from '@jasno/shared';

const API_DIR = resolve(import.meta.dirname, '..');
const ROOT = resolve(API_DIR, '..');
const PORT = process.env.JASNO_POSTMAN_PORT ?? '3300';
const BASE = `http://127.0.0.1:${PORT}`;
const SCHEMA = `postman_${Date.now()}`;
const STORAGE = resolve(API_DIR, 'storage-postman');

const baseDb = new URL(process.env.DATABASE_URL ?? 'postgresql://jasno:jasno@localhost:5432/jasno');
baseDb.searchParams.delete('schema');
const dbUrl = new URL(baseDb);
dbUrl.searchParams.set('schema', SCHEMA);

// Секреты только для этого прогона: в вывод не попадают.
const demoPassword = `Pm-${randomBytes(12).toString('hex')}`;
const n8nToken = randomBytes(24).toString('hex');

const env = {
  PATH: process.env.PATH,
  HOME: process.env.HOME,
  SYSTEMROOT: process.env.SYSTEMROOT,
  JASNO_SKIP_ENV_FILES: '1',
  NODE_ENV: 'development',
  HOST: '127.0.0.1',
  PORT,
  DATABASE_URL: dbUrl.toString(),
  LLM_MODE: 'demo',
  STORAGE_DIR: STORAGE,
  ENCRYPTION_REQUIRED: 'false',
  // коллекция регистрирует много пользователей с одного IP
  RATE_LIMIT_IP: 'false',
  REMINDER_DELIVERY: 'n8n',
  N8N_REMINDER_TOKEN: n8nToken,
  DEMO_PASSWORD: demoPassword,
  DEMO_RECOVERY_SECRET: await generateRecoverySecret(),
};

const run = (args, extra = {}) =>
  execFileSync(process.execPath, args, { cwd: API_DIR, env: { ...env, ...extra }, stdio: 'inherit' });

async function dropSchema() {
  const client = new pg.Client({ connectionString: baseDb.toString() });
  await client.connect();
  try {
    await client.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
  } finally {
    await client.end();
  }
}

let server;
let code = 1;
try {
  console.log('Сборка API…');
  execSync('pnpm --filter @jasno/shared build && pnpm --filter jasno-api build', { cwd: ROOT, stdio: 'inherit' });
  console.log(`Схема ${SCHEMA}: миграции и демо-кабинет…`);
  run([resolve(API_DIR, 'node_modules', 'prisma', 'build', 'index.js'), 'migrate', 'deploy']);
  run([resolve(API_DIR, 'dist', 'scripts', 'seed.js')]);

  server = spawn(process.execPath, [resolve(API_DIR, 'dist', 'main.js')], { cwd: API_DIR, env, stdio: 'ignore' });
  for (let i = 0; ; i++) {
    const ok = await fetch(`${BASE}/health`).then((r) => r.ok, () => false);
    if (ok) break;
    if (i > 60) throw new Error(`API не ответил на ${BASE}/health`);
    await new Promise((r) => setTimeout(r, 500));
  }
  console.log(`API: ${BASE} (demo, без шифрования). Newman…`);

  try {
    execFileSync(
      'pnpm',
      [
        'dlx', 'newman', 'run', 'api/postman/jasno.postman_collection.json',
        '-e', 'api/postman/local.postman_environment.json',
        '--env-var', `baseUrl=${BASE}`,
        '--env-var', `demoPassword=${demoPassword}`,
        '--env-var', `n8nToken=${n8nToken}`,
        '--working-dir', '.',
        ...process.argv.slice(2),
      ],
      { cwd: ROOT, stdio: 'inherit', shell: process.platform === 'win32' },
    );
    code = 0;
  } catch {
    code = 1;
  }
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
} finally {
  server?.kill();
  await dropSchema().catch((e) => console.error(`Схема ${SCHEMA} не удалена: ${e.message}`));
  rmSync(STORAGE, { recursive: true, force: true });
}
process.exit(code);
