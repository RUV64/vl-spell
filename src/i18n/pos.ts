/**
 * Человекочитаемые названия частей речи (для окна выбора формы слова).
 *
 * Тег OpenCorpora (`Tag.pos`) → i18n-ключ `pos.*`. Неизвестная часть речи
 * возвращается как есть.
 */
import { t } from './core';
import { POS_KEYS } from './constants';

/** Локализованное название части речи по тегу OpenCorpora. */
export function posLabel(pos: string): string {
    const key = POS_KEYS[pos];
    return key ? t(key) : pos;
}
