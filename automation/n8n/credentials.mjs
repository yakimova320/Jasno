// L02: учётные данные n8n из переменных окружения контейнера (start.sh).
// Результат — во временный файл для `n8n import:credentials`, n8n шифрует их своим ключом.
// В git и в экспорт workflow токен и пароль SMTP не попадают.
const env = process.env;
const fail = (msg) => {
  console.error(`n8n Ja!sno: ${msg}`);
  process.exit(1);
};
const token = env.JASNO_REMINDER_TOKEN ?? '';
if (token.length < 32) fail('JASNO_REMINDER_TOKEN не задан или короче 32 символов (тот же, что N8N_REMINDER_TOKEN у сервера)');
if (!env.N8N_SMTP_HOST) fail('N8N_SMTP_HOST не задан');

const port = Number(env.N8N_SMTP_PORT ?? 587);
const secure = (env.N8N_SMTP_SECURE ?? String(port === 465)) === 'true';
process.stdout.write(
  JSON.stringify([
    {
      id: 'jasnoReminderApi',
      name: 'Ja!sno reminder API',
      type: 'httpHeaderAuth',
      data: { name: 'Authorization', value: `Bearer ${token}` },
    },
    {
      id: 'jasnoSmtp',
      name: 'Ja!sno SMTP',
      type: 'smtp',
      data: {
        host: env.N8N_SMTP_HOST,
        port,
        secure,
        user: env.N8N_SMTP_USER ?? '',
        password: env.N8N_SMTP_PASS ?? '',
        // Mailpit (локальная проверка) без TLS
        disableStartTls: env.N8N_SMTP_HOST === 'mailpit',
      },
    },
  ]),
);
