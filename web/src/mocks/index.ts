/*
 * KORR 02.12 (#200): все примерные данные одним модулем. store/api.ts загружает его через import()
 * только в режиме mock, поэтому в режиме api браузер этот код не скачивает.
 */
export { MOCK_CABINET, MOCK_CASES } from './data';
export {
  mockCreateDraft,
  mockDraftQuestions,
  mockGetDraft,
  mockCaseDetail,
  mockCaseLetter,
  mockDeleteCase,
  mockExplanation,
  mockHistory,
  mockSetCaseStatus,
} from './cases';
export {
  mockAssign,
  mockConfirm,
  mockCorrect,
  mockDelete,
  mockLetter,
  mockLetters,
  mockRename,
  mockTranslate,
  mockUpload,
} from './letters';
export { mockArchive, mockChat } from './chat';
