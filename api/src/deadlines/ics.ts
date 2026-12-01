/*
 * B12: файл календаря для срока (RFC 5545). Событие на весь день + напоминание за N дней.
 * Без внешних библиотек: формат простой, экранирование и перенос строк по стандарту.
 */

export interface IcsDeadline {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  summary: string;
  description: string;
  remindDaysBefore: number;
  /** время создания файла (DTSTAMP) */
  now: Date;
}

/** Экранирование текста: \ ; , и переводы строк. */
export function icsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

/** Перенос строки длиннее 75 байт UTF-8: продолжение начинается с пробела. Символы не разрезаются. */
export function foldLine(line: string): string {
  const out: string[] = [];
  let current = '';
  let bytes = 0;
  for (const ch of line) {
    const size = Buffer.byteLength(ch, 'utf8');
    const limit = out.length === 0 ? 75 : 74; // у продолжения первый байт — пробел
    if (bytes + size > limit) {
      out.push(current);
      current = '';
      bytes = 0;
    }
    current += ch;
    bytes += size;
  }
  out.push(current);
  return out.join('\r\n ');
}

const compact = (iso: string) => iso.replace(/-/g, '');

function nextDay(iso: string): string {
  const d = new Date(`${iso}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/** DTSTAMP: время в UTC без разделителей и миллисекунд. */
export function icsStamp(now: Date): string {
  return now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

/** Одно событие на весь день с напоминанием за N дней. url: ссылка в описании и поле URL (лента K12). */
export function eventLines(
  e: { id: string; date: string; summary: string; description: string; remindDaysBefore: number; url?: string },
  dtstamp: string,
): string[] {
  return [
    'BEGIN:VEVENT',
    `UID:${e.id}@jasno`,
    `DTSTAMP:${dtstamp}`,
    `DTSTART;VALUE=DATE:${compact(e.date)}`,
    `DTEND;VALUE=DATE:${compact(nextDay(e.date))}`,
    `SUMMARY:${icsText(e.summary)}`,
    `DESCRIPTION:${icsText(e.url ? `${e.description}\n${e.url}` : e.description)}`,
    ...(e.url ? [`URL:${e.url}`] : []),
    'TRANSP:TRANSPARENT',
    ...(e.remindDaysBefore > 0
      ? [
          'BEGIN:VALARM',
          'ACTION:DISPLAY',
          `DESCRIPTION:${icsText(e.summary)}`,
          `TRIGGER:-P${e.remindDaysBefore}D`,
          'END:VALARM',
        ]
      : []),
    'END:VEVENT',
  ];
}

export function buildIcs(d: IcsDeadline): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Ja!sno//Fristen//RU',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    ...eventLines(d, icsStamp(d.now)),
    'END:VCALENDAR',
  ];
  return lines.map(foldLine).join('\r\n') + '\r\n';
}
