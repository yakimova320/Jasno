import type { ChainFixture, ChainRun, ChainsResult } from './chains.runner.js';

/*
 * Хакатон 04.12.2026: необязательный слой LangSmith поверх таблицы pnpm eval:chains.
 * Только пакет `langsmith` (traceable, evaluate, Client). LangChain не используется.
 * Без LANGSMITH_API_KEY или без установленного пакета ничего не происходит, прогон работает как раньше.
 * Ключ только из окружения, в репозиторий не кладётся. Загружаются синтетические письма (id писем и решения),
 * текст писем в LangSmith не уходит: в запись попадает только цитата из решения агента.
 *
 * Что видно в LangSmith: датасет jasno-chains (кейсы и ожидаемое решение), по эксперименту на прогон
 * (chains-before, chains-after) с оценками decision_correct и state_correct и шагами агента:
 * решение по второму письму, цитата, причина, кто решил (HASH, MODEL, CASE_NUMBER, LEGACY).
 * Прогон не повторяет сайт и не вызывает модель: эксперимент воспроизводит уже записанный результат.
 */

export const DATASET = 'jasno-chains';

interface Outputs {
  decision: string;
  by: string;
  quote: string | null;
  reason: string | null;
  state: ChainRun['state'];
}

/** Оценка решения: 1, если решение по второму письму совпало с ожидаемым. */
export function decisionCorrect(outputs: Outputs | undefined, expected: { expectedDecision?: string } | undefined) {
  return { key: 'decision_correct', score: outputs && expected && outputs.decision === expected.expectedDecision ? 1 : 0 };
}

/** Оценка состояния дела после цепочки: дел, писем и действующих сроков. */
export function stateCorrect(outputs: Outputs | undefined, expected: { expectedCaseState?: unknown } | undefined) {
  return {
    key: 'state_correct',
    score: outputs?.state && expected && JSON.stringify(outputs.state) === JSON.stringify(expected.expectedCaseState) ? 1 : 0,
  };
}

/** Подставляет модуль по имени без статического импорта: пакет не обязателен для сборки проекта. */
async function load<T>(name: string): Promise<T> {
  const specifier = name;
  return (await import(specifier)) as T;
}

interface LangSmithClient {
  hasDataset(o: { datasetName: string }): Promise<boolean>;
  createDataset(name: string, o?: { description?: string }): Promise<{ id: string }>;
  readDataset(o: { datasetName: string }): Promise<{ id: string }>;
  listExamples(o: { datasetName: string }): AsyncIterable<{ id: string; inputs: { id?: string } }>;
  createExamples(o: { inputs: object[]; outputs: object[]; datasetName: string }): Promise<unknown>;
}

export interface LangSmithOutcome {
  experiment: string;
  datasetUrl?: string;
}

export async function sendToLangSmith(
  result: ChainsResult,
  fixtures: ChainFixture[],
  env: NodeJS.ProcessEnv = process.env,
  log: (line: string) => void = () => undefined,
): Promise<LangSmithOutcome | null> {
  if (!env.LANGSMITH_API_KEY) return null;
  let sdk: { Client: new () => LangSmithClient };
  let evaluation: { evaluate: (target: unknown, options: unknown) => Promise<unknown> };
  let tracing: { traceable: <F extends (...a: never[]) => unknown>(fn: F, config?: object) => F };
  try {
    sdk = await load('langsmith');
    evaluation = await load('langsmith/evaluation');
    tracing = await load('langsmith/traceable');
  } catch {
    log('LangSmith: ключ есть, но пакет не установлен. Выполните: pnpm --filter jasno-api add langsmith');
    return null;
  }

  const client = new sdk.Client();
  if (!(await client.hasDataset({ datasetName: DATASET })))
    await client.createDataset(DATASET, { description: 'Цепочки из двух писем: решение по второму письму и состояние дела (Ja!sno, хакатон 04.12.2026)' });
  const known = new Set<string>();
  for await (const ex of client.listExamples({ datasetName: DATASET })) if (ex.inputs.id) known.add(ex.inputs.id);
  const fresh = fixtures.filter((f) => !known.has(f.id));
  if (fresh.length)
    await client.createExamples({
      datasetName: DATASET,
      inputs: fresh.map((f) => ({ id: f.id, title: f.title, letters: f.letters })),
      outputs: fresh.map((f) => ({ expectedDecision: f.expectedDecision, expectedCaseState: f.expectedCaseState })),
    });

  const byId = new Map(result.chains.map((c) => [c.id, c]));
  // шаг агента: решение по второму письму (виден в трассе эксперимента)
  const decide = tracing.traceable(
    (async (inputs: { id: string }): Promise<Outputs> => {
      const run = byId.get(inputs.id);
      if (!run) throw new Error(`нет результата для ${inputs.id}`);
      return { decision: run.decision, by: run.by, quote: run.quote, reason: run.reason, state: run.state };
    }) as never,
    { name: 'second-letter-decision', run_type: 'chain', metadata: { label: result.label, provider: result.provider } },
  );

  const experiment = `chains-${result.label}`;
  await evaluation.evaluate(decide, {
    data: DATASET,
    experimentPrefix: experiment,
    metadata: { label: result.label, provider: result.provider, model: result.model, passed: result.passed, total: result.total },
    evaluators: [
      (run: { outputs?: Outputs }, example: { outputs?: { expectedDecision?: string } }) => decisionCorrect(run.outputs, example.outputs),
      (run: { outputs?: Outputs }, example: { outputs?: { expectedCaseState?: unknown } }) => stateCorrect(run.outputs, example.outputs),
    ],
  });
  return { experiment };
}
