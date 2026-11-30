import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router';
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
 * UX 30.11 (#179): выбор способа напоминания в профиле (/app/profile#reminders).
 * Радиокнопка меняет только выбор на экране; на сервер он уходит по кнопке «Сохранить выбор».
 * REM-3011 (#177): один способ — письмо Ja!sno, событие в Google Календаре или никак.
 * Подписка-лента .ics убрана; старую ссылку, если она была, можно отключить здесь же.
 */
export function ReminderSettings() {
  const settings = useCalendarSettingsQuery();
  const [removeLink, removeState] = useRemoveCalendarLinkMutation();
  const [setChannel, reminderState] = useSetReminderChannelMutation();
  const [picked, setPicked] = useState<ReminderChannel | null>(null);
  const [saved, setSaved] = useState(false);

  const { hash } = useLocation();
  const data = settings.data;
  const value = picked ?? data?.reminderChannel;
  const dirty = picked !== null && picked !== data?.reminderChannel;

  // ссылка из кабинета: /app/profile#reminders
  useEffect(() => {
    if (hash === '#reminders' && data) document.getElementById('reminders')?.scrollIntoView?.({ block: 'start' });
  }, [hash, data]);

  const pick = (c: ReminderChannel) => {
    setPicked(c);
    setSaved(false);
    reminderState.reset();
  };

  const save = async () => {
    if (!picked) return;
    try {
      await setChannel(picked).unwrap();
      setPicked(null);
      setSaved(true);
    } catch {
      // ошибка видна ниже, выбор остаётся
    }
  };

  const error = settings.error ?? removeState.error ?? reminderState.error;

  return (
    <div id="reminders" className="card stack-s" role="group" aria-labelledby="reminders-title" data-testid="reminder-settings">
      <h3 id="reminders-title">{t('Напоминания о сроках')}</h3>

      {data && (
        <form
          className="stack-s"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <fieldset className="stack-s" data-testid="reminder-channel">
            <legend>{t('Как напоминать о сроках?')}</legend>
            {CHANNELS.map((c) => (
              <label key={c.value} className="checkbox">
                <input
                  type="radio"
                  name="reminder-channel"
                  value={c.value}
                  checked={value === c.value}
                  onChange={() => pick(c.value)}
                />
                <span>{c.label}</span>
              </label>
            ))}
            <p className="small text-2" data-testid="reminder-channel-hint">
              {CHANNELS.find((c) => c.value === value)?.hint}
            </p>
          </fieldset>
          <div className="row wrap">
            <button type="submit" className="btn btn--primary btn--small" disabled={!dirty || reminderState.isLoading} data-testid="reminder-save">
              {t('Сохранить выбор')}
            </button>
            <span className="small" aria-live="polite" data-testid="reminder-saved" style={{ color: 'var(--c-teal-dark)', fontWeight: 600 }}>
              {saved && !dirty ? t('Выбор сохранён ✓') : ''}
            </span>
          </div>
        </form>
      )}

      {error && (
        <div className="alert alert--error" role="alert">
          {errorText(error)}
        </div>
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

/**
 * K12, поправка 26.11: блок «Календарь и напоминания» в кабинете (/app#calendar): ближайшие сроки.
 * UX 30.11 (#179): выбор способа напоминания перенесён в профиль, здесь ссылка «Настроить напоминания».
 * Кнопка «В Google Календарь» у сроков только при сохранённом выборе Google, чтобы не было двух напоминаний.
 */
export function CalendarSection() {
  const settings = useCalendarSettingsQuery();
  const cases = useCasesQuery();
  const channel = settings.data?.reminderChannel;

  const today = todayBerlin();
  const upcoming = (cases.data ?? [])
    .filter((c) => c.stage !== 'CLOSED' && c.nextDeadline && daysUntil(c.nextDeadline, today) >= 0)
    .sort((a, b) => (a.nextDeadline! < b.nextDeadline! ? -1 : 1));
  const casesError = errorCode(cases.error) === 'NOT_CONNECTED' ? null : cases.error;
  const error = settings.error ?? casesError;

  return (
    <div id="calendar" className="card stack-s" role="group" aria-labelledby="calendar-title" data-testid="calendar-profile">
      <h3 id="calendar-title">{t('Календарь и напоминания')}</h3>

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

      <div>
        <Link to={{ pathname: '/app/profile', hash: '#reminders' }} className="link" data-testid="reminders-link">
          <Icon name="calendar" size={16} />{' '}{t('Настроить напоминания')}
        </Link>
      </div>
    </div>
  );
}
