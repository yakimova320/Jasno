import { Module } from '@nestjs/common';
import { LettersModule } from '../letters/letters.module.js';
import { MailModule } from '../mail/mail.module.js';
import { CalendarFeedController, CalendarSettingsController } from './calendar.controller.js';
import { CalendarService } from './calendar.service.js';
import { DeadlineReminders } from './deadline-reminders.js';
import {
  InternalRemindersController,
  N8nTokenGuard,
} from './internal-reminders.controller.js';
import { N8nReminders } from './n8n-reminders.service.js';

/*
 * K12: подписка на календарь сроков и напоминание по e-mail.
 * Удаление аккаунта: токен удаляется вместе со строкой кабинета, файлы напоминаний лежат
 * в папке писем кабинета и удаляются очисткой reset-mail (MailModule).
 * L02: попытки n8n (ReminderAttempt) удаляются каскадом вместе со сроком.
 */
@Module({
  imports: [LettersModule, MailModule],
  controllers: [
    CalendarSettingsController,
    CalendarFeedController,
    InternalRemindersController,
  ],
  providers: [CalendarService, DeadlineReminders, N8nReminders, N8nTokenGuard],
  exports: [DeadlineReminders, N8nReminders],
})
export class CalendarModule {}
