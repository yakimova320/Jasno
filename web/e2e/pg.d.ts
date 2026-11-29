// Минимальные типы pg для браузерных тестов (L02: reminders.spec.ts правит строку в тестовой базе).
declare module 'pg' {
  class Client {
    constructor(config: { connectionString: string });
    connect(): Promise<void>;
    query(sql: string, values?: unknown[]): Promise<unknown>;
    end(): Promise<void>;
  }
  const pg: { Client: typeof Client };
  export default pg;
}
