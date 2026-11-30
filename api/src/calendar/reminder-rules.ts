import type { Prisma } from '../generated/prisma/client.js';
import { toIsoDate } from '../common/berlin-date.js';
import { toLanguage } from '../common/language.js';
import {
  deadlineLink,
  deadlineSummary,
  plainOrNull,
} from '../deadlines/deadline-text.js';
import { ACTIVE_DEADLINE, DEADLINE_FOR_TEXT } from './calendar.service.js';
import { reminderMail } from './reminder-mail.template.js';

/*
 * K12 + L02: общие правила напоминания о сроке для обоих способов отправки (сервер или n8n).
 * Письма только днём по Берлину; срок подтверждён, не выполнен, дело не закрыто; напоминания
 * кабинета включены, аккаунт не удаляется. Пропущенное напоминание догоняется до дня срока
 * включительно. Текст один — reminderMail() на языке кабинета; зашифрованные названия дел
 * и значения фактов не расшифровываются (plainOrNull).
 */

export const SEND_FROM_HOUR = 8;
export const SEND_UNTIL_HOUR = 21;
/** Кандидаты: сроки на ближайшие 14 дней (remindDaysBefore по умолчанию 3). */
export const LOOKAHEAD_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;

export function berlinHour(now: Date): number {
  return Number(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Berlin',
      hour: '2-digit',
      hourCycle: 'h23',
    }).format(now),
  );
}

export function inSendHours(now: Date): boolean {
  const hour = berlinHour(now);
  return hour >= SEND_FROM_HOUR && hour < SEND_UNTIL_HOUR;
}

/** Сроки, которым ещё положено напоминание. today: полночь берлинского дня (berlinToday). */
export function dueWhere(today: Date): Prisma.DeadlineWhereInput {
  return {
    ...ACTIVE_DEADLINE,
    reminderSentAt: null,
    reminderUnconfirmedAt: null,
    date: {
      gte: today,
      lte: new Date(today.getTime() + LOOKAHEAD_DAYS * DAY_MS),
    },
    letter: { cabinet: { reminderChannel: 'EMAIL', deletingAt: null } },
  };
}

export const DUE_INCLUDE = {
  ...DEADLINE_FOR_TEXT,
  letter: {
    select: {
      ...DEADLINE_FOR_TEXT.letter.select,
      cabinet: { select: { email: true, language: true } },
    },
  },
} satisfies Prisma.DeadlineInclude;

export type DueDeadline = Prisma.DeadlineGetPayload<{
  include: typeof DUE_INCLUDE;
}>;

export function daysLeftOf(d: { date: Date }, today: Date): number {
  return Math.round((d.date.getTime() - today.getTime()) / DAY_MS);
}

/** Письмо-напоминание; null — ещё рано (больше remindDaysBefore дней до срока). */
export function buildReminder(d: DueDeadline, today: Date, appUrl: string) {
  const daysLeft = daysLeftOf(d, today);
  if (daysLeft > d.remindDaysBefore) return null;
  const lang = toLanguage(d.letter.cabinet.language);
  return reminderMail({
    to: d.letter.cabinet.email,
    appUrl,
    date: toIsoDate(d.date),
    daysLeft,
    summary: deadlineSummary(d.kind, d.letter.claims[0]?.value, lang),
    lang,
    caseTitle: plainOrNull(d.case?.title),
    link: deadlineLink(appUrl, d),
  });
}
