import { envelopeKeyId, isEnvelope } from '@jasno/shared';
import { ApiError } from '../common/api-error.js';
import type { VaultService } from './vault.service.js';

export interface ProfileRow {
  profile: unknown;
  profileKeyId: string | null;
}

/**
 * E04 (#190): открытый профиль из строки Cabinet. Шифротекст расшифровывается ключом профиля
 * из запроса (нет ключа: 428 KEYS_REQUIRED). Шифротекст другого документа или открытый JSON
 * при profileKeyId (откат шифрования): 422 INTEGRITY_FAILED. Профиль до шифрования — как есть.
 */
export async function openProfile(
  vault: VaultService,
  cabinetId: string,
  row: ProfileRow,
): Promise<unknown> {
  if (!row.profileKeyId) {
    if (isEnvelope(row.profile)) throw new ApiError('INTEGRITY_FAILED');
    return row.profile;
  }
  if (!isEnvelope(row.profile) || envelopeKeyId(row.profile) !== row.profileKeyId)
    throw new ApiError('INTEGRITY_FAILED');
  return vault.open(cabinetId, row.profile);
}
