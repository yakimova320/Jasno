-- REM-3011 (#177): вместо галочки «письмо за 3 дня» — один способ напоминания.
-- Перенос: галочка стояла → EMAIL, не стояла → NONE.

CREATE TYPE "ReminderChannel" AS ENUM ('EMAIL', 'GOOGLE', 'NONE');

ALTER TABLE "Cabinet" ADD COLUMN "reminderChannel" "ReminderChannel" NOT NULL DEFAULT 'EMAIL';

UPDATE "Cabinet" SET "reminderChannel" = 'NONE' WHERE "reminderEmail" = false;

ALTER TABLE "Cabinet" DROP COLUMN "reminderEmail";
