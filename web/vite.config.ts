/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

/*
 * mode offline (pnpm build:offline): один файл dist-offline/index.html со всем кодом внутри,
 * данные mock, адреса после «#». Открывается двойным щелчком без сервера (file://).
 */
/**
 * KORR 02.12 (#200): og:image должен быть полным адресом (Telegram, WhatsApp).
 * VITE_SITE_URL из web/.env, например https://jasno.example; без него адрес относительный.
 */
function siteUrl(mode: string): Plugin {
  const url = (loadEnv(mode, process.cwd(), 'VITE_').VITE_SITE_URL ?? '').replace(/\/$/, '');
  return {
    name: 'jasno-site-url',
    transformIndexHtml: (html) => html.replaceAll('%SITE_URL%', url),
  };
}

export default defineConfig(({ mode }) => ({
  plugins: mode === 'offline' ? [react(), viteSingleFile(), siteUrl(mode)] : [react(), siteUrl(mode)],
  base: mode === 'offline' ? './' : '/',
  build: mode === 'offline' ? { outDir: 'dist-offline' } : undefined,
  server: {
    port: 5173,
    // FAQ и карточки лежат в ../content: разрешаем читать папку выше web/
    fs: { allow: ['..'] },
  },
  // Unit-тесты всегда на примерных данных: локальный web/.env (VITE_DATA_MODE=api) и запущенный
  // сервер не должны менять результат. Сайт с настоящим API проверяет Playwright.
  test: {
    include: ['src/**/*.test.ts'],
    env: { VITE_DATA_MODE: 'mock', VITE_API_URL: 'http://127.0.0.1:9' },
  },
}));
