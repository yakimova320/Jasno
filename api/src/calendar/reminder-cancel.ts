import type { Prisma } from '../generated/prisma/client.js';

/**
 * L02: аннулировать выданные n8n попытки, когда срок перестал быть актуальным
 * (выполнен, факт изменён или отклонён, дело закрыто, напоминания выключены, начато удаление).
 * Письмо, которое n8n уже отправляет, этим не остановить: n8n проверяет актуальность
 * прямо перед отправкой (POST /internal/reminders/attempts/:id/check).
 */
export async function cancelReminderAttempts(
  tx: Pick<Prisma.TransactionClient, 'reminderAttempt'>,
  deadline: Prisma.DeadlineWhereInput,
): Promise<void> {
  await tx.reminderAttempt.updateMany({
    where: { status: 'ISSUED', deadline },
    data: { status: 'CANCELLED', finishedAt: new Date() },
  });
}
