import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { joinPages } from '../documents/documents.service.js';
import { demoPageSenders } from '../llm/adapters/demo.adapter.js';
import { FIXTURES_DIR } from '../llm/adapters/demo-expected.js';
import { mixedSenders } from './sender-check.js';

/* BUG-0112 (#196): страницы разных ведомств в одной загрузке — разные письма. */

const pages = (...texts: string[]) => texts.map((text, i) => ({ n: i + 1, text }));
const fxText = (name: string) =>
  readFileSync(resolve(FIXTURES_DIR, `${name}.txt`), 'utf8');

describe('mixedSenders', () => {
  const two = pages('Jobcenter Musterstadt\nMusterweg 1', 'Wohngeldstelle Beispielhausen\nWeg 2');

  it('разные ведомства с цитатами со своих страниц — группы по порядку страниц', () => {
    expect(
      mixedSenders(
        [
          { page: 1, authority: 'Jobcenter', quote: 'Jobcenter Musterstadt' },
          { page: 2, authority: 'Wohngeldstelle', quote: 'Wohngeldstelle Beispielhausen' },
        ],
        two,
        false,
      ),
    ).toEqual([
      { authority: 'Jobcenter', pages: [1] },
      { authority: 'Wohngeldstelle', pages: [2] },
    ]);
  });

  it('одно ведомство в разном написании и страница без шапки — одно письмо', () => {
    const three = pages('Jobcenter Musterstadt', 'Seite zwei ohne Kopf', 'Das Jobcenter Musterstadt');
    expect(
      mixedSenders(
        [
          { page: 1, authority: 'Jobcenter', quote: 'Jobcenter Musterstadt' },
          { page: 2, authority: null, quote: null },
          { page: 3, authority: 'das JOBCENTER', quote: 'Das Jobcenter Musterstadt' },
        ],
        three,
        false,
      ),
    ).toBeNull();
  });

  it('цитаты нет на своей странице или страницы нет — отправитель не считается', () => {
    expect(
      mixedSenders(
        [
          { page: 1, authority: 'Jobcenter', quote: 'Jobcenter Musterstadt' },
          { page: 1, authority: 'Familienkasse', quote: 'Familienkasse Nord' },
          { page: 2, authority: 'Wohngeldstelle', quote: 'Jobcenter Musterstadt' },
          { page: 7, authority: 'Finanzamt', quote: 'Finanzamt' },
        ],
        two,
        false,
      ),
    ).toBeNull();
  });

  it('одна страница не проверяется', () => {
    expect(
      mixedSenders(
        [
          { page: 1, authority: 'Jobcenter', quote: 'Jobcenter Musterstadt' },
          { page: 1, authority: 'Wohngeldstelle', quote: 'Musterweg 1' },
        ],
        pages('Jobcenter Musterstadt\nMusterweg 1'),
        false,
      ),
    ).toBeNull();
  });
});

describe('demoPageSenders на письмах fixtures', () => {
  const names = readdirSync(FIXTURES_DIR)
    .filter((f) => f.endsWith('.txt'))
    .map((f) => f.replace(/\.txt$/, ''));

  it('у каждого письма есть отправитель страницы 1, письмо само с собой не смешивается', () => {
    for (const name of names) {
      const text = fxText(name);
      const [sender] = demoPageSenders(text);
      expect(sender.authority, name).not.toBeNull();
      const doc = pages(text, text);
      expect(mixedSenders(demoPageSenders(joinPages(doc).text), doc, false), name).toBeNull();
    }
  });

  it('Wohngeldstelle + Sozialamt + Jobcenter — три группы; продолжение без шапки — одно письмо', () => {
    const doc = pages(fxText('08_photo'), fxText('09_scan'), fxText('10_medium_scan'));
    expect(mixedSenders(demoPageSenders(joinPages(doc).text), doc, true)).toEqual([
      { authority: 'Wohngeldstelle', pages: [1] },
      { authority: 'Sozialamt', pages: [2] },
      { authority: 'Jobcenter', pages: [3] },
    ]);
    const same = pages(fxText('08_photo'), 'Mit freundlichen Grüßen\nIhre Wohngeldstelle');
    expect(demoPageSenders(joinPages(same).text)[1]).toEqual({ page: 2, authority: null, quote: null });
    expect(mixedSenders(demoPageSenders(joinPages(same).text), same, true)).toBeNull();
  });
});
