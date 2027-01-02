/**
 * Индекс отсортированного списка слов (фамилии, дополнительные слова и т. п.).
 *
 * Список хранится сжатым (front‑coding, см. `scripts/build-*.mjs`) и
 * декодируется в **плоскую строку** (слова подряд) + массив смещений: это
 * экономит память (вместо сотен тысяч строковых объектов — один blob и
 * `Int32Array`). Поиск — бинарный. Чистый модуль без Obsidian API.
 */

/** Индекс отсортированных слов: `blob` (слова подряд) + смещения. */
export class WordIndex {
    private constructor(
        private readonly blob: string,
        private readonly offsets: Int32Array,
    ) {}

    /** Есть ли слово в списке (точное совпадение; список в нижнем регистре). */
    has(word: string): boolean {
        let lo = 0;
        let hi = this.offsets.length - 2;
        while (lo <= hi) {
            const mid = (lo + hi) >> 1;
            const candidate = this.blob.slice(this.offsets[mid], this.offsets[mid + 1]);
            if (candidate === word) return true;
            if (candidate < word) lo = mid + 1;
            else hi = mid - 1;
        }
        return false;
    }

    /**
     * Строит индекс из front‑coded текста: строки разделены ``\n``, первая
     * буква строки — символ с кодом ``длина общего префикса с предыдущим словом + 32``.
     */
    static fromFrontCoded(text: string): WordIndex {
        const LF = 10;
        let count = 0;
        for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === LF) count++;

        const offsets = new Int32Array(count + 1);
        let blob = '';
        let prev = '';
        let idx = 0;
        let start = 0;
        for (let i = 0; i <= text.length; i++) {
            if (i !== text.length && text.charCodeAt(i) !== LF) continue;
            if (i > start) {
                const prefix = text.charCodeAt(start) - 32;
                const word = prev.slice(0, prefix) + text.slice(start + 1, i);
                offsets[idx++] = blob.length;
                blob += word;
                prev = word;
            }
            start = i + 1;
        }
        offsets[idx] = blob.length;
        return new WordIndex(blob, offsets);
    }
}
