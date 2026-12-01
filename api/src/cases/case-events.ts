import type { EventType, Prisma } from '../generated/prisma/client.js';

type Tx = Prisma.TransactionClient;

/** Событие истории дела. */
export async function addCaseEvent(
  tx: Tx,
  caseId: string,
  type: EventType,
  details: Record<string, unknown>,
): Promise<void> {
  await tx.event.create({ data: { caseId, type, details: details as object } });
}

/** Дело изменилось: обновить updatedAt (статус считается при чтении). */
export async function touchCase(tx: Tx, caseId: string): Promise<void> {
  await tx.case.update({ where: { id: caseId }, data: { updatedAt: new Date() } });
}

/** Событие дела и отметка «дело изменилось» в одной транзакции. */
export async function recordCaseEvent(
  tx: Tx,
  caseId: string,
  type: EventType,
  details: Record<string, unknown>,
): Promise<void> {
  await addCaseEvent(tx, caseId, type, details);
  await touchCase(tx, caseId);
}
