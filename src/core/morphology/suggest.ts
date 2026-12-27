/**
 * Приведение подсказок к грамматической форме ошибочного слова.
 *
 * Для слова с ошибкой определяется набор граммем (через морфологию), затем
 * каждая подсказка Hunspell склоняется в ту же форму (род/число/падеж/время…).
 * Пример: «сабаки» → подсказка «собака» → «собаки» (в нужной форме).
 */

import { MorphAnalyzer, Parse } from './analyzer';
import { UNKNOWN_POS } from './constants';

/** Приводит первую букву к регистру `original`. */
function matchCase(original: string, word: string): string {
    const first = original.charAt(0);
    if (first === first.toUpperCase() && first !== first.toLowerCase()) {
        return word.charAt(0).toUpperCase() + word.slice(1);
    }
    return word;
}

/**
 * Перестраивает подсказки в грамматической форме исходного слова.
 *
 * :returns: Подсказки (сначала формы в нужной грамматике, затем исходные),
 *           без дубликатов. Если морфология не дала разбора — исходный список.
 */
export function reshapeSuggestions(
    morph: MorphAnalyzer,
    original: string,
    suggestions: string[],
): string[] {
    if (!suggestions.length) return suggestions;

    const originalParses: Parse[] = morph.parse(original).filter((p) => p.tag.pos !== UNKNOWN_POS);
    if (!originalParses.length) return suggestions;

    const out: string[] = [];
    const seen = new Set<string>();
    const add = (word: string): void => {
        const value = matchCase(original, word);
        const key = value.toLowerCase();
        if (word && !seen.has(key)) {
            seen.add(key);
            out.push(value);
        }
    };

    for (const suggestion of suggestions) {
        const parses = morph.parse(suggestion).filter((p) => p.tag.pos !== UNKNOWN_POS);
        let reshaped = false;
        for (const sp of parses) {
            for (const op of originalParses) {
                const form = morph.inflect(sp, op.tag.grammemes);
                if (form && form.word.toLowerCase() !== suggestion.toLowerCase()) {
                    add(form.word);
                    reshaped = true;
                }
            }
        }
        if (!reshaped) add(suggestion);
    }

    // Исходные подсказки — в конце, чтобы не потерять варианты.
    for (const suggestion of suggestions) add(suggestion);
    return out;
}
