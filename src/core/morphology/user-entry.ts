/**
 * Определение формы слова для пользовательского словаря.
 *
 * Реализует правило «основа + характеристики»: неизвестное слово разбирается
 * морфологией, и в словарь записывается **начальная форма** (``lemma``) и
 * **характеристики** (``tag``). Все формы слова затем восстанавливаются из
 * леммы (см. :func:`expandUserEntry`).
 *
 * Три случая (по требованию):
 *
 * * определимая форма — единственный разбор → записываем основу+характеристики;
 * * сомнительная — несколько разборов → пользователь выбирает вариант;
 * * неопределимая — морфология не дала разбора → записываем «как есть».
 *
 * Модуль не зависит от Obsidian API.
 */

import type { UserDictionaryEntry } from '../../types';
import { normalizeForLookup } from '../tokenizer';
import type { MorphAnalyzer } from './analyzer';
import { UNKNOWN_POS } from './constants';

/** Один вариант разбора слова (кандидат в словарь). */
export interface UserEntryOption {
    /** Начальная форма (основа). */
    lemma: string;
    /** Характеристики — тег OpenCorpora. */
    tag: string;
    /** Часть речи (первая граммема тега). */
    pos: string;
}

/** Результат определения формы слова. */
export type UserEntryResolution =
    | { kind: 'determined'; entry: UserDictionaryEntry }
    | { kind: 'ambiguous'; word: string; options: UserEntryOption[] }
    | { kind: 'undetermined'; word: string };

/** Нормализует слово для хранения/поиска в словаре. */
export function normalizeUserWord(raw: string): string {
    return normalizeForLookup(raw).toLowerCase();
}

/**
 * Определяет форму слова (основу и характеристики) для записи в словарь.
 *
 * :returns: ``determined`` (единственный разбор), ``ambiguous`` (несколько
 *           различных разборов) или ``undetermined`` (форма не определена).
 */
export function resolveUserEntry(
    morph: MorphAnalyzer | null,
    rawWord: string,
): UserEntryResolution {
    const word = normalizeUserWord(rawWord);
    if (!word || !morph) return { kind: 'undetermined', word };

    const options: UserEntryOption[] = [];
    const seen = new Set<string>();
    for (const parse of morph.parse(word)) {
        if (parse.tag.pos === UNKNOWN_POS) continue;
        const key = `${parse.normalForm}|${parse.tag.pos}`;
        if (seen.has(key)) continue;
        seen.add(key);
        options.push({ lemma: parse.normalForm, tag: parse.tag.raw, pos: parse.tag.pos });
    }

    if (options.length === 0) return { kind: 'undetermined', word };
    if (options.length === 1) {
        return {
            kind: 'determined',
            entry: { word, lemma: options[0].lemma, tag: options[0].tag },
        };
    }
    return { kind: 'ambiguous', word, options };
}

/**
 * Разворачивает запись словаря в набор всех распознаваемых форм (в нижнем
 * регистре). Использует лемму как основу: формы восстанавливаются морфологией.
 *
 * Введённая форма (``word``) входит в результат всегда — даже если разбор
 * леммы её не воспроизводит.
 */
export function expandUserEntry(morph: MorphAnalyzer, entry: UserDictionaryEntry): string[] {
    const forms = new Set<string>();
    forms.add(normalizeUserWord(entry.word));
    if (!entry.lemma) return [...forms];

    const lemma = normalizeUserWord(entry.lemma);
    forms.add(lemma);

    let parses = morph.parse(lemma).filter((p) => p.tag.pos !== UNKNOWN_POS);
    // Если сохранён тег — предпочитаем разбор той же части речи (устойчивость
    // к возможным расхождениям предсказания).
    if (entry.tag) {
        const pos = entry.tag.split(/[,\s]/)[0];
        const samePos = parses.filter((p) => p.tag.pos === pos);
        if (samePos.length) parses = samePos;
    }
    for (const parse of parses) {
        for (const form of morph.getLexeme(parse)) forms.add(normalizeUserWord(form.word));
    }
    return [...forms];
}
