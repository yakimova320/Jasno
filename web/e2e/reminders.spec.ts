import { expect, type APIRequestContext } from '@playwright/test';
import pg from 'pg';
import { test } from './fixtures';
import { API_URL, createUser, letters, signedIn } from './helpers';

/*
 * L02 (#78): состояние напоминания у срока на странице дела. Настоящий API (demo).
 * Отправку через n8n проверяют e2e API (api/test/n8n-reminders.e2e-spec.ts); здесь состояние
 * ставится прямо в базе браузерных тестов, как его оставил бы n8n.
 */

const de = (d: Date) =>
  `${String(d.getUTCDate()).padStart(2, '0')}.${String(d.getUTCMonth() + 1).padStart(2, '0')}.${d.getUTCFullYear()}`;
const inDays = (n: number) => new Date(Date.now() + n * 24 * 60 * 60 * 1000);

/** Текстовый PDF письма: строки, которые понимает demo-извлечение. */
function letterPdf(deadline: string): Buffer {
  const lines = [
    'Jobcenter Musterstadt',
    `Datum: ${de(inDays(-3))}`,
    'Aktenzeichen: JC-2026-7777',
    'Bitte reichen Sie die Kontoauszuege ein.',
    `Bitte antworten Sie bis zum ${deadline}.`,
  ];
  const content = lines
    .map((l, i) => `BT /F1 12 Tf 72 ${720 - i * 20} Td (${l}) Tj ET`)
    .join('\n');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const o of offsets) out += `${String(o).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

/** Письмо с подтверждёнными фактами в новом деле. */
async function caseWithLetter(
  request: APIRequestContext,
  token: string,
  deadline: string,
) {
  const h = { Authorization: `Bearer ${token}` };
  const up = await (
    await request.post(`${API_URL}/letters`, {
      headers: h,
      multipart: {
        files: {
          name: 'a.pdf',
          mimeType: 'application/pdf',
          buffer: letterPdf(deadline),
        },
      },
    })
  ).json();
  await request.post(`${API_URL}/letters/${up.letter.id}/claims/confirm`, {
    headers: h,
    data: { confirm: (up.claims as { id: string }[]).map((c) => c.id) },
  });
  const { caseId } = await (
    await request.post(`${API_URL}/letters/${up.letter.id}/assign`, {
      headers: h,
      data: { newCase: {} },
    })
  ).json();
  return { h, caseId: caseId as string, letterId: up.letter.id as string };
}

async function setReminder(
  deadlineId: string,
  column: 'reminderSentAt' | 'reminderUnconfirmedAt',
) {
  // та же база и схема, что у API браузерных тестов (web/e2e/db.mjs, start-api.mjs)
  const url = new URL(
    process.env.TEST_DATABASE_URL ??
      process.env.DATABASE_URL ??
      'postgresql://jasno:jasno@localhost:5432/jasno',
  );
  url.searchParams.delete('schema');
  const schema = process.env.JASNO_E2E_SCHEMA!;
  const client = new pg.Client({ connectionString: url.toString() });
  await client.connect();
  try {
    await client.query(
      `UPDATE "${schema}"."Deadline" SET "${column}" = now() WHERE id = $1`,
      [deadlineId],
    );
  } finally {
    await client.end();
  }
}

test('срок: «Напоминание отправлено» и «Отправка не подтверждена»', async ({
  page,
  request,
}) => {
  const u = await createUser(request, 'reminder', `Anna${letters()}`);
  const first = await caseWithLetter(request, u.token, de(inDays(2)));
  const second = await caseWithLetter(request, u.token, de(inDays(3)));
  const deadlineOf = async (letterId: string) =>
    (
      await (
        await request.get(`${API_URL}/letters/${letterId}`, {
          headers: first.h,
        })
      ).json()
    ).deadlines[0].id as string;
  await setReminder(await deadlineOf(first.letterId), 'reminderSentAt');
  await setReminder(await deadlineOf(second.letterId), 'reminderUnconfirmedAt');
  await signedIn(page, u.token);

  await page.goto(`/app/cases/${first.caseId}`);
  await expect(page.getByTestId('reminder-state')).toHaveText(
    'Напоминание на e-mail отправлено',
  );
  await page.goto(`/app/cases/${second.caseId}`);
  await expect(page.getByTestId('reminder-state')).toHaveText(
    'Отправка напоминания на e-mail не подтверждена: проверьте почту и срок сами',
  );
});
