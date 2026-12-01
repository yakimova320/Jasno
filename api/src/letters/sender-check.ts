import type { ExtractV6Result } from '../llm/schemas/extract.schema.js';
import { findQuote, normalize, type PageText } from './claim-check.js';

/** Одно ведомство в загрузке и его страницы. */
export interface PageSenderGroup {
  authority: string;
  pages: number[];
}

/** «Jobcenter», «das Jobcenter», «JOBCENTER» — одно и то же ведомство. */
function senderKey(authority: string): string {
  return normalize(authority)
    .replace(/^(der|die|das|dem|den)\s+/, '')
    .replace(/[^\p{L}\p{N}]+/gu, '');
}

/**
 * BUG-0112 (#196): страницы одной загрузки от разных ведомств — это разные письма.
 * Берутся только отправители, чья цитата есть на своей странице (выдуманное моделью не считается).
 * Страница без отправителя (продолжение письма) конфликтом не считается.
 * Возвращает группы по ведомствам, если их больше одной, иначе null.
 */
export function mixedSenders(
  senders: ExtractV6Result['pageSenders'],
  pages: PageText[],
  fuzzy: boolean,
): PageSenderGroup[] | null {
  if (pages.length < 2) return null;
  const groups = new Map<string, PageSenderGroup>();
  for (const s of senders) {
    if (!s.authority || !s.quote) continue;
    if (!pages.some((p) => p.n === s.page)) continue;
    if (!findQuote(s.quote, pages, s.page, fuzzy)) continue;
    const key = senderKey(s.authority);
    if (!key) continue;
    const group = groups.get(key) ?? { authority: s.authority.trim(), pages: [] };
    if (!group.pages.includes(s.page)) group.pages.push(s.page);
    groups.set(key, group);
  }
  if (groups.size < 2) return null;
  return [...groups.values()]
    .map((g) => ({ ...g, pages: g.pages.sort((a, b) => a - b) }))
    .sort((a, b) => a.pages[0] - b.pages[0]);
}
