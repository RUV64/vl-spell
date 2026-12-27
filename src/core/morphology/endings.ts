/**
 * Окончания и их связь с частями речи — общая логика предсказания
 * (`analyzer`) и безопасной миграции пользовательского словаря (`user-entry`).
 *
 * «Сильные» окончания однозначно указывают часть речи (`-ое/-ый/-ого…` →
 * прилагательное, `-ешь/-вший…` → глагол) и НЕ включают короткие неоднозначные
 * (`-ы`, `-а`, `-и`, `-у`…), которые могут быть у разных частей речи.
 */

/** Характерные окончания прилагательных. */
export const ADJECTIVE_ENDINGS: readonly string[] = [
    'ый', 'ий', 'ое', 'ее', 'ая', 'яя', 'ые', 'ие',
    'ого', 'его', 'ому', 'ему', 'ым', 'им', 'ых', 'их', 'ыми', 'ими',
];

/** Характерные окончания глаголов. */
export const VERB_ENDINGS: readonly string[] = [
    'ть', 'ться', 'ти', 'чь', 'ешь', 'ишь', 'ется', 'ится',
    'вший', 'ющий', 'емый', 'имый', 'нный', 'вши',
];

const ADJECTIVE_SET = new Set(ADJECTIVE_ENDINGS);
const VERB_SET = new Set(VERB_ENDINGS);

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
    if (isAdjective(pos) && ADJECTIVE_SET.has(suffix)) return 25;
    if ((pos === 'VERB' || pos === 'INFN') && VERB_SET.has(suffix)) return 25;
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
