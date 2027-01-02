/**
 * Грубое определение языка текста (русский / не русский).
 *
 * Нужно, чтобы не проверять русским словарём заведомо нерусские (например,
 * англоязычные) заметки. Функция чистая, без Obsidian API.
 */

/**
 * Похож ли текст на русский: кириллических букв достаточно относительно
 * латинских. Текст без букв считается «русским» (проверки безвредны).
 */
export function isProbablyRussian(text: string): boolean {
    const cyrillic = (text.match(/[а-яё]/gi) ?? []).length;
    const latin = (text.match(/[a-z]/gi) ?? []).length;
    if (cyrillic === 0) return latin === 0;
    return cyrillic * 2 >= latin;
}
