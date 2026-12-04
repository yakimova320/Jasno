import { describe, expect, it } from 'vitest';
import { activeDeadlineDates, reflow } from './chains.runner.js';

describe('цепочки: вспомогательные функции', () => {
  it('reflow меняет переносы и пробелы, слова остаются теми же', () => {
    const text = 'Jobcenter Musterstadt\n\nAktenzeichen: JC-2026-1001\nBitte antworten Sie bis zum 30.11.2026.';
    const out = reflow(text);
    expect(out).not.toBe(text);
    expect(out.replace(/\s+/g, ' ').trim()).toBe(text.replace(/\s+/g, ' ').trim());
  });

  it('активный срок: по каждому виду самый поздний, выполненные и неподтверждённые не считаются', () => {
    const d = (kind: string, date: string, active = true, done = false) => ({ kind, date, active, done });
    expect(
      activeDeadlineDates([
        d('DOCUMENTS', '2026-11-30'),
        d('DOCUMENTS', '2026-12-07'),
        d('REPLY', '2026-12-01', true, true),
        d('REPLY', '2026-12-20', false),
      ]),
    ).toEqual(['2026-12-07']);
  });
});
