import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { berlinToday } from '../common/berlin-date.js';
import { APP_CONFIG } from '../config/config.module.js';
import type { Env } from '../config/env.schema.js';
import { StorageService } from '../documents/storage.service.js';
import { lockActiveCabinet } from '../erasure/cabinet-lock.js';
import { MailTransport, mailErrorCode, type MailMessage } from '../mail/mail-transport.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { buildReminder, DUE_INCLUDE, dueWhere, inSendHours } from './reminder-rules.js';

export { berlinHour } from './reminder-rules.js';

/** Проход раз в 15 минут. Первый проход не сразу после старта: тестам не мешает. */
const TICK_MS = 15 * 60 * 1000;
const BATCH = 50;

export interface ReminderRunResult {
  sent: number;
  failed: number;
}

/*
 * K12: напоминание по e-mail за remindDaysBefore (3) дня до срока.
 * Одно письмо на срок: reminderSentAt ставится до отправки условным UPDATE, второй обработчик
 * этот срок уже не возьмёт. Выполненный срок, неподтверждённый факт, закрытое дело,
 * выключенные напоминания и удаляемый аккаунт письма не получают.
 * file: письмо .eml в папке кабинета (как письма сброса пароля), под блокировкой кабинета.
 * smtp: отправка после отметки; при ошибке отметка снимается, следующий проход попробует снова.
 */
@Injectable()
export class DeadlineReminders implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger('Reminders');
  private timer?: NodeJS.Timeout;
  private running: Promise<unknown> = Promise.resolve();
  /** Часы можно подменить в тестах. */
  now: () => Date = () => new Date();

  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(StorageService) private readonly storage: StorageService,
    @Inject(MailTransport) private readonly transport: MailTransport,
    @Inject(APP_CONFIG) private readonly config: Env,
  ) {}

  /** L02: при REMINDER_DELIVERY=n8n сервер сам не отправляет — ни таймером, ни вызовом runDue. */
  private get active(): boolean {
    return this.config.REMINDERS_ENABLED && this.config.REMINDER_DELIVERY === 'internal';
  }

  onApplicationBootstrap(): void {
    if (!this.active) return;
    this.timer = setInterval(() => this.kick(), TICK_MS);
    this.timer.unref();
  }

  async onApplicationShutdown(): Promise<void> {
    clearInterval(this.timer);
    await this.running;
  }

  kick(): void {
    this.running = this.running.then(() =>
      this.runDue().catch((e: unknown) =>
        this.logger.error(`проход напоминаний не удался: ${mailErrorCode(e)}`),
      ),
    );
  }

  /** Один проход. ignoreHours: для тестов и ручной проверки. */
  async runDue(options?: { ignoreHours?: boolean }): Promise<ReminderRunResult> {
    const now = this.now();
    const result = { sent: 0, failed: 0 };
    if (this.config.REMINDER_DELIVERY !== 'internal') return result;
    if (!options?.ignoreHours && !inSendHours(now)) return result;
    const today = berlinToday(now);
    const rows = await this.db.deadline.findMany({
      // L02: срок, по которому n8n ещё держит попытку, сервер не трогает (смена режима)
      where: {
        ...dueWhere(today),
        reminderAttempts: { none: { status: 'ISSUED' } },
      },
      include: DUE_INCLUDE,
      orderBy: { date: 'asc' },
      take: BATCH,
    });
    for (const d of rows) {
      const message = buildReminder(d, today, this.config.APP_PUBLIC_URL);
      if (!message) continue;
      const ok = await this.send(d.id, d.letter.cabinetId, message, now);
      if (ok === true) result.sent++;
      else if (ok === false) result.failed++;
    }
    return result;
  }

  /** true: отправлено; false: ошибка отправки; null: срок уже взят или аккаунт удаляется. */
  private async send(
    deadlineId: string,
    cabinetId: string,
    message: MailMessage,
    now: Date,
  ): Promise<boolean | null> {
    if (this.transport.mode === 'file') {
      return this.db.$transaction(async (tx) => {
        if (!(await lockActiveCabinet(tx, cabinetId))) return null;
        const { count } = await tx.deadline.updateMany({
          where: { id: deadlineId, reminderSentAt: null },
          data: { reminderSentAt: now },
        });
        if (count !== 1) return null;
        await this.storage.writeMail(
          cabinetId,
          `reminder-${deadlineId}`,
          await this.transport.compose(message),
        );
        return true;
      });
    }
    const { count } = await this.db.deadline.updateMany({
      where: { id: deadlineId, reminderSentAt: null },
      data: { reminderSentAt: now },
    });
    if (count !== 1) return null;
    try {
      await this.transport.sendSmtp(message);
      return true;
    } catch (e) {
      this.logger.error(`напоминание не отправлено: ${mailErrorCode(e)}`);
      await this.db.deadline.updateMany({
        where: { id: deadlineId, reminderSentAt: now },
        data: { reminderSentAt: null },
      });
      return false;
    }
  }
}
