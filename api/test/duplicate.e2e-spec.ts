import type { INestApplication } from '@nestjs/common';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import request from 'supertest';
import { createApp } from '../src/app.factory.js';
import { PERSON } from './person.js';
import { createTestDatabase } from './test-db.js';

/*
 * Хакатон 04.12.2026: «Такое письмо уже в деле». POST /letters/:id/check и POST /letters/:id/assign.
 * demo-режим, без настоящей модели. Письма 01, 02 и 13 из fixtures/letters.
 */
const pdf = (name: string) => readFileSync(resolve(import.meta.dirname, '..', '..', 'fixtures', 'letters', name));

describe('Дубликаты в деле (e2e)', () => {
  let app: INestApplication;
  let cleanup: () => Promise<void>;
  let token: string;
  const http = () => request(app.getHttpServer());
  const auth = () => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    const test = createTestDatabase();
    cleanup = test.cleanup;
    app = await createApp({
      env: {
        LLM_MODE: 'demo',
        NODE_ENV: 'test',
        DATABASE_URL: test.url,
        STORAGE_DIR: mkdtempSync(join(tmpdir(), 'jasno-dup-')),
      },
      logger: false,
    });
    await app.init();
    const res = await http()
      .post('/auth/register')
      .send({ email: 'dup@example.org', password: 'mein-langes-Passwort', consent: true, aiConsent: true, ...PERSON })
      .expect(201);
    token = res.body.sessionToken;
  }, 60000);

  afterAll(async () => {
    await app.close();
    await cleanup();
  });

  async function letter(name: string): Promise<string> {
    const up = await http().post('/letters').set(auth()).attach('files', pdf(name), name).expect(201);
    const ids = (up.body.claims as { id: string }[]).map((c) => c.id);
    await http().post(`/letters/${up.body.letter.id}/claims/confirm`).set(auth()).send({ confirm: ids }).expect(200);
    return up.body.letter.id as string;
  }

  let caseId: string;
  let first: string;

  it('первое письмо: новое дело, проверять нечего', async () => {
    first = await letter('01_jobcenter_request.pdf');
    const res = await http().post(`/letters/${first}/assign`).set(auth()).send({ newCase: {} }).expect(200);
    caseId = res.body.caseId;
    expect(res.body.check).toBeUndefined();
  });

  it('check: тот же файл — DUPLICATE по хэшу, ничего не сохраняется', async () => {
    const second = await letter('01_jobcenter_request.pdf');
    const res = await http().post(`/letters/${second}/check`).set(auth()).send({ caseId }).expect(200);
    expect(res.body.check).toMatchObject({ decision: 'DUPLICATE', by: 'HASH', duplicateOfLetterId: first });
    expect(res.body.check.quote).toBeTruthy();
    const detail = await http().get(`/cases/${caseId}`).set(auth()).expect(200);
    expect(detail.body.letters).toHaveLength(1);
  });

  it('assign без force: 409 DUPLICATE_LETTER, письмо остаётся во входящих', async () => {
    const second = await letter('01_jobcenter_request.pdf');
    const res = await http().post(`/letters/${second}/assign`).set(auth()).send({ caseId }).expect(409);
    expect(res.body.code).toBe('DUPLICATE_LETTER');
    expect(res.body.details).toMatchObject({ duplicateLetterId: first, by: 'HASH' });
    const detail = await http().get(`/cases/${caseId}`).set(auth()).expect(200);
    expect(detail.body.letters).toHaveLength(1);

    // «Всё равно добавить»
    await http().post(`/letters/${second}/assign`).set(auth()).send({ caseId, force: true }).expect(200);
    const after = await http().get(`/cases/${caseId}`).set(auth()).expect(200);
    expect(after.body.letters).toHaveLength(2);
  });

  it('письмо 02 (новый срок) добавляется без предупреждения как продолжение', async () => {
    const next = await letter('02_jobcenter_repeat.pdf');
    const chk = await http().post(`/letters/${next}/check`).set(auth()).send({ caseId }).expect(200);
    expect(chk.body.check).toMatchObject({ decision: 'CONTINUATION', by: 'MODEL' });
    const res = await http().post(`/letters/${next}/assign`).set(auth()).send({ caseId }).expect(200);
    expect(res.body.check.decision).toBe('CONTINUATION');
  });

  it('письмо 13 с другим номером: NEW_CASE без модели', async () => {
    const other = await letter('13_other_case.pdf');
    const res = await http().post(`/letters/${other}/check`).set(auth()).send({ caseId }).expect(200);
    expect(res.body.check).toMatchObject({ decision: 'NEW_CASE', by: 'CASE_NUMBER' });
  });

  it('чужое или несуществующее дело и письмо: 404', async () => {
    const other = await letter('13_other_case.pdf');
    await http().post(`/letters/${other}/check`).set(auth()).send({ caseId: 'nope' }).expect(404);
    await http().post('/letters/nope/check').set(auth()).send({ caseId }).expect(404);
  });
});
