import {
  Body,
  type CanActivate,
  Controller,
  type ExecutionContext,
  HttpCode,
  Inject,
  Injectable,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConflictResponse,
  ApiExcludeController,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { createHash, timingSafeEqual } from 'node:crypto';
import type { Request } from 'express';
import { z } from 'zod';
import { Public } from '../auth/session.guard.js';
import { ApiError } from '../common/api-error.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { APP_CONFIG } from '../config/config.module.js';
import type { Env } from '../config/env.schema.js';
import {
  CLAIM_LIMIT,
  N8nReminders,
  type ReminderItem,
} from './n8n-reminders.service.js';

const sha = (v: string) => createHash('sha256').update(v).digest();

/**
 * L02: служебный токен n8n. При REMINDER_DELIVERY=internal маршрутов как будто нет (404).
 * Обычная сессия пользователя не подходит: сравнивается только с N8N_REMINDER_TOKEN.
 * Токен не логируется; сравнение по хэшу за постоянное время.
 */
@Injectable()
export class N8nTokenGuard implements CanActivate {
  constructor(@Inject(APP_CONFIG) private readonly config: Env) {}

  canActivate(context: ExecutionContext): boolean {
    if (
      this.config.REMINDER_DELIVERY !== 'n8n' ||
      !this.config.N8N_REMINDER_TOKEN
    )
      throw new ApiError('NOT_FOUND');
    const header =
      context.switchToHttp().getRequest<Request>().headers.authorization ?? '';
    const match = /^Bearer\s+(\S+)$/i.exec(header);
    if (
      !match ||
      !timingSafeEqual(sha(match[1]), sha(this.config.N8N_REMINDER_TOKEN))
    )
      throw new ApiError('UNAUTHORIZED');
    return true;
  }
}

const ClaimSchema = z
  .object({ limit: z.number().int().min(1).max(CLAIM_LIMIT).optional() })
  .strict()
  .default({});
const ResultSchema = z
  .object({
    outcome: z.enum(['SENT', 'FAILED']),
    error: z.string().max(200).optional(),
  })
  .strict();
const IdSchema = z.string().min(1).max(64);
const claimPipe = new ZodPipe(ClaimSchema);
// ESLint (no-useless-assignment) не видит использования в декораторе параметра последнего метода
// eslint-disable-next-line no-useless-assignment
const resultPipe = new ZodPipe(ResultSchema);
const idPipe = new ZodPipe(IdSchema);

const ITEM_EXAMPLE: ReminderItem = {
  attemptId: 'cm4attempt…',
  deadlineId: 'cm4deadline…',
  leaseUntil: '2026-11-27T09:10:00.000Z',
  date: '2026-11-30',
  to: 'person@example.org',
  subject: 'Ja!sno: срок через 3 дня (30.11.2026)',
  text: 'Здравствуйте!\n\nНапоминаем о сроке через 3 дня, 30.11.2026. …',
};

/*
 * L02 (#78): внутренний API для workflow n8n (automation/n8n). Не для сайта: в Swagger скрыт,
 * описан в automation/n8n/README.md и в Postman «15 n8n».
 */
@ApiTags('Внутреннее: напоминания n8n')
@ApiBearerAuth()
@ApiExcludeController()
@Public()
@UseGuards(N8nTokenGuard)
@Controller('internal/reminders')
export class InternalRemindersController {
  constructor(@Inject(N8nReminders) private readonly reminders: N8nReminders) {}

  @Post('claim')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Выдать готовые напоминания с резервацией (новая попытка на каждое)',
  })
  @ApiBody({ schema: { example: { limit: 20 } } })
  @ApiOkResponse({ schema: { example: { items: [ITEM_EXAMPLE] } } })
  async claim(
    @Body(claimPipe) body: { limit?: number } | undefined,
  ): Promise<{ items: ReminderItem[] }> {
    return { items: await this.reminders.claim(body?.limit) };
  }

  @Post('attempts/:attemptId/check')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Перед отправкой: попытка ещё действует и срок актуален?',
  })
  @ApiOkResponse({ schema: { example: { send: true, reason: 'OK' } } })
  check(@Param('attemptId', idPipe) attemptId: string) {
    return this.reminders.check(attemptId);
  }

  @Post('attempts/:attemptId/result')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Результат отправки: SENT (SMTP принял) или FAILED с кодом ошибки',
  })
  @ApiBody({ schema: { example: { outcome: 'SENT' } } })
  @ApiOkResponse({ schema: { example: { status: 'SENT', repeated: false } } })
  @ApiConflictResponse({
    description: 'STALE_ATTEMPT: попытка истекла или отменена',
  })
  result(
    @Param('attemptId', idPipe) attemptId: string,
    @Body(resultPipe) body: { outcome: 'SENT' | 'FAILED'; error?: string },
  ) {
    return this.reminders.result(attemptId, body.outcome, body.error);
  }
}
