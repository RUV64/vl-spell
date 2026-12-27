/**
 * Константы слоя i18n.
 *
 * .. module:: i18n.constants
 *    :synopsis: Неизменяемые соответствия (POS → ключ локализации, коды языков).
 */
import type { Locale } from './core';

/** Код языка Obsidian → наша локаль. */
export const STORED_LOCALE_MAP: Readonly<Record<string, Locale>> = { ru: 'ru', en: 'en' };

/** Префиксы `navigator.language`, однозначно определяющие локаль. */
export const NAV_LOCALE_PREFIXES: ReadonlyArray<readonly [string, Locale]> = [
    ['ru', 'ru'],
    ['en', 'en'],
];

/** POS OpenCorpora → i18n-ключ названия части речи. */
export const POS_KEYS: Readonly<Record<string, string>> = {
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
