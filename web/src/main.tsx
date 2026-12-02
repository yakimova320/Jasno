import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
// KORR 02.12 (#200): шрифты с нашего сервера, без Google Fonts. Три начертания: Inter 400 и 600, Rubik 700.
// Браузер берёт только нужные наборы знаков (кириллица, латиница) по unicode-range.
import '@fontsource/inter/400.css';
import '@fontsource/inter/600.css';
import '@fontsource/rubik/700.css';
import './styles/global.css';

const root = document.getElementById('root');
if (!root) throw new Error('Нет элемента #root в index.html');

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
