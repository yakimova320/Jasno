import { useRef, useState } from 'react';
import { Icon, type IconName } from '../../components/Icon';
import { t } from '../../i18n';
// Синтетические обезличенные письма (fixtures/letters): настоящих людей и номеров там нет
import bescheid from '../../../../fixtures/letters/31_jobcenter_bescheid.txt?raw';
import familienkasse from '../../../../fixtures/letters/19_familienkasse_relative_frist.txt?raw';
import termin from '../../../../fixtures/letters/32_buergeramt_termin.txt?raw';

/**
 * KORR 02.12 (#202): блок «Сложное письмо — понятный следующий шаг», три примера разбора.
 * Макет 02.12: цветная шапка с главной цифрой, три вопроса-ответа с иконкой, строки через тонкую линию,
 * кнопка «Посмотреть пример письма». Разборы написаны вручную по этим письмам, модель не вызывается.
 */
interface Example {
  id: string;
  authority: string;
  title: string;
  /** главная цифра: сумма, срок или дата */
  big: string;
  bigUnit?: string;
  sub: string;
  rows: { icon: IconName; q: string; a: string }[];
  original: string;
}

export const EXAMPLES: Example[] = [
  {
    id: 'jobcenter',
    authority: 'Jobcenter',
    title: t('Вам одобрили Bürgergeld'),
    big: '412 €',
    bigUnit: t('в месяц'),
    sub: t('с 01.12.2026 по 31.05.2027'),
    rows: [
      { icon: 'coins', q: t('Почему такая сумма?'), a: t('При расчёте учли вашу зарплату.') },
      { icon: 'calendar', q: t('Что делать дальше?'), a: t('Присылайте расчётные листки до 15-го числа следующего месяца.') },
      { icon: 'scales', q: t('Не согласны с суммой?'), a: t('На возражение (Widerspruch) — один месяц. Ja!sno подскажет, где получить консультацию.') },
    ],
    original: bescheid,
  },
  {
    id: 'familienkasse',
    authority: 'Familienkasse',
    title: t('Нужна справка из школы'),
    big: t('14 дней'),
    sub: t('после получения письма'),
    rows: [
      { icon: 'doc', q: t('Что подготовить?'), a: t('Справку о том, что ребёнок учится в школе (Schulbescheinigung).') },
      { icon: 'pin', q: t('Куда отправить?'), a: 'Familienkasse Musterregion, Musterweg 10, 00000 Musterstadt.' },
      { icon: 'calendar', q: t('Как определить срок?'), a: t('Запишите дату получения письма. На отправку справки — 14 календарных дней.') },
    ],
    original: familienkasse,
  },
  {
    id: 'termin',
    authority: 'Bürgeramt',
    title: t('Приём для смены адреса'),
    big: '15.12.2026',
    sub: t('вторник, 09:30'),
    rows: [
      { icon: 'pin', q: t('Куда прийти?'), a: t('Bürgeramt, Musterweg 10, первый этаж, окно 3.') },
      { icon: 'idcard', q: t('Что взять с собой?'), a: t('Паспорт, справку от арендодателя (Wohnungsgeberbestätigung) и заполненный бланк.') },
      { icon: 'calendar', q: t('Не можете прийти?'), a: t('Отмените запись до 11.12.2026.') },
    ],
    original: termin,
  },
];

/** Шапка и вопросы примера: на главной и в окне рядом с оригиналом — одинаково. */
function ExampleSummary({ e, headingLevel }: { e: Example; headingLevel: 'h3' | 'h4' }) {
  const H = headingLevel;
  return (
    <>
      <div className="example__head">
        <span className="example__eyebrow">
          {t('Пример письма')} · {e.authority}
        </span>
        <H className="example__title">{e.title}</H>
        <p className="example__big">
          {e.big}
          {e.bigUnit && <span className="example__unit"> {e.bigUnit}</span>}
        </p>
        <p className="example__sub">{e.sub}</p>
      </div>
      <dl className="example__rows" data-testid="example-rows">
        {e.rows.map((r) => (
          <div key={r.q} className="example__row">
            <span className="example__icon" aria-hidden="true">
              <Icon name={r.icon} size={28} width={1.8} />
            </span>
            <div>
              <dt>{r.q}</dt>
              <dd>{r.a}</dd>
            </div>
          </div>
        ))}
      </dl>
    </>
  );
}

export function BeforeAfter() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState<Example | null>(null);

  function show(e: Example) {
    setOpen(e);
    // showModal есть во всех браузерах сайта; в старых тестовых средах — просто атрибут open
    const d = dialog.current;
    if (d?.showModal) d.showModal();
    else d?.setAttribute('open', '');
  }

  return (
    <section className="stack" aria-labelledby="examples-title" data-testid="examples" style={{ paddingTop: 12 }}>
      <div className="stack-s">
        <h2 id="examples-title">{t('Сложное письмо — понятный следующий шаг')}</h2>
        <p className="text-2" style={{ margin: 0 }}>
          {t('Так выглядит разбор: главное крупно, дальше — что сделать и куда. Примеры на обезличенных письмах.')}
        </p>
      </div>
      <ul className="list-reset examples">
        {EXAMPLES.map((e) => (
          <li key={e.id} className="example" data-example={e.id}>
            <ExampleSummary e={e} headingLevel="h3" />
            <button type="button" className="btn btn--primary example__button" onClick={() => show(e)}>
              {t('Посмотреть пример письма')} <Icon name="arrowRight" size={18} color="#FFFFFF" width={2.4} />
            </button>
          </li>
        ))}
      </ul>

      <dialog
        ref={dialog}
        className="example-dialog"
        aria-labelledby="example-dialog-title"
        data-testid="example-dialog"
        onClose={() => setOpen(null)}
      >
        {open && (
          <div className="stack">
            <div className="row-between">
              <h2 id="example-dialog-title">
                {open.authority}: {t('письмо и разбор')}
              </h2>
              <form method="dialog">
                <button type="submit" className="icon-btn" aria-label={t('Закрыть')}>
                  <Icon name="x" size={22} />
                </button>
              </form>
            </div>
            <div className="example-dialog__grid">
              <section className="stack-s" aria-label={t('Оригинал письма')}>
                <span className="eyebrow">{t('Оригинал (обезличен)')}</span>
                <pre lang="de" className="example-dialog__paper" data-testid="example-original">
                  {open.original.trim()}
                </pre>
              </section>
              <section className="stack-s" aria-label={t('Разбор Ja!sno')} data-testid="example-analysis">
                <span className="eyebrow">{t('Разбор Ja!sno')}</span>
                <div className="example example--plain">
                  <ExampleSummary e={open} headingLevel="h4" />
                </div>
                <p className="small text-2" style={{ margin: 0 }}>
                  {t('Пример. Ja!sno не заменяет юридическую консультацию.')}
                </p>
              </section>
            </div>
          </div>
        )}
      </dialog>
    </section>
  );
}
