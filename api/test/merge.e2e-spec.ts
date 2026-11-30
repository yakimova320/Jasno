import type { INestApplication } from '@nestjs/common';
import { decryptDeep, envelopeKeyId, isEnvelope, unwrapDocumentKey } from '@jasno/shared';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import request from 'supertest';
import { createApp } from '../src/app.factory.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { CryptoClient } from './crypto-client.js';
import { PERSON } from './person.js';
import { createTestDatabase } from './test-db.js';

/*
 * KORR 30.11 (#182): «Добавить к существующему делу» — POST /cases/:id/merge { targetCaseId }.
 * Всё из дела своего письма переезжает в выбранное незавершённое дело одной транзакцией,
 * исходное дело удаляется. Поля своего письма не смешиваются с фактами писем ведомства.
 */
const fixture = (name: string) =>
  readFileSync(resolve(import.meta.dirname, '..', '..', 'fixtures', 'letters', name));
const IBAN = 'DE89 3704 0044 0532 0130 00';
const recipient = { name: 'Jobcenter Berlin Mitte', address: 'Postfach 1234\n10115 Berlin' };
const konto = { templateId: 'NEUES_KONTO', recipient, fields: { reference: '123A456789', iban: 'de89370400440532013000' } };
const sachstand = {
  templateId: 'SACHSTANDSANFRAGE',
  recipient,
  fields: { subject: 'Antrag auf Wohngeld', submitted: '2026-10-01' },
};

describe('Своё письмо в существующее дело (e2e, KORR 30.11)', () => {
  let app: INestApplication;
  let db: PrismaService;
  let cleanup: () => Promise<void>;
  let storageDir: string;
  const http = () => request(app.getHttpServer());
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

  async function register(email: string) {
    const res = await http()
      .post('/auth/register')
      .send({ email, password: 'mein-langes-Passwort', consent: true, aiConsent: true, ...PERSON })
      .expect(201);
    return res.body.sessionToken as string;
  }

  /** Письмо ведомства с подтверждёнными фактами в новом деле (без шифрования). */
  async function incomingCase(token: string, name = '01_jobcenter_request.pdf') {
    const up = await http().post('/letters').set(auth(token)).attach('files', fixture(name), name).expect(201);
    await http()
      .post(`/letters/${up.body.letter.id}/claims/confirm`)
      .set(auth(token))
      .send({ confirm: up.body.claims.map((c: { id: string }) => c.id), reject: [] })
      .expect(200);
    const res = await http()
      .post(`/letters/${up.body.letter.id}/assign`)
      .set(auth(token))
      .send({ newCase: {} })
      .expect(200);
    return { caseId: res.body.caseId as string, letterId: up.body.letter.id as string };
  }

  async function ownCase(token: string, body: object = konto) {
    const res = await http().post('/outgoing').set(auth(token)).send(body).expect(201);
    return { caseId: res.body.caseId as string, draftId: res.body.draft.id as string };
  }

  const merge = (token: string, from: string, to: string) =>
    http().post(`/cases/${from}/merge`).set(auth(token)).send({ targetCaseId: to });

  beforeAll(async () => {
    const test = createTestDatabase();
    cleanup = test.cleanup;
    storageDir = mkdtempSync(join(tmpdir(), 'jasno-merge-'));
    app = await createApp({
      env: { LLM_MODE: 'demo', NODE_ENV: 'test', DATABASE_URL: test.url, STORAGE_DIR: storageDir },
      logger: false,
    });
    await app.init();
    db = app.get(PrismaService);
  }, 60000);

  afterAll(async () => {
    await app.close();
    await cleanup();
    rmSync(storageDir, { recursive: true, force: true });
  });

  it('своё письмо переезжает в дело с письмом ведомства: исходное удалено, название цели прежнее, запись в истории', async () => {
    const token = await register('merge-basic@example.org');
    const target = await incomingCase(token);
    const own = await ownCase(token);
    const before = (await http().get(`/cases/${target.caseId}`).set(auth(token)).expect(200)).body;
    const ownClaims = await db.claim.findMany({ where: { caseId: own.caseId }, select: { id: true } });

    const res = await merge(token, own.caseId, target.caseId).expect(200);
    expect(res.body).toEqual({ caseId: target.caseId });

    await http().get(`/cases/${own.caseId}`).set(auth(token)).expect(404);
    const after = (await http().get(`/cases/${target.caseId}`).set(auth(token)).expect(200)).body;
    expect([after.title, after.authority, after.caseNumber, after.origin]).toEqual([
      before.title,
      before.authority,
      before.caseNumber,
      'INCOMING',
    ]);
    expect(after.letters.map((l: { id: string }) => l.id)).toEqual([target.letterId]);
    expect(after.ownLetters).toEqual([expect.objectContaining({ draftId: own.draftId, templateId: 'NEUES_KONTO' })]);
    expect(after.drafts.map((d: { id: string }) => d.id)).toContain(own.draftId);
    expect(after.timeline[0]).toMatchObject({ type: 'REVISION', title: 'Своё письмо перенесено из другого дела' });
    // события своего письма тоже здесь
    expect(after.timeline.some((e: { draftId?: string }) => e.draftId === own.draftId)).toBe(true);
    expect(await db.claim.count({ where: { id: { in: ownClaims.map((c) => c.id) }, caseId: target.caseId } })).toBe(
      ownClaims.length,
    );

    // письмо открывается в целевом деле и собирается заново по своему черновику
    const draft = (await http().get(`/drafts/${own.draftId}`).set(auth(token)).expect(200)).body;
    expect(draft.caseId).toBe(target.caseId);
    expect(draft.germanText).toContain(IBAN);
    const rebuilt = (
      await http()
        .post(`/cases/${target.caseId}/draft`)
        .set(auth(token))
        .send({ kind: 'TEMPLATE', draftId: own.draftId })
        .expect(201)
    ).body;
    expect(rebuilt.outgoingTemplateId).toBe('NEUES_KONTO');
    expect(rebuilt.germanText).toContain(IBAN);

    // ответ на письмо ведомства: только факты этого письма, без полей своего письма
    const reply = (
      await http()
        .post(`/cases/${target.caseId}/draft`)
        .set(auth(token))
        .send({ kind: 'CLARIFICATION', letterId: target.letterId, questionId: 'WHICH_DOCUMENTS' })
        .expect(201)
    ).body;
    expect(reply.germanText).not.toContain(IBAN);
    expect(reply.claimIds.some((id: string) => ownClaims.some((c) => c.id === id))).toBe(false);
  });

  it('два своих письма в одном деле: у каждого своя ссылка, «Собрать заново» и правка по своим полям', async () => {
    const token = await register('merge-two@example.org');
    const target = await incomingCase(token);
    const a = await ownCase(token, konto);
    const b = await ownCase(token, sachstand);
    await merge(token, a.caseId, target.caseId).expect(200);
    await merge(token, b.caseId, target.caseId).expect(200);

    const detail = (await http().get(`/cases/${target.caseId}`).set(auth(token)).expect(200)).body;
    expect(detail.ownLetters.map((o: { templateId: string }) => o.templateId).sort()).toEqual([
      'NEUES_KONTO',
      'SACHSTANDSANFRAGE',
    ]);
    for (const [d, tpl] of [
      [a.draftId, 'NEUES_KONTO'],
      [b.draftId, 'SACHSTANDSANFRAGE'],
    ] as const) {
      const rebuilt = (
        await http()
          .post(`/cases/${target.caseId}/draft`)
          .set(auth(token))
          .send({ kind: 'TEMPLATE', draftId: d })
          .expect(201)
      ).body;
      expect(rebuilt.outgoingTemplateId).toBe(tpl);
    }
    // после пересборки в списке по-прежнему два своих письма (последний черновик каждого)
    const again = (await http().get(`/cases/${target.caseId}`).set(auth(token)).expect(200)).body;
    expect(again.ownLetters).toHaveLength(2);

    // правка письма «Sachstand»: IBAN из другого своего письма — не источник этого письма
    const sach = (await http().get(`/drafts/${again.ownLetters.find((o: { templateId: string }) => o.templateId === 'SACHSTANDSANFRAGE').draftId}`).set(auth(token)).expect(200)).body;
    const bad = await http()
      .patch(`/drafts/${sach.id}`)
      .set(auth(token))
      .send({ germanText: `${sach.germanText}\nIBAN ${IBAN}`, russianText: sach.russianText })
      .expect(422);
    expect(bad.body.code).toBe('DRAFT_VERIFICATION_FAILED');
  });

  it('из дела с письмами ведомства переезжает всё: письма, сроки, факты; текст записи другой', async () => {
    const token = await register('merge-letters@example.org');
    const target = await incomingCase(token);
    const source = await incomingCase(token, '02_jobcenter_repeat.pdf');
    // своё письмо в деле source: переносим его туда сначала
    const own = await ownCase(token);
    await merge(token, own.caseId, source.caseId).expect(200);
    const deadlines = await db.deadline.count({ where: { caseId: source.caseId } });

    await merge(token, source.caseId, target.caseId).expect(200);
    const after = (await http().get(`/cases/${target.caseId}`).set(auth(token)).expect(200)).body;
    expect(after.letters.map((l: { id: string }) => l.id).sort()).toEqual([target.letterId, source.letterId].sort());
    expect(after.ownLetters).toHaveLength(1);
    expect(after.timeline[0].title).toBe('Своё письмо и письма ведомства перенесены из другого дела');
    expect(await db.deadline.count({ where: { letterId: source.letterId, caseId: target.caseId } })).toBe(deadlines);
    expect(await db.claim.count({ where: { letterId: source.letterId, caseId: { not: target.caseId } } })).toBe(0);
    expect(await db.case.count({ where: { id: source.caseId } })).toBe(0);
  });

  it('чужое дело 404, то же дело 400, завершённое 409, повтор 404 — данные не меняются', async () => {
    const token = await register('merge-errors@example.org');
    const stranger = await register('merge-stranger@example.org');
    const target = await incomingCase(token);
    const own = await ownCase(token);
    const foreign = await ownCase(stranger);
    const count = async () => [await db.case.count(), await db.draft.count(), await db.claim.count()];
    const snapshot = await count();

    await merge(stranger, own.caseId, target.caseId).expect(404);
    await merge(token, own.caseId, foreign.caseId).expect(404);
    await merge(token, foreign.caseId, target.caseId).expect(404);
    await merge(token, own.caseId, own.caseId).expect(400);
    await http().post(`/cases/${own.caseId}/merge`).set(auth(token)).send({}).expect(400);
    await http().patch(`/cases/${target.caseId}`).set(auth(token)).send({ status: 'CLOSED' }).expect(200);
    const closed = await merge(token, own.caseId, target.caseId).expect(409);
    expect(closed.body.code).toBe('CASE_CLOSED');
    expect(await count()).toEqual(snapshot);

    await http().patch(`/cases/${target.caseId}`).set(auth(token)).send({ status: 'OPEN' }).expect(200);
    await merge(token, own.caseId, target.caseId).expect(200);
    await merge(token, own.caseId, target.caseId).expect(404);
    expect((await http().get(`/cases/${target.caseId}`).set(auth(token)).expect(200)).body.ownLetters).toHaveLength(1);
  });

  it('E01: черновики и поля своего письма перешифрованы ключом целевого дела, ключ исходного удалён', async () => {
    const res = await http()
      .post('/auth/register')
      .send({ email: 'merge-crypto@example.org', password: 'mein-langes-Passwort', consent: true, aiConsent: true, ...PERSON })
      .expect(201);
    const token = res.body.sessionToken as string;
    const vault = await http().get('/crypto/vault').set(auth(token)).expect(200);
    const client = new CryptoClient(vault.body.cabinetId as string);
    await client.createVault((body) => http().post('/crypto/vault').set(auth(token)).send(body).expect(201));
    const keys = async () =>
      (await http().get('/crypto/keys').set(auth(token)).expect(200)).body.keys as { keyId: string; wrapped: string }[];

    // письмо ведомства в новом деле
    const up = await client.withNewKey(
      http().post('/letters').set(auth(token)).attach('files', fixture('01_jobcenter_request.pdf'), 'a.pdf'),
    );
    const letter = (await up.req.expect(201)).body.letter;
    const assigned = await client.withNewKey(
      (
        await client.withKeys(
          http().post(`/letters/${letter.id}/assign`).set(auth(token)).send({ newCase: {} }),
          await keys(),
          [up.keyId],
        )
      ).req,
    );
    const targetId = (await assigned.req.expect(200)).body.caseId as string;
    const targetKey = assigned.keyId;

    // своё письмо: новое дело со своим ключом
    const out = await client.withNewKey(http().post('/outgoing').set(auth(token)).send(konto));
    const created = (await out.req.expect(201)).body;
    const sourceId = created.caseId as string;
    const sourceKey = out.keyId;
    const draftId = created.draft.id as string;

    // без ключей: 428 сразу с обоими
    const missing = await merge(token, sourceId, targetId).expect(428);
    expect(missing.body.code).toBe('KEYS_REQUIRED');
    expect([...missing.body.details.keyIds].sort()).toEqual([sourceKey, targetKey].sort());
    const only = await (
      await client.withKeys(http().post(`/cases/${sourceId}/merge`).set(auth(token)).send({ targetCaseId: targetId }), await keys(), [sourceKey])
    ).req.expect(428);
    expect(only.body.details.keyIds).toEqual([targetKey]);
    expect(await db.case.count({ where: { id: sourceId } })).toBe(1);

    await (
      await client.withKeys(
        http().post(`/cases/${sourceId}/merge`).set(auth(token)).send({ targetCaseId: targetId }),
        await keys(),
        [sourceKey, targetKey],
      )
    ).req.expect(200);

    // в базе только шифротекст ключом целевого дела; ключ исходного удалён
    const row = await db.draft.findUniqueOrThrow({ where: { id: draftId } });
    expect(row.caseId).toBe(targetId);
    for (const v of [row.germanText, row.russianText]) {
      expect(isEnvelope(v)).toBe(true);
      expect(envelopeKeyId(v)).toBe(targetKey);
    }
    expect(envelopeKeyId((row.claimSnapshot as { claims: string }).claims)).toBe(targetKey);
    expect(envelopeKeyId((row.verification as { checks: string }).checks)).toBe(targetKey);
    const ownClaims = await db.claim.findMany({ where: { caseId: targetId, letterId: null } });
    expect(ownClaims.length).toBeGreaterThan(0);
    for (const c of ownClaims) expect(envelopeKeyId(c.text)).toBe(targetKey);
    expect(JSON.stringify(await db.draft.findMany({ where: { caseId: targetId } }))).not.toContain('0532');
    expect(JSON.stringify(ownClaims)).not.toContain('0532');
    expect(await db.documentKey.count({ where: { id: sourceKey } })).toBe(0);
    expect(await db.documentKey.count({ where: { id: targetKey } })).toBe(1);

    // браузер открывает перенесённое письмо ключом целевого дела
    const got = await (
      await client.withKeys(http().get(`/drafts/${draftId}`).set(auth(token)), await keys(), [targetKey])
    ).req.expect(200);
    const raw = new Map<string, Uint8Array>();
    for (const k of await keys()) raw.set(k.keyId, await unwrapDocumentKey(client.master, k.wrapped, client.cabinetId, k.keyId));
    const opened = await decryptDeep(got.body, client.cabinetId, (id) => raw.get(id) ?? null);
    expect(opened.germanText).toContain(IBAN);
    // «Собрать заново» в целевом деле: нужен только ключ целевого дела
    await (
      await client.withKeys(
        http().post(`/cases/${targetId}/draft`).set(auth(token)).send({ kind: 'TEMPLATE', draftId }),
        await keys(),
        [targetKey],
      )
    ).req.expect(201);
  });
});
