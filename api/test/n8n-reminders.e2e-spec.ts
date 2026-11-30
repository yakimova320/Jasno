import type { INestApplication } from '@nestjs/common';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import request from 'supertest';
import { createApp } from '../src/app.factory.js';
import { DeadlineReminders } from '../src/calendar/deadline-reminders.js';
import {
  LEASE_MS,
  MAX_ATTEMPTS,
  N8nReminders,
  RETRY_DELAY_MS,
} from '../src/calendar/n8n-reminders.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { PERSON } from './person.js';
import { createTestDatabase } from './test-db.js';

/*
 * L02 (#78): напоминания через n8n. Настоящий API, модель demo, n8n заменён запросами supertest.
 * Срок письма 01 — 30.11.2026; «сейчас» — 27.11.2026, 10:00 по Берлину (за 3 дня).
 */

const TOKEN = 'n8n-test-token-0123456789-abcdefghijklmnop';
const MORNING = new Date('2026-11-27T09:00:00.000Z');
const at = (ms: number) => new Date(MORNING.getTime() + ms);
const MIN = 60 * 1000;

const fixture = (name: string) =>
  readFileSync(
    resolve(import.meta.dirname, '..', '..', 'fixtures', 'letters', name),
  );

type Item = {
  attemptId: string;
  deadlineId: string;
  to: string;
  subject: string;
  text: string;
  date: string;
};

describe('Напоминания через n8n (e2e, L02)', () => {
  let app: INestApplication;
  let db: PrismaService;
  let n8n: N8nReminders;
  let cleanup: () => Promise<void>;
  let storageDir: string;
  let seq = 0;
  const http = () => request(app.getHttpServer());
  const service = { Authorization: `Bearer ${TOKEN}` };
  const user = (t: string) => ({ Authorization: `Bearer ${t}` });

  /** Новый кабинет с письмом 01 в деле, все факты подтверждены. */
  async function person() {
    const email = `n8n-${++seq}@example.org`;
    const reg = await http()
      .post('/auth/register')
      .send({
        email,
        password: 'mein-langes-Passwort',
        consent: true,
        aiConsent: true,
        ...PERSON,
      })
      .expect(201);
    const token = reg.body.sessionToken as string;
    const up = await http()
      .post('/letters')
      .set(user(token))
      .attach('files', fixture('01_jobcenter_request.pdf'), 'a.pdf')
      .expect(201);
    await http()
      .post(`/letters/${up.body.letter.id}/claims/confirm`)
      .set(user(token))
      .send({ confirm: (up.body.claims as { id: string }[]).map((c) => c.id) })
      .expect(200);
    const assigned = await http()
      .post(`/letters/${up.body.letter.id}/assign`)
      .set(user(token))
      .send({ newCase: {} })
      .expect(200);
    const letter = await http()
      .get(`/letters/${up.body.letter.id}`)
      .set(user(token))
      .expect(200);
    return {
      email,
      token,
      letterId: up.body.letter.id as string,
      caseId: assigned.body.caseId as string,
      deadlineId: (letter.body.deadlines as { id: string }[])[0].id,
    };
  }

  async function claim(): Promise<Item[]> {
    const res = await http()
      .post('/internal/reminders/claim')
      .set(service)
      .send({})
      .expect(200);
    return res.body.items as Item[];
  }
  const mine = (items: Item[], deadlineId: string) =>
    items.filter((i) => i.deadlineId === deadlineId);
  const check = (id: string) =>
    http()
      .post(`/internal/reminders/attempts/${id}/check`)
      .set(service)
      .send({});
  const result = (id: string, outcome: 'SENT' | 'FAILED', error?: string) =>
    http()
      .post(`/internal/reminders/attempts/${id}/result`)
      .set(service)
      .send(error ? { outcome, error } : { outcome });
  const reminderOf = async (p: { token: string; caseId: string }) =>
    (
      (await http().get(`/cases/${p.caseId}`).set(user(p.token)).expect(200))
        .body.deadlines as {
        reminder: string | null;
      }[]
    )[0].reminder;

  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-20T10:00:00.000Z'));
    const test = createTestDatabase();
    cleanup = test.cleanup;
    storageDir = mkdtempSync(join(tmpdir(), 'jasno-n8n-'));
    app = await createApp({
      env: {
        LLM_MODE: 'demo',
        NODE_ENV: 'test',
        DATABASE_URL: test.url,
        STORAGE_DIR: storageDir,
        APP_PUBLIC_URL: 'http://jasno.test',
        REMINDERS_ENABLED: 'true',
        REMINDER_DELIVERY: 'n8n',
        N8N_REMINDER_TOKEN: TOKEN,
      },
      logger: false,
    });
    await app.init();
    db = app.get(PrismaService);
    n8n = app.get(N8nReminders);
  }, 60000);

  afterAll(async () => {
    await app.close();
    await cleanup();
    rmSync(storageDir, { recursive: true, force: true });
    vi.useRealTimers();
  });

  beforeEach(() => {
    n8n.now = () => MORNING;
  });

  it('доступ: только служебный токен, сессия пользователя не подходит', async () => {
    const p = await person();
    await http().post('/internal/reminders/claim').send({}).expect(401);
    await http()
      .post('/internal/reminders/claim')
      .set(user(p.token))
      .send({})
      .expect(401);
    await http()
      .post('/internal/reminders/claim')
      .set({ Authorization: `Bearer ${TOKEN}x` })
      .send({})
      .expect(401);
    await http()
      .post('/internal/reminders/claim')
      .set(service)
      .send({ limit: 0 })
      .expect(400);
    await http()
      .post('/internal/reminders/claim')
      .set(service)
      .send({ x: 1 })
      .expect(400);
  });

  it('при n8n сервер сам не отправляет', async () => {
    const reminders = app.get(DeadlineReminders);
    reminders.now = () => MORNING;
    expect(await reminders.runDue({ ignoreHours: true })).toEqual({
      sent: 0,
      failed: 0,
    });
  });

  it('правила K12: ночью и раньше чем за 3 дня — нет; текст на языке кабинета без лишнего', async () => {
    const p = await person();
    n8n.now = () => new Date('2026-11-26T09:00:00.000Z'); // за 4 дня
    expect(mine(await claim(), p.deadlineId)).toHaveLength(0);
    n8n.now = () => new Date('2026-11-27T02:00:00.000Z'); // 03:00 по Берлину
    expect(await claim()).toHaveLength(0);
    n8n.now = () => MORNING;
    const [item] = mine(await claim(), p.deadlineId);
    expect(item).toMatchObject({ to: p.email, date: '2026-11-30' });
    expect(item.subject).toBe('Ja!sno: срок через 3 дня (30.11.2026)');
    expect(item.text).toContain(`http://jasno.test/app/cases/${p.caseId}`);
    expect(Object.keys(item).sort()).toEqual(
      [
        'attemptId',
        'date',
        'deadlineId',
        'leaseUntil',
        'subject',
        'text',
        'to',
      ].sort(),
    );
    // уборка: этот срок дальше не мешает другим проверкам
    await result(item.attemptId, 'SENT').expect(200);
  });

  it('два одновременных claim не получают одну попытку', async () => {
    const p = await person();
    const [a, b] = await Promise.all([claim(), claim()]);
    expect(mine([...a, ...b], p.deadlineId)).toHaveLength(1);
    const [item] = mine([...a, ...b], p.deadlineId);
    expect(mine(await claim(), p.deadlineId)).toHaveLength(0);
    await result(item.attemptId, 'SENT').expect(200);
  });

  it('SENT: повтор безопасен, другой ответ — 409, повторной отправки нет', async () => {
    const p = await person();
    const [item] = mine(await claim(), p.deadlineId);
    expect((await check(item.attemptId).expect(200)).body).toEqual({
      send: true,
      reason: 'OK',
    });
    expect((await result(item.attemptId, 'SENT').expect(200)).body).toEqual({
      status: 'SENT',
      repeated: false,
    });
    expect((await result(item.attemptId, 'SENT').expect(200)).body).toEqual({
      status: 'SENT',
      repeated: true,
    });
    expect((await result(item.attemptId, 'FAILED').expect(409)).body.code).toBe(
      'STALE_ATTEMPT',
    );
    expect((await check(item.attemptId).expect(200)).body.send).toBe(false);
    expect(await reminderOf(p)).toBe('SENT');
    n8n.now = () => at(2 * RETRY_DELAY_MS);
    expect(mine(await claim(), p.deadlineId)).toHaveLength(0);
    await http()
      .post('/internal/reminders/attempts/nope/result')
      .set(service)
      .send({ outcome: 'SENT' })
      .expect(404);
  });

  it('истёкшая резервация: пауза, новая попытка с новым id, ответ старой её не меняет', async () => {
    const p = await person();
    const [first] = mine(await claim(), p.deadlineId);
    // резервация истекла, пауза ещё идёт
    n8n.now = () => at(LEASE_MS + MIN);
    expect(mine(await claim(), p.deadlineId)).toHaveLength(0);
    expect((await check(first.attemptId).expect(200)).body).toEqual({
      send: false,
      reason: 'NOT_ISSUED',
    });
    n8n.now = () => at(LEASE_MS + RETRY_DELAY_MS + MIN);
    const [second] = mine(await claim(), p.deadlineId);
    expect(second.attemptId).not.toBe(first.attemptId);
    // запоздавший ответ первой попытки
    expect(
      (await result(first.attemptId, 'SENT').expect(409)).body.details,
    ).toEqual({ status: 'EXPIRED' });
    const rows = await db.reminderAttempt.findMany({
      where: { deadlineId: p.deadlineId },
      orderBy: { issuedAt: 'asc' },
    });
    expect(rows.map((r) => [r.status, r.lateOutcome])).toEqual([
      ['EXPIRED', 'SENT'],
      ['ISSUED', null],
    ]);
    expect(
      (await db.deadline.findUniqueOrThrow({ where: { id: p.deadlineId } }))
        .reminderSentAt,
    ).toBeNull();
    await result(second.attemptId, 'SENT').expect(200);
  });

  it('три попытки без подтверждения — «Отправка не подтверждена», больше попыток нет', async () => {
    const p = await person();
    let t = 0;
    const [a1] = mine(await claim(), p.deadlineId);
    await result(a1.attemptId, 'FAILED', 'ECONNECTION').expect(200);
    t += RETRY_DELAY_MS + MIN;
    n8n.now = () => at(t);
    const [a2] = mine(await claim(), p.deadlineId);
    await result(
      a2.attemptId,
      'FAILED',
      'Mailbox <x@y.z> rejected: 550',
    ).expect(200);
    t += RETRY_DELAY_MS + MIN;
    n8n.now = () => at(t);
    const [a3] = mine(await claim(), p.deadlineId);
    expect(a3).toBeDefined();
    // третья пропала (n8n не ответил) — тоже попытка
    t += LEASE_MS + RETRY_DELAY_MS + MIN;
    n8n.now = () => at(t);
    expect(mine(await claim(), p.deadlineId)).toHaveLength(0);
    const rows = await db.reminderAttempt.findMany({
      where: { deadlineId: p.deadlineId },
      orderBy: { issuedAt: 'asc' },
    });
    expect(rows).toHaveLength(MAX_ATTEMPTS);
    expect(rows.map((r) => [r.status, r.error])).toEqual([
      ['FAILED', 'ECONNECTION'],
      ['FAILED', 'ERROR'], // текст с адресом не сохраняется
      ['EXPIRED', null],
    ]);
    expect(await reminderOf(p)).toBe('UNCONFIRMED');
    t += 2 * RETRY_DELAY_MS;
    n8n.now = () => at(t);
    expect(mine(await claim(), p.deadlineId)).toHaveLength(0);
  });

  it('отмена: срок выполнен — выданная попытка аннулирована, check: не отправлять', async () => {
    const p = await person();
    const [item] = mine(await claim(), p.deadlineId);
    await http()
      .patch(`/deadlines/${p.deadlineId}`)
      .set(user(p.token))
      .send({ done: true })
      .expect(200);
    expect((await check(item.attemptId).expect(200)).body).toEqual({
      send: false,
      reason: 'NOT_ISSUED',
    });
    expect(
      (
        await db.reminderAttempt.findUniqueOrThrow({
          where: { id: item.attemptId },
        })
      ).status,
    ).toBe('CANCELLED');
    // письмо всё же ушло до отмены: отмечаем, повторной отправки не будет
    await result(item.attemptId, 'SENT').expect(409);
    expect(
      (await db.deadline.findUniqueOrThrow({ where: { id: p.deadlineId } }))
        .reminderSentAt,
    ).not.toBeNull();
  });

  it('отмена: выбран Google Календарь или «не напоминать»; снова письмо — новая попытка', async () => {
    const p = await person();
    const channel = (reminderChannel: string) =>
      http()
        .patch('/cabinet/calendar')
        .set(user(p.token))
        .send({ reminderChannel })
        .expect(200);
    const [item] = mine(await claim(), p.deadlineId);
    await channel('GOOGLE');
    expect((await check(item.attemptId).expect(200)).body.send).toBe(false);
    expect(mine(await claim(), p.deadlineId)).toHaveLength(0);
    await channel('NONE');
    expect(mine(await claim(), p.deadlineId)).toHaveLength(0);
    await channel('EMAIL');
    const [again] = mine(await claim(), p.deadlineId);
    expect(again.attemptId).not.toBe(item.attemptId);
    await result(again.attemptId, 'SENT').expect(200);
  });

  it('check перед отправкой: дело закрыто напрямую в базе — попытка отменяется', async () => {
    const p = await person();
    const [item] = mine(await claim(), p.deadlineId);
    await db.case.update({
      where: { id: p.caseId },
      data: { status: 'CLOSED' },
    });
    expect((await check(item.attemptId).expect(200)).body).toEqual({
      send: false,
      reason: 'NOT_DUE',
    });
    expect(
      (
        await db.reminderAttempt.findUniqueOrThrow({
          where: { id: item.attemptId },
        })
      ).status,
    ).toBe('CANCELLED');
  });

  it('удаление аккаунта: попытка аннулирована, строки попыток удалены вместе с кабинетом', async () => {
    const p = await person();
    const [item] = mine(await claim(), p.deadlineId);
    await http()
      .delete('/cabinet')
      .set(user(p.token))
      .send({ password: 'mein-langes-Passwort' })
      .expect((r) => expect([202, 204]).toContain(r.status));
    expect((await check(item.attemptId).expect(200)).body.send).toBe(false);
    expect(
      await db.reminderAttempt.count({ where: { deadlineId: p.deadlineId } }),
    ).toBe(0);
    expect(mine(await claim(), p.deadlineId)).toHaveLength(0);
    await result(item.attemptId, 'SENT').expect(404);
  });
});

describe('Напоминания: режим internal (e2e, L02)', () => {
  it('внутренние маршруты n8n — 404 даже с токеном', async () => {
    const test = createTestDatabase();
    const dir = mkdtempSync(join(tmpdir(), 'jasno-n8n-int-'));
    const app = await createApp({
      env: {
        LLM_MODE: 'demo',
        NODE_ENV: 'test',
        DATABASE_URL: test.url,
        STORAGE_DIR: dir,
        REMINDERS_ENABLED: 'false',
        N8N_REMINDER_TOKEN: TOKEN,
      },
      logger: false,
    });
    await app.init();
    try {
      await request(app.getHttpServer())
        .post('/internal/reminders/claim')
        .set({ Authorization: `Bearer ${TOKEN}` })
        .send({})
        .expect(404);
    } finally {
      await app.close();
      await test.cleanup();
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60000);
});
