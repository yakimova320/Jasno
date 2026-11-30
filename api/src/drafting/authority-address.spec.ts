import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { authorityAddressLines } from '@jasno/shared';
import { describe, expect, it } from 'vitest';
import type { ConfirmedClaim } from '../claims/claims.service.js';
import { readPdfText } from '../documents/pdf-text.js';
import { buildClaims } from '../letters/claims.builder.js';
import { FIXTURES_DIR } from '../llm/adapters/demo-expected.js';
import { DemoAdapter } from '../llm/adapters/demo.adapter.js';
import { ExtractV2Schema } from '../llm/schemas/extract.schema.js';
import { buildLetterPdf } from './letter-pdf.js';
import { buildClarification } from './templates/clarification.js';
import { buildReply } from './templates/replies.js';
import { verifyDraft } from './verification.js';

/*
 * #179: адрес ведомства в черновике берётся кодом из текста письма (письма 01–30, PDF и фото),
 * адрес отправителя — в две строки. Проверка черновика с этими строками проходит.
 */

interface Fx {
  id: string;
  file: string;
  source: 'TEXT_LAYER' | 'OCR';
  text: string;
}
const FIXTURES = readdirSync(FIXTURES_DIR)
  .filter((f) => f.endsWith('.json') && /^(0\d|[12]\d|30)_/.test(f))
  .sort()
  .map((f) => JSON.parse(readFileSync(resolve(FIXTURES_DIR, f), 'utf8')) as Fx);

const letterTextOf = async (fx: Fx) =>
  fx.source === 'TEXT_LAYER' && fx.file.endsWith('.pdf')
    ? (await readPdfText(readFileSync(resolve(FIXTURES_DIR, fx.file)))).map((p) => p.text).join('\n\n')
    : fx.text;

const extract = async (letterText: string) =>
  ExtractV2Schema.parse(
    JSON.parse(
      (
        await new DemoAdapter().complete({
          promptName: 'extract',
          promptVersion: 5,
          system: '',
          user: '',
          variables: { letterText, lang: 'ru' },
          images: [],
        })
      ).text,
    ),
  );

const profile = { firstName: 'Anna', lastName: 'Muster', address: 'Strnoop 12, 12345 Svazzn' };
const TODAY = '2026-11-17';

describe('#179: адрес ведомства из писем 01–30', () => {
  it('найдены письма 01–30 (PDF и фото)', () => {
    expect(FIXTURES.length).toBeGreaterThanOrEqual(45);
  });

  it.each(FIXTURES.map((f) => [f.id, f] as const))('%s: улица и индекс из шапки, черновик проходит проверку', async (_id, fx) => {
    const text = await letterTextOf(fx);
    const { claims } = buildClaims(await extract(text), [{ n: 1, text }], fx.source === 'OCR');
    const confirmed = claims.map((c, i) => ({ ...c, id: `c${i}`, letterId: 'l1' }) as ConfirmedClaim);
    const authority = confirmed.find((c) => c.kind === 'AUTHORITY');
    if (!authority) return; // письмо без ведомства (например, нечитаемое фото): адреса нет
    const lines = authorityAddressLines(text, authority.value);
    expect(lines).toEqual(['Musterweg 10', '00000 Musterstadt']);

    const built = buildReply({ kind: 'STATUS_REQUEST', claims: confirmed, profile, today: TODAY, authorityAddress: lines });
    expect(built.germanText.split('\n').slice(0, 7)).toEqual([
      'Anna Muster',
      'Strnoop 12',
      '12345 Svazzn',
      '',
      authority.value,
      'Musterweg 10',
      '00000 Musterstadt',
    ]);
    // получатель «An:» и его адрес в черновик не попадают
    expect(built.germanText).not.toContain('Beispielallee');
    const report = verifyDraft({ ...built, confirmed, profile, today: TODAY, extraSources: lines });
    expect(report.passed, JSON.stringify(report.checks.filter((c) => !c.passed))).toBe(true);
    // без строк письма номер дома и индекс ведомства были бы «не из источников»
    expect(verifyDraft({ ...built, confirmed, profile, today: TODAY }).passed).toBe(false);
  });
});

const claim = (id: string, kind: ConfirmedClaim['kind'], value: string): ConfirmedClaim => ({
  id,
  letterId: 'l1',
  kind,
  value,
  quote: value,
});

describe('#179: синтетические шапки', () => {
  const confirmed = [claim('a', 'AUTHORITY', 'Familienkasse Muster'), claim('d', 'LETTER_DATE', '2026-11-11')];
  const draftWith = (header: string) => {
    const letter = `${header}\n\nAn: Alex Beispiel\nBeispielallee 12, 00000 Beispielhausen\n\nDatum: 11.11.2026`;
    const lines = authorityAddressLines(letter, 'Familienkasse Muster');
    return { lines, built: buildClarification({ claims: confirmed, profile, questionId: 'WHICH_DOCUMENTS', today: TODAY, authorityAddress: lines }) };
  };

  it('отдел и Postfach не попадают в черновик', () => {
    const { lines, built } = draftWith('Familienkasse Muster\nAbteilung Kindergeld\nPostfach 1234\n00000 Musterstadt');
    expect(lines).toEqual(['00000 Musterstadt']);
    expect(built.germanText).toContain('Familienkasse Muster\n00000 Musterstadt\n\nDatum:');
    expect(built.germanText).not.toMatch(/Abteilung|Postfach/);
  });

  it('без улицы: название и «Индекс Город»', () => {
    expect(draftWith('Familienkasse Muster\n00000 Musterstadt').built.russianText).toContain('Familienkasse Muster\n00000 Musterstadt\n\nДата:');
  });

  it('блок не найден: только название', () => {
    const { lines, built } = draftWith('Familienkasse Muster\nMusterweg 10');
    expect(lines).toEqual([]);
    expect(built.germanText).toContain('Familienkasse Muster\n\nDatum:');
  });

  it('уже сохранённый адрес с переносом и без запятой не ломается', () => {
    for (const address of ['Strnoop 12\n12345 Svazzn', 'Strnoop 12 12345 Svazzn']) {
      const built = buildClarification({ claims: confirmed, profile: { ...profile, address }, questionId: 'WHICH_DOCUMENTS', today: TODAY });
      expect(built.germanText.startsWith(`Anna Muster\n${address}\n\n`)).toBe(true);
      expect(verifyDraft({ ...built, confirmed, profile: { ...profile, address }, today: TODAY }).passed).toBe(true);
    }
  });

  it('PDF собирается с жирным названием ведомства', async () => {
    const { built } = draftWith('Familienkasse Muster\nMusterweg 10, 00000 Musterstadt');
    const pdf = await buildLetterPdf({ germanText: built.germanText });
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
  });
});
