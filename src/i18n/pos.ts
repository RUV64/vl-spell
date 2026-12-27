/**
 * Человекочитаемые названия частей речи (для окна выбора формы слова).
 *
 * Тег OpenCorpora (`Tag.pos`) → i18n-ключ `pos.*`. Неизвестная часть речи
 * возвращается как есть.
 */
import { t } from './core';

/** POS OpenCorpora → i18n-ключ. */
const POS_KEYS: Readonly<Record<string, string>> = {
    NOUN: 'pos.noun',
    ADJF: 'pos.adj',
    ADJS: 'pos.adjShort',
    COMP: 'pos.comparative',
    VERB: 'pos.verb',
    INFN: 'pos.infinitive',
    PRTF: 'pos.participle',
    PRTS: 'pos.participleShort',
    GRND: 'pos.gerund',
    NUMR: 'pos.numeral',
    ADVB: 'pos.adverb',
    NPRO: 'pos.pronoun',
    PRED: 'pos.predicative',
    PREP: 'pos.preposition',
    CONJ: 'pos.conjunction',
    PRCL: 'pos.particle',
    INTJ: 'pos.interjection',
    UNKN: 'pos.unknown',
};

/** Локализованное название части речи по тегу OpenCorpora. */
export function posLabel(pos: string): string {
    const key = POS_KEYS[pos];
    return key ? t(key) : pos;
}
