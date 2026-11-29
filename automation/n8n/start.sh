#!/bin/sh
# L02: запуск n8n для Ja!sno (docker compose --profile n8n).
# 1. учётные данные из окружения → n8n (файл живёт секунды и удаляется);
# 2. импорт workflow из automation/n8n; 3. публикация; 4. n8n start.
set -eu
umask 077
creds="$(mktemp)"
trap 'rm -f "$creds"' EXIT
node /automation/n8n/credentials.mjs > "$creds"
n8n import:credentials --input="$creds" > /dev/null
rm -f "$creds"
n8n import:workflow --input=/automation/n8n/jasno-reminders.workflow.json > /dev/null
if [ "${JASNO_N8N_PUBLISH:-true}" = "true" ]; then
  n8n publish:workflow --id=jasnoReminders > /dev/null
fi
exec n8n start
