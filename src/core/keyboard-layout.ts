/**
 * Исправление слов, набранных в неверной раскладке клавиатуры (лат↔кир).
 *
 * .. module:: core.keyboard_layout
 *    :synopsis: Перевод латинских символов в кириллицу по раскладке ЙЦУКЕН.
 *
 * Модуль не знает о словарях: он только генерирует возможное исправление.
 * Проверка наличия результата в словаре выполняется в :mod:`core.spellchecker_core`.
 */

import { KEYBOARD_LATIN_TO_CYRILLIC } from './constants';
import { normalizeForLookup } from './tokenizer';

/**
 * Переводит слово в кириллицу по раскладке клавиатуры.
 *
 * Латинские символы (буквы и клавиши ``[ ] ; ' , .``) заменяются русскими
 * с той же клавиши; нелатинские символы сохраняются как есть — так метод
 * работает и для слов, смешанных с кириллицей.
 *
 * :param word: Исходное слово (может содержать невидимые символы).
 * :type word: string
 * :returns: Строка с заменёнными латинскими символами; ``null``, если латиницы нет.
 * :rtype: string | null
 */
export function toCyrillicLayout(word: string): string | null {
    let changed = false;
    let out = '';

    for (const char of normalizeForLookup(word)) {
        const lower = char.toLowerCase();
        const mapped = KEYBOARD_LATIN_TO_CYRILLIC[lower];
        if (mapped !== undefined) {
            const isUpper = char !== lower && char === char.toUpperCase();
            out += isUpper ? mapped.toUpperCase() : mapped;
            changed = true;
        } else {
            out += char;
        }
    }

    return changed ? out : null;
}
