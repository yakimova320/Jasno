/*
 * K12: лента календаря (RFC 5545) со всеми действующими сроками кабинета.
 * Календарь телефона (Google, Apple, Outlook) подписывается на адрес и сам его обновляет.
 * UID у события постоянный (id срока): после обновления событие меняется, а не дублируется.
 */
import { eventLines, foldLine, icsStamp, icsText } from '../deadlines/ics.js';

export interface FeedEvent {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  summary: string;
  description: string;
  /** ссылка на дело или письмо в Ja!sno */
  url: string;
  remindDaysBefore: number;
}

export function buildFeed(events: FeedEvent[], now: Date, name = 'Ja!sno — сроки'): string {
  const dtstamp = icsStamp(now);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Ja!sno//Fristen//RU',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${icsText(name)}`,
    'X-WR-TIMEZONE:Europe/Berlin',
    // подсказка клиентам, как часто обновлять (Google решает сам)
    'REFRESH-INTERVAL;VALUE=DURATION:PT6H',
    'X-PUBLISHED-TTL:PT6H',
  ];
  for (const e of events) lines.push(...eventLines(e, dtstamp));
  lines.push('END:VCALENDAR');
  return lines.map(foldLine).join('\r\n') + '\r\n';
}
