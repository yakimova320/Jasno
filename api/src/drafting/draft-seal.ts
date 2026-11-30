import type { VaultService } from '../crypto/vault.service.js';

/** Поля черновика в открытом виде, как в строке Draft после vault.open. */
export interface OpenDraftFields {
  germanText: string;
  russianText: string;
  claimSnapshot: unknown;
  verification: unknown;
}

/**
 * E01: черновик шифруется ключом дела. Открыты только служебные поля снимка (письмо, шаблон,
 * вопрос) и итог проверки; тексты, значения фактов, проверки и чек-лист — шифротекст.
 * Используется при сборке черновика и при переносе черновика в другое дело (KORR 30.11, #182).
 */
export async function sealDraftFields(
  vault: VaultService,
  cabinetId: string,
  keyId: string | null,
  d: OpenDraftFields,
): Promise<{ germanText: string; russianText: string; claimSnapshot: object; verification: object }> {
  const { claims, ...meta } = (d.claimSnapshot ?? {}) as { claims?: object } & Record<string, unknown>;
  const { checks, checklist, ...summary } = (d.verification ?? {}) as {
    checks?: object;
    checklist?: object;
  } & Record<string, unknown>;
  return {
    germanText: await vault.seal(cabinetId, keyId, d.germanText),
    russianText: await vault.seal(cabinetId, keyId, d.russianText),
    claimSnapshot: { ...meta, claims: await vault.sealJson(cabinetId, keyId, claims ?? {}) },
    verification: {
      ...summary,
      checks: await vault.sealJson(cabinetId, keyId, checks ?? []),
      checklist: await vault.sealJson(cabinetId, keyId, checklist ?? []),
    },
  };
}
