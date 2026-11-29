-- L02 (#78): напоминания о сроках через n8n.
-- Каждая выдача напоминания n8n — отдельная попытка со своим id и резервацией (leaseUntil).
-- Не больше трёх попыток на срок; после трёх без подтверждения — Deadline.reminderUnconfirmedAt.

CREATE TYPE "ReminderAttemptStatus" AS ENUM ('ISSUED', 'SENT', 'FAILED', 'EXPIRED', 'CANCELLED');

ALTER TABLE "Deadline" ADD COLUMN "reminderUnconfirmedAt" TIMESTAMP(3);

CREATE TABLE "ReminderAttempt" (
    "id" TEXT NOT NULL,
    "deadlineId" TEXT NOT NULL,
    "status" "ReminderAttemptStatus" NOT NULL DEFAULT 'ISSUED',
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leaseUntil" TIMESTAMP(3) NOT NULL,
    "finishedAt" TIMESTAMP(3),
    "error" TEXT,
    "lateOutcome" TEXT,
    CONSTRAINT "ReminderAttempt_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ReminderAttempt_deadlineId_status_idx" ON "ReminderAttempt"("deadlineId", "status");
ALTER TABLE "ReminderAttempt" ADD CONSTRAINT "ReminderAttempt_deadlineId_fkey" FOREIGN KEY ("deadlineId") REFERENCES "Deadline"("id") ON DELETE CASCADE ON UPDATE CASCADE;
