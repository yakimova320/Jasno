import { Inject, Injectable } from '@nestjs/common';
import { ApiError } from '../common/api-error.js';
import { berlinToday, toIsoDate } from '../common/berlin-date.js';
import { APP_CONFIG } from '../config/config.module.js';
import type { Env } from '../config/env.schema.js';
import { lockActiveCabinet } from '../erasure/cabinet-lock.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  buildReminder,
  DUE_INCLUDE,
  dueWhere,
  inSendHours,
} from './reminder-rules.js';

/** Резервация попытки: за это время n8n проверяет, отправляет и сообщает результат. */
export const LEASE_MS = 10 * 60 * 1000;
/** Пауза после неудачной или пропавшей попытки перед следующей. */
export const RETRY_DELAY_MS = 15 * 60 * 1000;
/** Попыток на срок, считая каждую выдачу (и ту, после которой n8n пропал). */
export const MAX_ATTEMPTS = 3;
export const CLAIM_LIMIT = 20;

export interface ReminderItem {
  attemptId: string;
  deadlineId: string;
  /** ISO-время: до него n8n должен сообщить результат */
  leaseUntil: string;
  /** ГГГГ-ММ-ДД */
  date: string;
  to: string;
  subject: string;
  text: string;
}

export type CheckReason =
  'OK' | 'NOT_FOUND' | 'NOT_ISSUED' | 'EXPIRED' | 'NOT_DUE';
export type Outcome = 'SENT' | 'FAILED';

/*
 * L02 (#78): напоминания через n8n. Сервер решает, кому и когда (правила K12), и держит
 * состояние; n8n только отправляет письмо через SMTP и сообщает результат.
 *
 * claim: под блокировкой кабинета (тот же замок, что у удаления аккаунта и записи данных)
 *   истёкшие резервации → EXPIRED, затем новая попытка, если срок ещё актуален,
 *   нет действующей попытки, попыток меньше трёх и прошла пауза после прошлой.
 *   Два одновременных claim одну попытку не получат.
 * check: прямо перед отправкой — попытка ещё действует и срок актуален?
 * result: принимается только для действующей попытки (ISSUED). Повтор того же ответа безопасен.
 *   Ответ от истёкшей или отменённой попытки текущую не меняет (409 STALE_ATTEMPT), записывается
 *   для сверки.
 *
 * Гарантии «ровно одно письмо» нет: если SMTP принял письмо, а ответ n8n до сервера не дошёл,
 * попытка истечёт и следующая может отправить второе письмо.
 */
@Injectable()
export class N8nReminders {
  /** Часы можно подменить в тестах. */
  now: () => Date = () => new Date();

  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(APP_CONFIG) private readonly config: Env,
  ) {}

  async claim(limit = CLAIM_LIMIT): Promise<ReminderItem[]> {
    const now = this.now();
    if (!this.config.REMINDERS_ENABLED || !inSendHours(now)) return [];
    const today = berlinToday(now);
    const candidates = await this.db.deadline.findMany({
      where: {
        ...dueWhere(today),
        reminderAttempts: {
          none: { status: 'ISSUED', leaseUntil: { gt: now } },
        },
      },
      select: { id: true, letter: { select: { cabinetId: true } } },
      orderBy: { date: 'asc' },
      take: Math.min(Math.max(limit, 1), CLAIM_LIMIT) * 3,
    });
    const items: ReminderItem[] = [];
    for (const c of candidates) {
      if (items.length >= limit) break;
      const item = await this.claimOne(c.id, c.letter.cabinetId, now, today);
      if (item) items.push(item);
    }
    return items;
  }

  private claimOne(
    deadlineId: string,
    cabinetId: string,
    now: Date,
    today: Date,
  ): Promise<ReminderItem | null> {
    return this.db.$transaction(async (tx) => {
      if (!(await lockActiveCabinet(tx, cabinetId))) return null;
      await tx.reminderAttempt.updateMany({
        where: { deadlineId, status: 'ISSUED', leaseUntil: { lte: now } },
        data: { status: 'EXPIRED', finishedAt: now },
      });
      const d = await tx.deadline.findFirst({
        where: { id: deadlineId, ...dueWhere(today) },
        include: {
          ...DUE_INCLUDE,
          reminderAttempts: {
            where: { status: { not: 'CANCELLED' } },
            select: { status: true, leaseUntil: true, finishedAt: true },
          },
        },
      });
      if (!d) return null;
      const message = buildReminder(d, today, this.config.APP_PUBLIC_URL);
      if (!message) return null;
      const attempts = d.reminderAttempts;
      if (attempts.some((a) => a.status === 'ISSUED' || a.status === 'SENT'))
        return null;
      if (attempts.length >= MAX_ATTEMPTS) {
        await tx.deadline.update({
          where: { id: d.id },
          data: { reminderUnconfirmedAt: now },
        });
        return null;
      }
      const last = Math.max(
        0,
        ...attempts.map((a) => (a.finishedAt ?? a.leaseUntil).getTime()),
      );
      if (last && now.getTime() - last < RETRY_DELAY_MS) return null;
      const attempt = await tx.reminderAttempt.create({
        data: {
          deadlineId: d.id,
          issuedAt: now,
          leaseUntil: new Date(now.getTime() + LEASE_MS),
        },
      });
      return {
        attemptId: attempt.id,
        deadlineId: d.id,
        leaseUntil: attempt.leaseUntil.toISOString(),
        date: toIsoDate(d.date),
        ...message,
      };
    });
  }

  /** Перед отправкой. send=false: письмо не отправлять, попытка закрыта. */
  async check(
    attemptId: string,
  ): Promise<{ send: boolean; reason: CheckReason }> {
    const now = this.now();
    return this.db.$transaction(async (tx) => {
      const a = await tx.reminderAttempt.findUnique({
        where: { id: attemptId },
        select: { status: true, leaseUntil: true, deadlineId: true },
      });
      if (!a) return { send: false, reason: 'NOT_FOUND' as const };
      if (a.status !== 'ISSUED')
        return { send: false, reason: 'NOT_ISSUED' as const };
      if (a.leaseUntil <= now) {
        await this.close(tx, attemptId, 'EXPIRED', now);
        return { send: false, reason: 'EXPIRED' as const };
      }
      const due =
        this.config.REMINDERS_ENABLED &&
        inSendHours(now) &&
        (await tx.deadline.count({
          where: { id: a.deadlineId, ...dueWhere(berlinToday(now)) },
        })) === 1;
      if (!due) {
        await this.close(tx, attemptId, 'CANCELLED', now);
        return { send: false, reason: 'NOT_DUE' as const };
      }
      return { send: true, reason: 'OK' as const };
    });
  }

  async result(
    attemptId: string,
    outcome: Outcome,
    error?: string,
  ): Promise<{ status: Outcome; repeated: boolean }> {
    const now = this.now();
    // Ответ устаревшей попытки записывается (транзакция фиксируется), 409 — уже после неё.
    const done = await this.db.$transaction(async (tx) => {
      const a = await tx.reminderAttempt.findUnique({
        where: { id: attemptId },
        select: { status: true, deadlineId: true, lateOutcome: true },
      });
      if (!a) return { kind: 'missing' as const };
      if (a.status === outcome) return { kind: 'ok' as const, repeated: true };
      if (a.status !== 'ISSUED') {
        if (!a.lateOutcome)
          await tx.reminderAttempt.update({
            where: { id: attemptId },
            data: { lateOutcome: outcome },
          });
        // Письмо всё же ушло, а новой попытки нет: отмечаем срок, чтобы не слать второе.
        if (
          outcome === 'SENT' &&
          (a.status === 'EXPIRED' || a.status === 'CANCELLED')
        ) {
          const open = await tx.reminderAttempt.count({
            where: { deadlineId: a.deadlineId, status: 'ISSUED' },
          });
          if (open === 0)
            await tx.deadline.updateMany({
              where: { id: a.deadlineId, reminderSentAt: null },
              data: { reminderSentAt: now },
            });
        }
        return { kind: 'stale' as const, status: a.status };
      }
      const res = await tx.reminderAttempt.updateMany({
        where: { id: attemptId, status: 'ISSUED' },
        data: {
          status: outcome,
          finishedAt: now,
          error: outcome === 'FAILED' ? safeCode(error) : null,
        },
      });
      if (res.count !== 1) return { kind: 'stale' as const, status: 'CHANGED' };
      if (outcome === 'SENT') {
        await tx.deadline.updateMany({
          where: { id: a.deadlineId, reminderSentAt: null },
          data: { reminderSentAt: now },
        });
      } else {
        const used = await tx.reminderAttempt.count({
          where: { deadlineId: a.deadlineId, status: { not: 'CANCELLED' } },
        });
        if (used >= MAX_ATTEMPTS)
          await tx.deadline.updateMany({
            where: {
              id: a.deadlineId,
              reminderSentAt: null,
              reminderUnconfirmedAt: null,
            },
            data: { reminderUnconfirmedAt: now },
          });
      }
      return { kind: 'ok' as const, repeated: false };
    });
    if (done.kind === 'missing') throw new ApiError('NOT_FOUND');
    if (done.kind === 'stale')
      throw new ApiError('STALE_ATTEMPT', { status: done.status });
    return { status: outcome, repeated: done.repeated };
  }

  private async close(
    tx: Prisma.TransactionClient,
    attemptId: string,
    status: 'EXPIRED' | 'CANCELLED',
    now: Date,
  ): Promise<void> {
    await tx.reminderAttempt.updateMany({
      where: { id: attemptId, status: 'ISSUED' },
      data: { status, finishedAt: now },
    });
  }
}

/** Только короткий код ошибки (EAUTH, ECONNECTION, 550): без адресов и текста ответа SMTP. */
export function safeCode(error: string | undefined): string {
  return error && /^[A-Za-z0-9_./-]{1,32}$/.test(error) ? error : 'ERROR';
}
