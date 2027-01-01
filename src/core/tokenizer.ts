/**
 * Утилиты токенизации и нормализации текста.
 *
 * .. module:: core.tokenizer
 *    :synopsis: Нормализация, извлечение слов и классификация символов.
 *
 * Модуль содержит чистые функции без побочных эффектов и зависимостей
 * от Obsidian API, что упрощает юнит-тестирование.
 */

import { WORD_REGEX } from "./constants";

/**
 * Нормализует строку для поиска в словаре и отображения.
 *
 * Удаляет:
 *
 * * мягкий перенос U+00AD (невидимый символ);
 * * неразрывный пробел U+00A0 (не должен попадать в слово).
 *
 * :param word: Исходная строка (слово или фрагмент).
 * :type word: string
 * :returns: Нормализованная строка без U+00AD и U+00A0.
 * :rtype: string
 *
 * .. important::
 *    Та же функция применяется к словам из словарей при загрузке.
 *    Это гарантирует, что слово с U+00AD из текста будет найдено
 *    в словаре без U+00AD, и наоборот.
 */
export function normalizeForLookup(word: string): string {
    return word.replace(/\u00AD/g, '').replace(/\u00A0/g, '');
}

/**
 * Проверяет, содержит ли строка хотя бы одну букву кириллицы.
 *
 * Используется для игнорирования слов на других алфавитах.
 *
 * :param word: Проверяемая строка.
 * :type word: string
 * :returns: ``true``, если найдена хотя бы одна кириллическая буква.
 * :rtype: boolean
 */
export function hasCyrillic(word: string): boolean {
    return /[а-яА-ЯёЁ]/.test(word);
}

/**
 * Проверяет, состоит ли строка только из цифр.
 *
 * :param word: Проверяемая строка.
 * :type word: string
 * :returns: ``true``, если строка непуста и содержит только цифры.
 * :rtype: boolean
 */
export function isNumeric(word: string): boolean {
    return /^\d+$/.test(word);
}

/**
 * Снимает типографские артефакты перед повторным применением типографики.
 *
 * Контракт: перед повторным применением типографики или расстановки переносов
 * нужно вызвать эту функцию, чтобы снять предыдущие артефакты, затем применить
 * преобразования к «чистому» тексту.
 *
 * Поведение:
 *
 * * U+00AD удаляется;
 * * U+00A0 заменяется обычным пробелом (чтобы не склеить слова).
 *
 * :param text: Исходный текст.
 * :type text: string
 * :returns: Текст без типографских артефактов мягкого переноса/неразрывного пробела.
 * :rtype: string
 */
export function stripTypographyArtifacts(text: string): string {
    return text
        .replace(/\u00AD/g, '')
        .replace(/\u00A0/g, ' ');
}

/**
 * Обходит все «слова» в тексте и вызывает callback для каждого совпадения.
 *
 * Перед обходом сбрасывает ``WORD_REGEX.lastIndex``, чтобы избежать
 * некорректного продолжения с прошлой позиции глобального регулярного выражения.
 *
 * :param text: Текст для обхода.
 * :type text: string
 * :param cb: Функция обратного вызова ``(rawWord, from, to)``.
 * :type cb: (rawWord: string, from: number, to: number) => void
 * :returns: ``undefined``.
 * :rtype: void
 */
export function iterateWords(
    text: string,
    cb: (rawWord: string, from: number, to: number) => void
): void {
    WORD_REGEX.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = WORD_REGEX.exec(text)) !== null) {
        cb(match[0], match.index, match.index + match[0].length);
    }
}

/** Слово под позицией `offset` (границы — как в :func:`iterateWords`). */
export function wordAtOffset(
    text: string,
    offset: number
): { word: string; from: number; to: number } | null {
    WORD_REGEX.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = WORD_REGEX.exec(text)) !== null) {
        const from = match.index;
        const to = from + match[0].length;
        if (from <= offset && offset <= to) return { word: match[0], from, to };
    }
    return null;
}
