import { useEffect, useMemo, type ReactNode } from 'react';
import { Provider } from 'react-redux';
import {
  createBrowserRouter,
  createHashRouter,
  createMemoryRouter,
  Navigate,
  Outlet,
  useLocation,
  useNavigationType,
  useParams,
  type RouteObject,
} from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { AppShell, MockBanner, PublicLayout } from '../components/layout';
import { StorageNotice } from '../components/StorageNotice';
import { VaultGate } from '../components/VaultGate';
import {
  AnswerDetailsPage,
  AnswerDraftPage,
  AnswerGoalPage,
  AnswerSendPage,
  DonePage,
} from '../pages/app/AnswerPages';
import { CabinetPage, CasesPage } from '../pages/app/CabinetPages';
import { CasePage, HistoryPage, LetterPage } from '../pages/app/CasePages';
import { ProfilePage } from '../pages/app/MorePages';
import { RulesPage } from '../pages/app/RulesPage';
import { AskLettersPage, AskPage } from '../pages/app/ChatPage';
import { WritePage, WriteTemplatePage } from '../pages/app/WritePages';
import {
  LetterCheckPage,
  ScanPagesPage,
  ScanReadingPage,
  ScanStartPage,
} from '../pages/app/ScanPages';
import {
  ForgotPage,
  LoginPage,
  RegisterPage,
  ResetPage,
} from '../pages/public/AuthPages';
import {
  BeratungPage,
  FaqPage,
  GlossaryPage,
  NotFoundPage,
  WissenPage,
} from '../pages/public/InfoPages';
import { AgbPage, ImpressumPage, PrivacyPage } from '../pages/public/PrivacyPage';
import { FormularePage } from '../pages/public/FormularePage';
import { StartPage } from '../pages/public/StartPage';
import { FlowProvider } from './flow';
import { t } from '../i18n';
import { createStore, useSession } from '../store';
import { readStoredToken } from '../store/session';

type Params = Record<string, string>;

interface Route {
  path: string;
  /** cabinet: нужен вход, экран внутри кабинета */
  area: 'public' | 'cabinet';
  /** KORR 02.12 (#200): заголовок вкладки «<title> · Ja!sno»; null — главная */
  title: string | null;
  render: (params: Params) => ReactNode;
}

/*
 * Все экраны сайта. Карта экранов: ТЗ v3 раздел 5 и ТЗ v4 раздел 13.
 * Готовность каждого экрана: docs/readiness.md.
 */
export const ROUTES: Route[] = [
  { path: '/', title: null, area: 'public', render: () => <StartPage /> },
  { path: '/login', title: t('Вход'), area: 'public', render: () => <LoginPage /> },
  { path: '/register', title: t('Регистрация'), area: 'public', render: () => <RegisterPage /> },
  { path: '/forgot', title: t('Забыли пароль'), area: 'public', render: () => <ForgotPage /> },
  { path: '/reset', title: t('Новый пароль'), area: 'public', render: () => <ResetPage /> },
  { path: '/faq', title: 'FAQ', area: 'public', render: () => <FaqPage /> },
  // L05 (#81): справочник терминов ведомств
  { path: '/glossary', title: t('Глоссарий'), area: 'public', render: () => <GlossaryPage /> },
  { path: '/blog', title: t('Блог'), area: 'public', render: () => <WissenPage /> },
  // старый адрес раздела «Важно знать» продолжает работать (поправка 4, 23.11)
  { path: '/wissen', title: t('Блог'), area: 'public', render: () => <WissenPage /> },
  { path: '/beratung', title: t('Консультации'), area: 'public', render: () => <BeratungPage /> },
  { path: '/datenschutz', title: 'Datenschutz', area: 'public', render: () => <PrivacyPage /> },
  { path: '/impressum', title: 'Impressum', area: 'public', render: () => <ImpressumPage /> },
  // UX 26.11 (#168): условия использования
  { path: '/agb', title: 'AGB', area: 'public', render: () => <AgbPage /> },
  // UX 27.11 (#172): «Формуляры», пока пометка «скоро»
  { path: '/formulare', title: t('Формуляры'), area: 'public', render: () => <FormularePage /> },

  { path: '/app', title: t('Кабинет'), area: 'cabinet', render: () => <CabinetPage /> },
  { path: '/app/cases', title: t('Мои дела'), area: 'cabinet', render: () => <CasesPage /> },
  {
    path: '/app/cases/:id', title: t('Дело'), area: 'cabinet',
    render: (p) => <CasePage key={p.id} id={p.id} />,
  },
  {
    path: '/app/cases/:id/answer', title: t('Ответ'), area: 'cabinet',
    render: (p) => <AnswerGoalPage caseId={p.id} />,
  },
  {
    path: '/app/cases/:id/answer/details', title: t('Ответ'), area: 'cabinet',
    render: (p) => <AnswerDetailsPage caseId={p.id} />,
  },
  {
    path: '/app/cases/:id/answer/draft', title: t('Черновик ответа'), area: 'cabinet',
    render: (p) => <AnswerDraftPage caseId={p.id} />,
  },
  {
    path: '/app/cases/:id/answer/send', title: t('Отправка ответа'), area: 'cabinet',
    render: (p) => <AnswerSendPage caseId={p.id} />,
  },
  {
    path: '/app/letters/:id/check', title: t('Проверка фактов'), area: 'cabinet',
    render: (p) => <LetterCheckPage key={p.id} id={p.id} />,
  },
  {
    path: '/app/letters/:id', title: t('Письмо'), area: 'cabinet',
    render: (p) => <LetterPage key={p.id} id={p.id} />,
  },
  { path: '/app/scan', title: t('Новое письмо'), area: 'cabinet', render: () => <ScanStartPage /> },
  { path: '/app/scan/pages', title: t('Новое письмо'), area: 'cabinet', render: () => <ScanPagesPage /> },
  {
    path: '/app/scan/reading', title: t('Читаем письмо'), area: 'cabinet',
    render: () => <ScanReadingPage />,
  },
  { path: '/app/history', title: t('История'), area: 'cabinet', render: () => <HistoryPage /> },
  { path: '/app/ask', title: t('Спросить Ja!sno'), area: 'cabinet', render: () => <AskPage /> },
  // L05 (#81): вопросы к своим письмам
  { path: '/app/ask/letters', title: t('Вопрос к письмам'), area: 'cabinet', render: () => <AskLettersPage /> },
  { path: '/app/write', title: t('Написать письмо'), area: 'cabinet', render: () => <WritePage /> },
  {
    path: '/app/write/:id', title: t('Написать письмо'), area: 'cabinet',
    render: (p) => <WriteTemplatePage key={p.id} templateId={p.id} />,
  },
  { path: '/app/profile', title: t('Профиль'), area: 'cabinet', render: () => <ProfilePage /> },
  // UX 30.11 (#179): золотые правила, кнопка из карточки «Крайне важно!»
  { path: '/app/rules', title: t('Золотые правила'), area: 'cabinet', render: () => <RulesPage /> },
  { path: '/app/done', title: t('Готово'), area: 'cabinet', render: () => <DonePage /> },
];

/** Адрес после «#»: сайт открыт как файл (офлайн-показ) или демо-сборка с window.__JASNO_HASH__ = true. */
const HASH_MODE =
  typeof window !== 'undefined' &&
  (window.location.protocol === 'file:' ||
    (window as unknown as { __JASNO_HASH__?: boolean }).__JASNO_HASH__ ===
      true);

const HOME_TITLE = t('Ja!sno: письмо из ведомства по-русски');

function RouteScreen({ route }: { route: Route }) {
  const params = useParams() as Params;
  const { token } = useSession();
  useEffect(() => {
    document.title = route.title ? `${route.title} · Ja!sno` : HOME_TITLE;
  }, [route.title]);
  if (route.area === 'cabinet') {
    if (!token) return <Navigate to="/login" replace />;
    return (
      <AppShell key={route.path}>
        <VaultGate>{route.render(params)}</VaultGate>
      </AppShell>
    );
  }
  return (
    <PublicLayout key={route.path}>{route.render(params)}</PublicLayout>
  );
}

/**
 * KORR 02.12-3: новая страница открывается сверху. Якорь (#…) страницы прокручивают сами,
 * «назад» (POP) оставляем браузеру.
 */
function ScrollToTop() {
  const { pathname, search, hash } = useLocation();
  const type = useNavigationType();
  useEffect(() => {
    if (!hash && type !== 'POP') window.scrollTo(0, 0);
  }, [pathname, search, hash, type]);
  return null;
}

/** Общая оболочка всех маршрутов: остаётся на месте при переходах, поэтому состояние сценария не теряется. */
function Root() {
  return (
    <FlowProvider>
      <MockBanner />
      <StorageNotice />
      <ScrollToTop />
      <Outlet />
    </FlowProvider>
  );
}

const ROUTE_OBJECTS: RouteObject[] = [
  {
    element: <Root />,
    children: [
      ...ROUTES.map((route) => ({
        path: route.path,
        element: <RouteScreen route={route} />,
      })),
      {
        path: '*',
        element: (
          <PublicLayout>
            <NotFoundPage />
          </PublicLayout>
        ),
      },
    ],
  },
];

/** initialPath и initialToken нужны для тестов и офлайн-показа; без них адрес и токен берутся из браузера. */
export function App({
  initialPath,
  initialToken,
}: {
  initialPath?: string;
  initialToken?: string | null;
}) {
  const store = useMemo(
    () =>
      createStore({
        token: initialToken !== undefined ? initialToken : readStoredToken(),
        expired: false,
      }),
    [initialToken],
  );
  const router = useMemo(() => {
    if (initialPath)
      return createMemoryRouter(ROUTE_OBJECTS, {
        initialEntries: [initialPath],
      });
    return HASH_MODE
      ? createHashRouter(ROUTE_OBJECTS)
      : createBrowserRouter(ROUTE_OBJECTS);
  }, [initialPath]);
  return (
    <Provider store={store}>
      <RouterProvider router={router} />
    </Provider>
  );
}
