/*
 * UX 30.11 (#179): адреса в шапке письма.
 * Одна функция форматирования для api (шаблоны черновиков) и web (предпросмотр).
 */

/** Пятизначный немецкий индекс в начале строки «Индекс Город». */
const ZIP_LINE = /^\d{5}\s+\S/;

/**
 * «Strnoop 12, 12345 Svazzn» → «Strnoop 12\n12345 Svazzn».
 * Запятая перед пятизначным индексом становится переносом строки. Нет такого шаблона: строка как есть.
 */
export function formatPostalAddress(address: string): string {
  return address
    .split(/\r?\n/)
    .map((line) => line.replace(/\s*,\s*(?=\d{5}\s+\S)/g, '\n'))
    .join('\n');
}

/** Строки, которые в адресный блок ведомства не входят: отдел, контактное лицо, Postfach, получатель, дата, номер дела. */
const SKIP =
  /^(?:z\.\s*H(?:d|än)|zu\s+H(?:d|än)|Abteilung|Abt\.|Referat|Team|Sachgebiet|Bereich|Fachbereich|Fachdienst|Dienststelle|Postfach|Ansprech|Sachbearbeit|Tel\.?|Telefon|Fax|E-?Mail|Internet|www\.|Zimmer|Raum)\b/i;
const STOP = /^(?:An:|Datum\b|Aktenzeichen\b|Az\.|Ihr Zeichen\b|Unser Zeichen\b|Betreff\b|Kundennummer\b|BG-Nummer\b)/i;
/** Улица с номером дома: слово и число в конце (Musterweg 10, Am Markt 3a, Hauptstr. 12-14). */
const STREET = /^[^\d,]*\p{L}[^\d,]*\s\d+\s?[a-zA-Z]?(?:\s?[-–/]\s?\d+\s?[a-zA-Z]?)?$/u;

const norm = (s: string) =>
  s
    .normalize('NFKC')
    .replace(/[‐‑‒–—]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

/**
 * Адрес ведомства из текста входящего письма (только код, без модели).
 * Ищет строку с подтверждённым названием ведомства и берёт до четырёх строк после неё до пустой строки.
 * Из них только улица с номером дома и строка «Индекс Город». Блок без пятизначного индекса не принимается.
 * Ничего не додумывает: нет блока — пустой массив, в письме остаётся только название.
 */
export function authorityAddressLines(letterText: string, authority: string): string[] {
  const name = norm(authority);
  if (!name) return [];
  const lines = letterText.replace(/\r\n?/g, '\n').split('\n');
  for (let i = 0; i < lines.length; i++) {
    if (norm(lines[i]) !== name && !norm(lines[i]).startsWith(`${name} `)) continue;
    const block: string[] = [];
    for (const raw of lines.slice(i + 1, i + 5)) {
      const line = raw.replace(/\s+/g, ' ').trim();
      if (!line || STOP.test(line)) break;
      block.push(line);
    }
    let street: string | undefined;
    let zip: string | undefined;
    for (const line of block.flatMap((l) => formatPostalAddress(l).split('\n')).map((l) => l.trim())) {
      if (SKIP.test(line)) continue;
      if (!zip && ZIP_LINE.test(line)) zip = line;
      else if (!street && !zip && STREET.test(line)) street = line;
    }
    if (zip) return street ? [street, zip] : [zip];
  }
  return [];
}

/**
 * Индекс строки с названием адресата в тексте черновика, для жирного шрифта в просмотре и PDF.
 * Рамка письма: отправитель, пустая строка, адресат (название, адрес), пустая строка, «Datum:»/«Дата:».
 * Адресата нет (второй блок начинается с даты): −1.
 */
export function recipientLineIndex(text: string): number {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const blank = lines.findIndex((l) => l.trim() === '');
  if (blank < 0) return -1;
  const first = lines.findIndex((l, i) => i > blank && l.trim() !== '');
  if (first < 0) return -1;
  return /^(?:Datum|Дата|Betreff|Тема)(?=[\s:]|$)/.test(lines[first].trim()) ? -1 : first;
}
