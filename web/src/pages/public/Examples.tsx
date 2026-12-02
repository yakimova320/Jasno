import { useRef, useState } from 'react';
import { Icon } from '../../components/Icon';
import { t } from '../../i18n';
// Синтетические обезличенные письма (fixtures/letters): настоящих людей и номеров там нет
import bescheid from '../../../../fixtures/letters/31_jobcenter_bescheid.txt?raw';
import familienkasse from '../../../../fixtures/letters/19_familienkasse_relative_frist.txt?raw';
import termin from '../../../../fixtures/letters/32_buergeramt_termin.txt?raw';

/**
 * KORR 02.12 (#202): блок «Сложное письмо — понятный следующий шаг», три примера «Было → Стало».
 * Разборы написаны вручную по этим письмам, модель здесь не вызывается.
 */
interface Example {
  id: string;
  authority: string;
  before: string;
  after: string;
  /** «О чём письмо» — первая строка объяснения */
  about: string;
  /** «Что сделать»; вместе с about не больше 4 строк */
  todo: string[];
  deadline: string;
  original: string;
}

export const EXAMPLES: Example[] = [
  {
    id: 'jobcenter',
    authority: 'Jobcenter',
    before: t('Решение (Bescheid) на 3 страницы: расчёты, параграфы, правовая часть.'),
    after: t('4 строки по-русски: решение, причина, следующий шаг и срок.'),
    about: t('Bürgergeld одобрен с 01.12.2026 по 31.05.2027: 412 € в месяц. Сумма меньше, потому что учтена ваша зарплата.'),
    todo: [
      t('Присылайте расчётные листки до 15-го числа следующего месяца.'),
      t('Не согласны с суммой: возражение (Widerspruch) в течение месяца. Ja!sno подскажет, где получить консультацию.'),
    ],
    deadline: t('1 месяц на возражение'),
    original: bescheid,
  },
  {
    id: 'familienkasse',
    authority: 'Familienkasse',
    before: t('Запрос документов на немецком и срок «14 Kalendertage nach Zugang».'),
    after: t('Понятный список: что собрать, куда отправить и до какой даты.'),
    about: t('Familienkasse просит справку из школы для ребёнка.'),
    todo: [
      t('Собрать: справку из школы (Schulbescheinigung).'),
      t('Отправить: в Familienkasse Musterregion, Musterweg 10, 00000 Musterstadt.'),
      t('До какой даты: 14 дней со дня, когда письмо пришло. Запишите этот день.'),
    ],
    deadline: t('14 дней после получения'),
    original: familienkasse,
  },
  {
    id: 'termin',
    authority: 'Bürgeramt',
    before: t('Приглашение на приём (Einladung zur Vorsprache).'),
    after: t('Когда прийти, куда и что взять с собой.'),
    about: t('Приём для перерегистрации адреса: вторник, 15.12.2026, 9:30.'),
    todo: [
      t('Куда: Bürgeramt, Musterweg 10, первый этаж, окно 3.'),
      t('Взять: паспорт, справку от арендодателя (Wohnungsgeberbestätigung), заполненный бланк.'),
      t('Не можете прийти: отмените приём до 11.12.2026.'),
    ],
    deadline: t('Приём 15.12.2026'),
    original: termin,
  },
];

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
          {t('Так выглядит разбор: срок, что сделать и куда. Примеры на обезличенных письмах.')}
        </p>
      </div>
      <ul className="list-reset examples">
        {EXAMPLES.map((e) => (
          <li key={e.id} className="card stack-s example" data-example={e.id}>
            <span className="eyebrow">{e.authority}</span>
            <p className="example__before">
              <strong>{t('Было:')}</strong> {e.before}
            </p>
            <p className="example__after">
              <strong>{t('Стало:')}</strong> {e.after}
            </p>
            <ul className="example__lines" data-testid="example-lines">
              {[e.about, ...e.todo].map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            <span className="chip example__deadline">
              <Icon name="calendar" size={15} color="var(--c-orange)" width={2.2} />
              {e.deadline}
            </span>
            <button type="button" className="btn btn--secondary btn--small" style={{ alignSelf: 'flex-start' }} onClick={() => show(e)}>
              {t('Посмотреть пример')}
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
                <div className="card stack-s">
                  <span className="eyebrow">{t('О чём письмо')}</span>
                  <p style={{ margin: 0 }}>{open.about}</p>
                </div>
                <div className="card stack-s">
                  <span className="eyebrow">{t('Что сделать')}</span>
                  <ol className="stack-s" style={{ margin: 0, paddingLeft: 18 }}>
                    {open.todo.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ol>
                </div>
                <div className="card stack-s">
                  <span className="eyebrow">{t('Срок')}</span>
                  <p style={{ margin: 0 }}>
                    <strong>{open.deadline}</strong>
                  </p>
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
