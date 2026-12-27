/**
 * Приведение регистра слова к регистру образца.
 *
 * Общий помощник для подсказок орфографии (`reshapeSuggestions`) и
 * грамматических замен: если образец целиком в верхнем регистре — слово тоже;
 * если начинается с заглавной — капитализируется первая буква; иначе — как есть.
 */

/** Приводит регистр `word` к регистру образца `original`. */
export function matchCase(original: string, word: string): string {
    if (!word) return word;
    if (original === original.toUpperCase() && original !== original.toLowerCase()) {
        return word.toUpperCase();
    }
    const first = original.charAt(0);
    if (first === first.toUpperCase() && first !== first.toLowerCase()) {
        return word.charAt(0).toUpperCase() + word.slice(1);
    }
    return word;
}
