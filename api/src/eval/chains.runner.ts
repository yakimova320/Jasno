import { readFileSync, readdirSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { createApp } from '../app.factory.js';
import { LLM_ADAPTER, type LlmAdapter } from '../llm/llm.types.js';
import { LlmService } from '../llm/llm.service.js';
import { createSandbox } from './eval-sandbox.js';

/*
 * Хакатон 04.12.2026: цепочки из двух писем («Prove your agent works»). Рядом с eval по одному письму,
 * его метрики и порог не трогаем. Каждая цепочка идёт по настоящему пути API (HTTP, своя схема PostgreSQL):
 * загрузка → подтверждение фактов → дело → второе письмо → решение → состояние дела.
 *
 * Решение по второму письму:
 *  1) POST /letters/:id/check {caseId} → check.decision (после исправления);
 *  2) эндпойнта нет (код «до» исправления): решение, которое видит человек сегодня —
 *     подсказка дела по номеру (suggestions) есть: CONTINUATION, нет: NEW_CASE. Дубликатов старый код не знает.
 * Что делаем дальше, повторяет выбор по умолчанию в интерфейсе:
 *  DUPLICATE → «Не добавлять» (письмо остаётся во входящих); CONTINUATION → в дело; NEW_CASE → новое дело.
 */

export type Decision = 'DUPLICATE' | 'CONTINUATION' | 'NEW_CASE';

export interface ChainFixture {
  id: string;
  title: string;
  letters: { id: string; edit?: 'reflow' }[];
  expectedDecision: Decision;
  expectedCaseState: { cases: number; letters: number; activeDeadlines: string[] };
}

export interface ChainState {
  cases: number;
  /** писем в первом деле */
  letters: number;
  /** по каждому виду срока действует самый поздний подтверждённый и не выполненный; список дат */
  activeDeadlines: string[];
}

export interface ChainRun {
  id: string;
  title: string;
  expectedDecision: Decision;
  decision: Decision | 'ERROR';
  /** кто решил: HASH, MODEL, CASE_NUMBER или LEGACY (код до исправления) */
  by: string;
  quote: string | null;
  reason: string | null;
  expectedState: ChainFixture['expectedCaseState'];
  state: ChainState | null;
  decisionOk: boolean;
  stateOk: boolean;
  ok: boolean;
  error?: string;
}

export interface ChainsResult {
  at: string;
  label: string;
  provider: string;
  model: string;
  /** обращения к модели за весь прогон (в demo всегда адаптер demo) */
  modelCalls: number;
  passed: number;
  total: number;
  chains: ChainRun[];
}

/** Другие переносы строк и пробелы: имитация другого скана одного и того же письма. */
export function reflow(text: string): string {
  return text
    .split('\n')
    .map((l) => (l.trim() ? `  ${l.trim().replace(/ /g, '  ')}` : '\n'))
    .join('\n');
}

async function textPdf(text: string): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([595, 842]);
  let y = 800;
  for (const line of text.split('\n')) {
    if (line.trim()) page.drawText(line.replace(/[^\x20-\xFF]/g, '?'), { x: 40, y, size: 10, font });
    y -= 14;
  }
  return Buffer.from(await doc.save());
}

export function activeDeadlineDates(
  deadlines: { kind: string; date: string; active: boolean; done: boolean }[],
): string[] {
  const latest = new Map<string, string>();
  for (const d of deadlines) {
    if (!d.active || d.done) continue;
    const cur = latest.get(d.kind);
    if (!cur || d.date > cur) latest.set(d.kind, d.date);
  }
  return [...latest.values()].sort();
}

export function loadChains(dir: string): ChainFixture[] {
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => JSON.parse(readFileSync(resolve(dir, f), 'utf8')) as ChainFixture);
}

type Res = { status: number; body: Record<string, unknown> | null };

export async function runChains(options: {
  baseDatabaseUrl: string;
  chainsDir: string;
  lettersDir: string;
  label: string;
  /** настоящая модель (кейсы 3–5), иначе demo */
  real?: boolean;
  only?: string[];
  env?: NodeJS.ProcessEnv;
  log?: (line: string) => void;
}): Promise<ChainsResult> {
  const log = options.log ?? (() => undefined);
  const sandbox = await createSandbox(options.baseDatabaseUrl);
  let app: Awaited<ReturnType<typeof createApp>> | null = null;
  try {
    app = await createApp({
      env: {
        ...options.env,
        ...(options.real ? {} : { LLM_MODE: 'demo' }),
        DATABASE_URL: sandbox.databaseUrl,
        STORAGE_DIR: sandbox.storageDir,
        STORAGE_MODE: 'local',
        RATE_LIMIT_IP: 'false',
        LLM_DAILY_OPS_PER_CABINET: '0',
        MAIL_MODE: 'file',
        ENCRYPTION_REQUIRED: 'false', // синтетические письма, песочница: без ключа архива браузера
      },
      logger: false,
    });
    await app.init();
    const adapter = app.get<LlmAdapter>(LLM_ADAPTER);
    const complete = adapter.complete.bind(adapter);
    let modelCalls = 0;
    adapter.complete = async (req) => {
      modelCalls++;
      return complete(req);
    };
    await app.listen(0, '127.0.0.1');
    const api = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;
    const mode = app.get(LlmService).mode;

    let n = 0;
    const register = async () => {
      const res = await fetch(`${api}/auth/register`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          email: `chain-${++n}-${Date.now()}@example.org`,
          password: 'chain-Passwort-123',
          consent: true,
          aiConsent: true,
          firstName: 'Anna',
          lastName: 'Muster',
          address: 'Musterstr. 1, 10115 Berlin',
        }),
      });
      return ((await res.json()) as { sessionToken: string }).sessionToken;
    };
    const call = async (token: string, method: string, path: string, body?: unknown): Promise<Res> => {
      const res = await fetch(`${api}${path}`, {
        method,
        headers: { authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
      return { status: res.status, body: (await res.json().catch(() => null)) as Res['body'] };
    };
    // reflow: тот же текст, что у предыдущего письма цепочки (как вернул разбор PDF), но с другими
    // переносами строк и пробелами. Так имитируется другой скан того же письма без расхождений в знаках.
    const upload = async (token: string, spec: { id: string; edit?: 'reflow' }, sameText?: string): Promise<Res> => {
      const fx = JSON.parse(readFileSync(resolve(options.lettersDir, `${spec.id}.json`), 'utf8')) as { file: string; text: string };
      const data = spec.edit === 'reflow' ? await textPdf(reflow(sameText ?? fx.text)) : readFileSync(resolve(options.lettersDir, fx.file));
      const form = new FormData();
      form.append('files', new Blob([new Uint8Array(data)], { type: 'application/pdf' }), `${spec.id}${spec.edit ? `.${spec.edit}` : ''}.pdf`);
      const res = await fetch(`${api}/letters`, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: form });
      return { status: res.status, body: (await res.json().catch(() => null)) as Res['body'] };
    };
    const uploadConfirmed = async (token: string, spec: { id: string; edit?: 'reflow' }, sameText?: string) => {
      const up = await upload(token, spec, sameText);
      if (up.status !== 201) throw new Error(`загрузка ${spec.id}: ${up.status} ${String(up.body?.code ?? '')}`);
      const letter = up.body?.letter as { id: string; text: string };
      const ids = ((up.body?.claims as { id: string }[] | undefined) ?? []).map((c) => c.id);
      if (ids.length) await call(token, 'POST', `/letters/${letter.id}/claims/confirm`, { confirm: ids });
      return { letterId: letter.id, text: letter.text, suggestions: (up.body?.suggestions ?? []) as { caseId: string }[] };
    };

    const runs: ChainRun[] = [];
    for (const fx of loadChains(options.chainsDir).filter((c) => !options.only || options.only.includes(c.id))) {
      log(`→ ${fx.id}`);
      const base: Omit<ChainRun, 'decision' | 'by' | 'quote' | 'reason' | 'state' | 'decisionOk' | 'stateOk' | 'ok'> = {
        id: fx.id, title: fx.title, expectedDecision: fx.expectedDecision, expectedState: fx.expectedCaseState,
      };
      try {
        const token = await register();
        const first = await uploadConfirmed(token, fx.letters[0]);
        const assigned = await call(token, 'POST', `/letters/${first.letterId}/assign`, { newCase: {} });
        const caseId = String(assigned.body?.caseId);
        const second = await uploadConfirmed(token, fx.letters[1], first.text);

        let decision: Decision;
        let by = 'LEGACY';
        let quote: string | null = null;
        let reason: string | null = null;
        const chk = await call(token, 'POST', `/letters/${second.letterId}/check`, { caseId });
        if (chk.status === 200) {
          const c = chk.body?.check as { decision: Decision; by: string; quote: string | null; reason: string } | null;
          decision = c?.decision ?? 'CONTINUATION';
          by = c?.by ?? 'NONE';
          quote = c?.quote ?? null;
          reason = c?.reason ?? null;
        } else {
          decision = second.suggestions.some((s) => s.caseId === caseId) ? 'CONTINUATION' : 'NEW_CASE';
          reason = 'Проверки дубликатов нет: решение по подсказке дела (совпал номер дела).';
        }

        if (decision === 'CONTINUATION') await call(token, 'POST', `/letters/${second.letterId}/assign`, { caseId });
        if (decision === 'NEW_CASE') await call(token, 'POST', `/letters/${second.letterId}/assign`, { newCase: {} });

        const list = await call(token, 'GET', '/cases');
        const detail = await call(token, 'GET', `/cases/${caseId}`);
        const state: ChainState = {
          cases: Array.isArray(list.body) ? list.body.length : ((list.body?.items as unknown[] | undefined)?.length ?? 0),
          letters: ((detail.body?.letters as unknown[]) ?? []).length,
          activeDeadlines: activeDeadlineDates((detail.body?.deadlines as never[]) ?? []),
        };
        const decisionOk = decision === fx.expectedDecision;
        const stateOk = JSON.stringify(state) === JSON.stringify(fx.expectedCaseState);
        runs.push({ ...base, decision, by, quote, reason, state, decisionOk, stateOk, ok: decisionOk && stateOk });
      } catch (e) {
        runs.push({
          ...base, decision: 'ERROR', by: '-', quote: null, reason: null, state: null,
          decisionOk: false, stateOk: false, ok: false, error: e instanceof Error ? e.message : String(e),
        });
      }
    }
    return {
      at: new Date().toISOString(),
      label: options.label,
      provider: mode.provider,
      model: mode.model,
      modelCalls,
      passed: runs.filter((r) => r.ok).length,
      total: runs.length,
      chains: runs,
    };
  } finally {
    await app?.close().catch(() => undefined);
    await sandbox.cleanup();
  }
}

/** Таблица «кейс / ожидалось / получилось / верно» и итог «N из M». */
export function chainsTable(result: ChainsResult): string {
  const pad = (s: string, w: number) => (s.length >= w ? s : s + ' '.repeat(w - s.length));
  const rows = result.chains.map((r) => [
    r.id,
    r.expectedDecision,
    r.decision + (r.by !== '-' ? ` (${r.by})` : ''),
    r.state ? `${r.state.cases} дел, ${r.state.letters} пис., срок ${r.state.activeDeadlines.join(',') || '-'}` : (r.error ?? '-'),
    r.ok ? 'верно' : 'НЕВЕРНО',
  ]);
  const head = ['кейс', 'ожидалось', 'получилось', 'состояние дела', 'верно'];
  const w = head.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i].length)));
  const line = (r: string[]) => r.map((c, i) => pad(c, w[i])).join(' | ');
  return [line(head), w.map((x) => '-'.repeat(x)).join('-+-'), ...rows.map(line), '', `Итог: ${result.passed} из ${result.total}`].join('\n');
}
