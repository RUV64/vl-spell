/**
 * Окончания и их связь с частями речи — логика предсказания (`analyzer`)
 * и безопасной миграции пользовательского словаря (`user-entry`).
 *
 * «Сильные» окончания однозначно указывают часть речи (`-ое/-ый/-ого…` →
 * прилагательное, `-ешь/-вший…` → глагол) и НЕ включают короткие неоднозначные
 * (`-ы`, `-а`, `-и`, `-у`…), которые могут быть у разных частей речи.
 *
 * Сами списки окончаний — в :mod:`core.morphology.constants`.
 */

import {
    ADJECTIVE_ENDINGS,
    ADJECTIVE_ENDINGS_SET,
    VERB_ENDINGS,
    VERB_ENDINGS_SET,
} from './constants';

function isAdjective(pos: string): boolean {
    return pos === 'ADJF' || pos === 'ADJS';
}

function endsWithAny(word: string, endings: readonly string[]): boolean {
    for (const ending of endings) if (word.endsWith(ending)) return true;
    return false;
}

/**
 * Бонус «сродства» окончания формы и части речи: если окончание типично для
 * этой части речи, её парадигма получает преимущество при предсказании.
 */
export function endingAffinity(pos: string, suffix: string): number {
    if (isAdjective(pos) && ADJECTIVE_ENDINGS_SET.has(suffix)) return 25;
    if ((pos === 'VERB' || pos === 'INFN') && VERB_ENDINGS_SET.has(suffix)) return 25;
    return 0;
}

/**
 * Есть ли у слова окончание, **однозначно** указывающее данную часть речи.
 *
 * Используется для безопасной миграции словарных записей: слова с короткими
 * неоднозначными окончаниями (`-ы`, `-а`…) не мигрируют автоматически.
 */
export function hasConfidentEnding(word: string, pos: string): boolean {
    const lower = word.toLowerCase();
    if (isAdjective(pos)) return endsWithAny(lower, ADJECTIVE_ENDINGS);
    if (pos === 'VERB' || pos === 'INFN') return endsWithAny(lower, VERB_ENDINGS);
    return false;
}
