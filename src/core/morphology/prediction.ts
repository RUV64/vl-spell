/**
 * Таблица предсказаний для неизвестных слов (алгоритм pymorphy2
 * `KnownSuffixAnalyzer`).
 *
 * Формат ассета (см. `scripts/build-prediction.mjs`):
 * `[uint32 keysLen][front-coded ключи][записи]`, где ключи — отсортированные
 * окончания (front-coding, `\n`-разделённые), записи — по порядку ключей:
 * `uint8 N` и `N × [uint16 count, uint16 para_id, uint16 idx]` (big-endian).
 *
 * В памяти — плоская строка ключей + `Int32Array` смещений и сырой буфер
 * записей; поиск — бинарный. Без Obsidian API.
 */

/** Запись: `[count, paradigm_id, idx]`. */
export type PredictionRecord = readonly [number, number, number];

/** Таблица «окончание → варианты разборов». */
export class PredictionTable {
    private constructor(
        private readonly keysBlob: string,
        private readonly keyOffsets: Int32Array,
        private readonly records: Uint8Array,
        private readonly recStart: Int32Array,
        private readonly recCount: Uint8Array,
    ) {}

    /** Варианты разборов для окончания (или пустой массив). */
    lookup(suffix: string): PredictionRecord[] {
        const index = this.findKey(suffix);
        if (index < 0) return [];
        const start = this.recStart[index];
        const count = this.recCount[index];
        const out: PredictionRecord[] = [];
        for (let i = 0; i < count; i++) {
            const p = start + i * 6;
            out.push([
                (this.records[p] << 8) | this.records[p + 1],
                (this.records[p + 2] << 8) | this.records[p + 3],
                (this.records[p + 4] << 8) | this.records[p + 5],
            ]);
        }
        return out;
    }

    private findKey(key: string): number {
        let lo = 0;
        let hi = this.keyOffsets.length - 2;
        while (lo <= hi) {
            const mid = (lo + hi) >> 1;
            const candidate = this.keysBlob.slice(this.keyOffsets[mid], this.keyOffsets[mid + 1]);
            if (candidate === key) return mid;
            if (candidate < key) lo = mid + 1;
            else hi = mid - 1;
        }
        return -1;
    }

    /** Разбирает ассет (уже распакованный из gzip) в таблицу. */
    static fromBytes(bytes: Uint8Array): PredictionTable {
        const keysLen = (bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3];
        const keysText = new TextDecoder().decode(bytes.subarray(4, 4 + keysLen));

        // Декодируем front-coded ключи в плоскую строку + смещения.
        const chunks: string[] = [];
        let prev = '';
        let start = 0;
        for (let i = 0; i <= keysText.length; i++) {
            if (i !== keysText.length && keysText.charCodeAt(i) !== 10) continue;
            if (i > start) {
                const prefix = keysText.charCodeAt(start) - 32;
                const word = prev.slice(0, prefix) + keysText.slice(start + 1, i);
                chunks.push(word);
                prev = word;
            }
            start = i + 1;
        }
        const keyOffsets = new Int32Array(chunks.length + 1);
        let acc = 0;
        for (let i = 0; i < chunks.length; i++) { keyOffsets[i] = acc; acc += chunks[i].length; }
        keyOffsets[chunks.length] = acc;
        const keysBlob = chunks.join('');

        // Записи идут сразу за ключами, по порядку ключей.
        const records = bytes.subarray(4 + keysLen);
        const recStart = new Int32Array(chunks.length);
        const recCount = new Uint8Array(chunks.length);
        let pos = 0;
        for (let i = 0; i < chunks.length; i++) {
            const count = records[pos] ?? 0;
            recStart[i] = pos + 1;
            recCount[i] = count;
            pos += 1 + count * 6;
        }
        return new PredictionTable(keysBlob, keyOffsets, records, recStart, recCount);
    }
}
