import { describe, expect, it } from 'vitest';
import { authorityAddressLines, formatPostalAddress, recipientLineIndex } from './address.js';

describe('formatPostalAddress (#179)', () => {
  it('запятая перед индексом → перенос строки', () => {
    expect(formatPostalAddress('Strnoop 12, 12345 Svazzn')).toBe('Strnoop 12\n12345 Svazzn');
    expect(formatPostalAddress('Beispielallee 12 ,00000 Beispielhausen')).toBe('Beispielallee 12\n00000 Beispielhausen');
  });
  it('без запятой и без индекса строка как есть', () => {
    expect(formatPostalAddress('Strnoop 12 12345 Svazzn')).toBe('Strnoop 12 12345 Svazzn');
    expect(formatPostalAddress('Hauptstraße 1, Berlin')).toBe('Hauptstraße 1, Berlin');
    expect(formatPostalAddress('Weg 1, 1234 Wien')).toBe('Weg 1, 1234 Wien');
  });
  it('уже с переносом: не меняется', () => {
    expect(formatPostalAddress('Strnoop 12\n12345 Svazzn')).toBe('Strnoop 12\n12345 Svazzn');
  });
});

const head = (block: string) => `${block}\n\nAn: Alex Beispiel\nBeispielallee 12, 00000 Beispielhausen\n\nDatum: 11.11.2026`;

describe('authorityAddressLines (#179)', () => {
  it('улица и индекс из строки под названием', () => {
    expect(authorityAddressLines(head('Jobcenter Musterstadt\nMusterweg 10, 00000 Musterstadt'), 'Jobcenter Musterstadt')).toEqual([
      'Musterweg 10',
      '00000 Musterstadt',
    ]);
  });
  it('без улицы: только индекс и город', () => {
    expect(authorityAddressLines(head('Jobcenter Musterstadt\n00000 Musterstadt'), 'Jobcenter Musterstadt')).toEqual(['00000 Musterstadt']);
  });
  it('отдел, z. Hd. и Postfach в блок не попадают', () => {
    const text = head('Familienkasse Muster\nAbteilung Kindergeld\nz. Hd. Frau Beispiel\nPostfach 1234\n00000 Musterstadt');
    expect(authorityAddressLines(text, 'Familienkasse Muster')).toEqual(['00000 Musterstadt']);
    const text2 = head('Familienkasse Muster\nTeam 3\nAm Markt 3a\n00000 Musterstadt');
    expect(authorityAddressLines(text2, 'Familienkasse Muster')).toEqual(['Am Markt 3a', '00000 Musterstadt']);
  });
  it('блок без индекса не принимается; строки получателя не берутся', () => {
    expect(authorityAddressLines(head('Jobcenter Musterstadt\nMusterweg 10'), 'Jobcenter Musterstadt')).toEqual([]);
    expect(authorityAddressLines('Jobcenter Musterstadt\nAn: Alex Beispiel\nBeispielallee 12, 00000 Beispielhausen', 'Jobcenter Musterstadt')).toEqual([]);
  });
  it('названия нет в тексте: пусто', () => {
    expect(authorityAddressLines(head('Jobcenter Musterstadt\nMusterweg 10, 00000 Musterstadt'), 'Bürgeramt Muster')).toEqual([]);
    expect(authorityAddressLines('Jobcenter Musterstadt', '')).toEqual([]);
  });
  it('название с хвостом в строке и лишние пробелы', () => {
    expect(authorityAddressLines(head('Finanzamt  Musterstadt - Teststelle\n  Musterweg 10,  00000 Musterstadt'), 'Finanzamt Musterstadt')).toEqual([
      'Musterweg 10',
      '00000 Musterstadt',
    ]);
  });
});

describe('recipientLineIndex (#179)', () => {
  it('первая строка второго блока, если это не дата', () => {
    expect(recipientLineIndex('Anna\nWeg 1\n\nJobcenter X\nWeg 2\n\nDatum: 01.01.2026')).toBe(3);
    expect(recipientLineIndex('Anna\nWeg 1\n\nDatum: 01.01.2026')).toBe(-1);
    expect(recipientLineIndex('Анна\n\nДата: 01.01.2026')).toBe(-1);
    expect(recipientLineIndex('one line')).toBe(-1);
  });
});
