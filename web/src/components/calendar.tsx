import { useEffect } from 'react';
import { useLocation } from 'react-router';
import { errorCode, errorText } from '../api/errors';
import {
  useCalendarSettingsQuery,
  useCasesQuery,
  useRemoveCalendarLinkMutation,
  useSetReminderChannelMutation,
} from '../store/api';
import type { ReminderChannel } from '../api/types';
import { daysUntil, deadlineText, formatDate, todayBerlin } from '../lib/dates';
import { Icon } from './Icon';
import { t } from '../i18n';

/** Следующий день ГГГГ-ММ-ДД: у события на весь день в Google конец не включается. */
function nextDay(iso: string): string {
  const d = new Date(`${iso}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

export interface GoogleEvent {
  /** ГГГГ-ММ-ДД */
  date: string;
  title: string;
  details: string;
}

/**
 * Google Календарь: открыть новое событие на весь день, уже заполненное.
 * Человеку остаётся нажать «Сохранить». Нашему серверу не нужно быть доступным из интернета.
 */
export function googleEventUrl(e: GoogleEvent): string {
  const compact = (iso: string) => iso.replace(/-/g, '');
  return (
    'https://calendar.google.com/calendar/render?action=TEMPLATE' +
    `&text=${encodeURIComponent(e.title)}` +
    `&dates=${compact(e.date)}/${compact(nextDay(e.date))}` +
    `&details=${encodeURIComponent(e.details)}`
  );
}

/**
 * Текст события срока: как в ленте и письме-напоминании (вид срока, ведомство, дело, ссылка).
 * Текста письма и личных номеров здесь нет.
 */
export function deadlineEvent(
  d: { date: string; kind?: string | null; authority?: string | null; caseTitle: string; caseId: string },
  origin: string = window.location.origin,
): GoogleEvent {
  const what = d.kind ? (DEADLINE_WHAT[d.kind] ?? t('срок')) : null;
  const title = [t('Срок'), what ? `: ${what}` : '', d.authority ? ` — ${d.authority}` : ''].join('');
  const details = [
    t('Дело: {v0}', { v0: d.caseTitle }),
    t('Срок из письма, подтверждённый в Ja!sno. Проверьте дату по оригиналу письма.'),
    `${origin.replace(/\/+$/, '')}/app/cases/${d.caseId}`,
  ].join('\n');
  return { date: d.date, title, details };
}

const DEADLINE_WHAT: Record<string, string> = {
  REPLY: t('ответить'),
  DOCUMENTS: t('прислать документы'),
  OBJECTION: t('возражение'),
  FOLLOW_UP: t('напоминание'),
};

/** Кнопка «В Google Календарь»: новая вкладка с готовым событием. */
export function GoogleEventButton({ event, label }: { event: GoogleEvent; label?: string }) {
  return (
    <a className="btn btn--ghost btn--small" href={googleEventUrl(event)} target="_blank" rel="noreferrer">
      <Icon name="calendar" size={16} />{' '}{label ?? t('В Google Календарь')}
    </a>
  );
}

/** REM-3011: варианты выбора и пояснение к выбранному. */
const CHANNELS: { value: ReminderChannel; label: string; hint: string }[] = [
  {
    value: 'EMAIL',
    label: t('Письмом от Ja!sno за 3 дня до срока'),
    hint: t('Письмо придёт на адрес вашего аккаунта. В письме только дата, вид срока, ведомство и ссылка на дело, без текста письма.'),
  },
  {
    value: 'GOOGLE',
    label: t('Событием в Google Календаре'),
    hint: t('Нажмите «В Google Календарь» у срока: откроется Google Календарь с готовым событием, останется нажать «Сохранить». Уведомление поставит Google по вашим настройкам. Писем от Ja!sno не будет.'),
  },
  {
    value: 'NONE',
    label: t('Не напоминать'),
    hint: t('Напоминаний не будет. Сроки по-прежнему видны в делах.'),
  },
];

/** REM-3011: кнопки Google видны, только если выбран способ «Google Календарь». */
export function useGoogleReminders(): boolean {
  return useCalendarSettingsQuery().data?.reminderChannel === 'GOOGLE';
}

/**
 * K12, поправка 26.11: блок «Календарь и напоминания» в кабинете (/app#calendar).
 * REM-3011 (#177): один способ напоминания — письмо Ja!sno, событие в Google Календаре или никак.
 * Кнопка «В Google Календарь» у сроков только при выборе Google, чтобы не было двух напоминаний.
 * Подписка-лента .ics с сайта убрана: Google не может скачать её с локального адреса
 * и обновляет её часами. Старую ссылку, если она была, можно отключить.
 */
export function CalendarSection() {
  const settings = useCalendarSettingsQuery();
  const cases = useCasesQuery();
  const [removeLink, removeState] = useRemoveCalendarLinkMutation();
  const [setChannel, reminderState] = useSetReminderChannelMutation();

  const { hash } = useLocation();
  const data = settings.data;
  const channel = data?.reminderChannel;

  // ссылка из профиля: /app#calendar
  useEffect(() => {
    if (hash === '#calendar' && data) document.getElementById('calendar')?.scrollIntoView?.({ block: 'start' });
  }, [hash, data]);

  const today = todayBerlin();
  const upcoming = (cases.data ?? [])
    .filter((c) => c.stage !== 'CLOSED' && c.nextDeadline && daysUntil(c.nextDeadline, today) >= 0)
    .sort((a, b) => (a.nextDeadline! < b.nextDeadline! ? -1 : 1));
  const casesError = errorCode(cases.error) === 'NOT_CONNECTED' ? null : cases.error;
  const error = settings.error ?? casesError ?? removeState.error ?? reminderState.error;

  return (
    <div id="calendar" className="card stack-s" role="group" aria-labelledby="calendar-title" data-testid="calendar-profile">
      <h3 id="calendar-title">{t('Календарь и напоминания')}</h3>

      {data && (
        <fieldset className="stack-s" data-testid="reminder-channel">
          <legend>{t('Как напоминать о сроках?')}</legend>
          {CHANNELS.map((c) => (
            <label key={c.value} className="checkbox">
              <input
                type="radio"
                name="reminder-channel"
                value={c.value}
                checked={channel === c.value}
                disabled={reminderState.isLoading}
                onChange={() => void setChannel(c.value)}
              />
              <span>{c.label}</span>
            </label>
          ))}
          <p className="small text-2" aria-live="polite" data-testid="reminder-channel-hint">
            {CHANNELS.find((c) => c.value === channel)?.hint}
          </p>
        </fieldset>
      )}

      {error && (
        <div className="alert alert--error" role="alert">
          {errorText(error)}
        </div>
      )}

      {cases.data && upcoming.length === 0 && <p className="small muted">{t('Ближайших сроков пока нет.')}</p>}

      {upcoming.length > 0 && (
        <ul className="list-reset stack-s" aria-label={t('Ближайшие сроки')}>
          {upcoming.map((c) => (
            <li key={c.id} className="row-between wrap deadline-item" data-testid="calendar-deadline">
              <span className="stack-s" style={{ gap: 2 }}>
                <span style={{ fontWeight: 700 }}>
                  {t('до')}{' '}{formatDate(c.nextDeadline!)}
                </span>
                <span className="small text-2">
                  {c.title} · {deadlineText(c.nextDeadline!, today)}
                </span>
              </span>
              {channel === 'GOOGLE' && (
                <GoogleEventButton
                  event={deadlineEvent({
                    date: c.nextDeadline!,
                    authority: c.authority,
                    caseTitle: c.title,
                    caseId: c.id,
                  })}
                />
              )}
            </li>
          ))}
        </ul>
      )}

      {data?.feedPath && (
        <div className="alert alert--info stack-s" role="status">
          <span className="small">
            {t('Раньше вы создали ссылку-подписку на календарь. Она больше не нужна, её лучше отключить.')}
          </span>
          <div>
            <button
              type="button"
              className="btn btn--ghost btn--small"
              disabled={removeState.isLoading}
              onClick={() => void removeLink()}
            >
              {t('Отключить старую ссылку')}
            </button>
          </div>
        </div>
      )}

    </div>
  );
}
