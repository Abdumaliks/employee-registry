/**
 * Нормализация и проверка текстовых реквизитов (ФИО и т. п.).
 * Нормализация выполняется до проверки, поэтому «  иванов » и «Иванов»
 * сохраняются одинаково, а поиск находит обе записи.
 */

/** Буквы кириллицы, включая узбекские Ў Қ Ғ Ҳ. */
export const CYRILLIC_LETTERS = 'А-Яа-яЁёЎўҚқҒғҲҳ';
/** Буквы латиницы (узбекская латиница использует апостроф: oʻ, gʻ). */
export const LATIN_LETTERS = 'A-Za-z';

const CYRILLIC_RE = new RegExp(`[${CYRILLIC_LETTERS}]`);
const LATIN_RE = new RegExp(`[${LATIN_LETTERS}]`);

const LETTER = `[${CYRILLIC_LETTERS}${LATIN_LETTERS}]`;
/**
 * Имя: буквы, между частями — одиночный дефис, пробел или апостроф.
 * Примеры: «Иванов-Петров», «Abdulla oʻgʻli» (после нормализации — «Abdulla o'g'li»).
 */
const PERSON_NAME_RE = new RegExp(`^${LETTER}+(?:['\\- ]${LETTER}+)*$`);

/** Все варианты апострофа приводятся к одному: ' (U+0027). */
const APOSTROPHES_RE = /[ʻʼ‘’`´]/g;

/** Убирает пробелы по краям и схлопывает повторяющиеся пробелы. */
export function collapseSpaces(value: string): string {
  return value.normalize('NFC').replace(/\s+/g, ' ').trim();
}

function titleCaseWord(word: string): string {
  // Слова, набранные целиком строчными или прописными, приводим к виду «Иванов».
  // Смешанный регистр («МакДональд») оставляем как ввёл пользователь.
  const isUniform = word === word.toLowerCase() || word === word.toUpperCase();
  if (!isUniform || word.length === 0) return word;
  const lower = word.toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

/** «  иВанов -петров » -> «Иванов-Петров»; «o‘g‘li» -> «O'g'li». */
export function normalizePersonName(value: string): string {
  const cleaned = collapseSpaces(value.replace(APOSTROPHES_RE, "'"))
    .replace(/\s*-\s*/g, '-')
    .replace(/\s*'\s*/g, "'");
  return cleaned
    .split(/([ -])/)
    .map((part) => (part === ' ' || part === '-' ? part : titleCaseWord(part)))
    .join('');
}

export function isValidPersonName(value: string): boolean {
  return PERSON_NAME_RE.test(value);
}

export type Script = 'cyrillic' | 'latin' | 'mixed' | 'none';

/** Определяет алфавит строки. Смешение ловит, например, латинскую «c» вместо кириллической «с». */
export function detectScript(value: string): Script {
  const hasCyrillic = CYRILLIC_RE.test(value);
  const hasLatin = LATIN_RE.test(value);
  if (hasCyrillic && hasLatin) return 'mixed';
  if (hasCyrillic) return 'cyrillic';
  if (hasLatin) return 'latin';
  return 'none';
}

/** Только цифры: убирает пробелы, дефисы, скобки и т. п. */
export function digitsOnly(value: string): string {
  return value.replace(/\D/g, '');
}
