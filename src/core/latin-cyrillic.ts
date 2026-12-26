/**
 * Исправление смешения кириллицы и латиницы в словах.
 *
 * .. module:: core.latin_cyrillic
 *    :synopsis: Замена латинских символов на визуально похожие кириллические.
 *
 * Модуль не знает о словарях: он только генерирует возможное исправление.
 * Проверка наличия результата в словаре выполняется в :mod:`core.spellchecker_core`.
 */

import { LATIN_TO_CYRILLIC } from "./constants";
import { normalizeForLookup } from "./tokenizer";

/**
 * Заменяет латинские символы на визуально похожие кириллические.
 *
 * Срабатывает только если в слове одновременно присутствуют и латиница,
 * и кириллица (признак смешения алфавитов).
 *
 * :param word: Исходное слово (может содержать невидимые символы).
 * :type word: string
 * :returns: Исправленная строка, если были выполнены замены; иначе ``null``.
 * :rtype: string | null
 */
export function tryFixLatinMix(word: string): string | null {
    const normalized = normalizeForLookup(word);

    // Нужны и латиница, и кириллица — иначе нечего смешивать.
    if (!/[a-zA-Z]/.test(normalized) || !/[а-яА-ЯёЁ]/.test(normalized)) {
        return null;
    }

    let fixed = '';
    let changed = false;

    for (const char of normalized) {
        const cyr = LATIN_TO_CYRILLIC[char];
        if (cyr) {
            fixed += cyr;
            changed = true;
        } else {
            fixed += char;
        }
    }

    return changed ? fixed : null;
}
