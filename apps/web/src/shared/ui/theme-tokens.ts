/**
 * Цвета темы — единственный источник для ConfigProvider и инлайн-стилей. В CSS те же значения
 * лежат в переменных --er-* (index.css). Подобраны под WCAG AA: обычный текст — не ниже 4.5:1.
 */
/** Основной цвет: белый текст на нём — 5.19:1, он на белом — 5.19:1, на #e6f4ff — 4.6:1. */
export const COLOR_PRIMARY = '#1668dc';
/** Вторичный текст (подсказки, подзаголовки, крошки): 5.44:1 на белом, 4.99:1 на фоне #f5f5f5. */
export const COLOR_TEXT_MUTED = '#5b6b80';
/** Подсказка в пустом поле: 4.74:1 на белом — светлее введённого текста, но читается. */
export const COLOR_TEXT_PLACEHOLDER = '#6b7480';
export const COLOR_SURFACE = '#ffffff';
export const COLOR_BORDER = '#e2e8f0';
