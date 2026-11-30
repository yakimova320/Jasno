import { Link } from 'react-router';
import { Icon } from '../../components/Icon';
import { PageHeader } from '../../components/ui';
import { Illustration } from '../../components/Watercolor';
import { t } from '../../i18n';

/**
 * UX 30.11 (#179): «Золотые правила переписки с ведомствами» (/app/rules).
 * Открывается кнопкой из оранжевой карточки «Крайне важно!» в кабинете, в меню пункта нет.
 */
const RULES = [
  {
    lead: t('Следите за сроком.'),
    text: t('Ответьте до даты из письма. Не успеваете: до этой даты письменно попросите продлить срок.'),
  },
  {
    lead: t('Не согласны с решением? Действуйте сразу.'),
    text: t('На возражение (Widerspruch) обычно есть месяц. Как и куда его подать, написано в конце письма, в разделе Rechtsbehelfsbelehrung. Обычного e-mail, как правило, недостаточно.'),
  },
  {
    lead: t('Отвечайте письменно.'),
    text: t('Укажите номер дела (Aktenzeichen) и дату письма, подпишите ответ.'),
  },
  {
    lead: t('Сохраняйте доказательство отправки.'),
    text: t('Важные документы, особенно о деньгах и личных делах, отправляйте заказным письмом с уведомлением о вручении (Einschreiben mit Rückschein). Или сдайте лично и попросите отметку о получении на копии.'),
  },
  {
    lead: t('Храните всё.'),
    text: t('Письма, конверты, копии ответов и квитанции. В Ja!sno Plus можно будет хранить до 100 писем, включая ваши (скоро).'),
  },
];

export function RulesPage() {
  return (
    <>
      <PageHeader title={t('Золотые правила переписки с ведомствами')} back="/app" />
      <ol className="card stack rules-list" data-testid="golden-rules">
        {RULES.map((r) => (
          <li key={r.lead}>
            <strong>{r.lead}</strong> {r.text}
          </li>
        ))}
      </ol>
      <p className="small text-2">
        {t('Это общая информация, а не юридическая консультация. Если сомневаетесь, обратитесь в Migrationsberatung или Verbraucherzentrale.')}
      </p>
      <Link to="/app" className="link row" style={{ gap: 6, minHeight: 44 }} data-testid="rules-back">
        <Icon name="arrowLeft" size={18} /> {t('Назад в кабинет')}
      </Link>
    </>
  );
}

/** UX 30.11 (#179): оранжевая карточка в кабинете, ведёт на /app/rules. */
export function ImportantCard() {
  return (
    <section className="card important-card row" aria-labelledby="important-title" data-testid="important-card">
      <div className="stack-s important-card__text">
        <h3 id="important-title">{t('Крайне важно!')}</h3>
        <Link to="/app/rules" className="btn btn--navy btn--small" style={{ alignSelf: 'flex-start' }}>
          {t('Золотые правила')}
        </Link>
      </div>
      {/* KORR 30.11 (#182): картинка справа, как в карточке «Почти всё под контролем» */}
      <div className="important-card__illu" data-testid="important-illu">
        <Illustration name="check" height={110} blob="#FFB48A" />
      </div>
    </section>
  );
}
