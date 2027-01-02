/**
 * Читатель DAWG (формат darts-clone, как в `dawg-python`/pymorphy2).
 *
 * Порт с `dawg-python` (MIT) — минимально необходимый набор для словарей
 * pymorphy2: `Dictionary` (unit‑массив), `Guide` + `Completer` (перечисление
 * completion‑ключей) и `RecordDawg` (payload = base64‑записи).
 *
 * Формат файла (little‑endian, как native `array('I')` на x86/ARM):
 *   [uint32 baseSize][baseSize × uint32 units]
 *   [uint32 guideBaseSize][guideBaseSize × 2 байта]   — только для CompletionDAWG
 *
 * Слова pymorphy2: `WordsDawg(">HH")` и `PredictionSuffixesDAWG(">HHH")`.
 */

import {
    BASE64_LOOKUP,
    BASE64_PADDING,
    EXTENSION_BIT,
    HAS_LEAF_BIT,
    IS_LEAF_BIT,
    PAYLOAD_SEPARATOR,
    PRECISION_MASK,
} from './constants';

/** Есть ли лист (конец ключа) у unit. */
function hasLeaf(base: number): boolean {
    return (base & HAS_LEAF_BIT) !== 0;
}
/** Метка перехода (младшие 8 бит + флаг листа). */
function unitLabel(base: number): number {
    return (base & (IS_LEAF_BIT | 0xff)) >>> 0;
}
/** Смещение до дочерних unit. */
function unitOffset(base: number): number {
    const shift = (base & EXTENSION_BIT) >>> 6; // 8 или 0
    return (((base >>> 10) << shift) & PRECISION_MASK) >>> 0;
}

function readU32(bytes: Uint8Array, offset: number): number {
    return (
        bytes[offset] |
        (bytes[offset + 1] << 8) |
        (bytes[offset + 2] << 16) |
        (bytes[offset + 3] << 24)
    ) >>> 0;
}

const utf8 = new TextEncoder();

/** Кодирует строку в UTF-8. */
export function toUtf8(text: string): Uint8Array {
    return utf8.encode(text);
}

/** Unit‑массив словаря (darts). */
class DawgDictionary {
    readonly units: Uint32Array;
    static readonly ROOT = 0;

    constructor(units: Uint32Array) {
        this.units = units;
    }

    /** Читает словарь из буфера, начиная с `offset`. Возвращает словарь и новый offset. */
    static read(bytes: Uint8Array, offset: number): { dict: DawgDictionary; offset: number } {
        const baseSize = readU32(bytes, offset);
        offset += 4;
        const units = new Uint32Array(baseSize);
        for (let i = 0; i < baseSize; i++) units[i] = readU32(bytes, offset + i * 4);
        return { dict: new DawgDictionary(units), offset: offset + baseSize * 4 };
    }

    hasValue(index: number): boolean {
        return hasLeaf(this.units[index]);
    }

    followChar(label: number, index: number): number | null {
        const offset = unitOffset(this.units[index]);
        const next = (index ^ offset ^ label) >>> 0;
        if (unitLabel(this.units[next]) !== label) return null;
        return next;
    }

    followBytes(bytes: Uint8Array, index: number): number | null {
        let cur = index;
        for (let i = 0; i < bytes.length; i++) {
            const next = this.followChar(bytes[i], cur);
            if (next === null) return null;
            cur = next;
        }
        return cur;
    }
}

/** Guide для перечисления ключей (CompletionDAWG). */
class DawgGuide {
    private readonly units: Uint8Array;
    static readonly ROOT = 0;

    constructor(units: Uint8Array) {
        this.units = units;
    }

    static read(bytes: Uint8Array, offset: number): { guide: DawgGuide; offset: number } {
        const size = readU32(bytes, offset);
        offset += 4;
        return { guide: new DawgGuide(bytes.subarray(offset, offset + size * 2)), offset: offset + size * 2 };
    }

    get size(): number {
        return this.units.length;
    }

    child(index: number): number {
        return this.units[index * 2];
    }

    sibling(index: number): number {
        return this.units[index * 2 + 1];
    }
}

/** Перечислитель completion‑ключей под данным индексом (порт `Completer`). */
class Completer {
    key: number[] = [];
    private indexStack: number[] = [];
    private lastIndex = 0;

    constructor(private readonly dic: DawgDictionary, private readonly guide: DawgGuide | null) {}

    start(index: number, prefix: number[] = []): void {
        this.key = [...prefix];
        if (this.guide && this.guide.size > 0) {
            this.indexStack = [index];
            this.lastIndex = DawgDictionary.ROOT;
        } else {
            this.indexStack = [];
        }
    }

    next(): boolean {
        if (this.indexStack.length === 0) return false;
        let index = this.indexStack[this.indexStack.length - 1];

        if (this.lastIndex !== DawgDictionary.ROOT) {
            const childLabel = this.guide!.child(index);
            if (childLabel) {
                const next = this.follow(childLabel, index);
                if (next === null) return false;
                index = next;
            } else {
                for (;;) {
                    const siblingLabel = this.guide!.sibling(index);
                    if (this.key.length > 0) this.key.pop();
                    this.indexStack.pop();
                    if (this.indexStack.length === 0) return false;
                    index = this.indexStack[this.indexStack.length - 1];
                    if (siblingLabel) {
                        const next = this.follow(siblingLabel, index);
                        if (next === null) return false;
                        index = next;
                        break;
                    }
                }
            }
        }

        return this.findTerminal(index);
    }

    private follow(label: number, index: number): number | null {
        const next = this.dic.followChar(label, index);
        if (next === null) return null;
        this.key.push(label);
        this.indexStack.push(next);
        return next;
    }

    private findTerminal(index: number): boolean {
        while (!this.dic.hasValue(index)) {
            const label = this.guide!.child(index);
            const next = this.dic.followChar(label, index);
            if (next === null) return false;
            this.key.push(label);
            this.indexStack.push(next);
            index = next;
        }
        this.lastIndex = index;
        return true;
    }
}

/** Таблица замен символов (напр. `е → ё`) для «похожих» ключей. */
export type ReplaceMap = Map<string, string>;

/** Запись результата `similarItems`: ключ и payload‑и. */
export interface SimilarItem {
    key: string;
    payloads: Uint8Array[];
}

/**
 * DAWG с payload‑ами (`BytesDAWG`/`RecordDAWG`).
 *
 * Ключ хранится как `word + \x01 + base64(payload)`; значение для слова —
 * список payload‑ов (по одному на Completion‑ветку).
 */
export class RecordDawg {
    constructor(
        private readonly dic: DawgDictionary,
        private readonly guide: DawgGuide | null,
    ) {}

    /** Загружает RecordDAWG из файла (Dictionary + Guide). */
    static load(bytes: Uint8Array): RecordDawg {
        const { dict, offset } = DawgDictionary.read(bytes, 0);
        const { guide } = DawgGuide.read(bytes, offset);
        return new RecordDawg(dict, guide);
    }

    /** Все payload‑и (сырые байты) для ключа. */
    private payloadsForIndex(index: number): Uint8Array[] {
        const out: Uint8Array[] = [];
        const completer = new Completer(this.dic, this.guide);
        completer.start(index);
        while (completer.next()) {
            out.push(base64ToBytes(completer.key));
        }
        return out;
    }

    /**
     * «Похожие» ключи с учётом замен (напр. е/ё) и их payload‑и.
     * Порт `BytesDAWG._similar_items`.
     */
    similarItems(key: string, replaces: ReplaceMap): SimilarItem[] {
        const chars = Array.from(key);
        return this.similarItemsRec('', chars, 0, DawgDictionary.ROOT, replaces);
    }

    private similarItemsRec(
        currentPrefix: string,
        chars: string[],
        startPos: number,
        index: number,
        replaces: ReplaceMap,
    ): SimilarItem[] {
        const res: SimilarItem[] = [];
        let wordPos = startPos;
        let cur = index;

        while (wordPos < chars.length) {
            const ch = chars[wordPos];
            const bStep = toUtf8(ch);

            const replaced = replaces.get(ch);
            if (replaced !== undefined) {
                const nextIndex = this.dic.followBytes(toUtf8(replaced), cur);
                if (nextIndex !== null) {
                    const prefix = currentPrefix + chars.slice(startPos, wordPos).join('') + replaced;
                    res.push(...this.similarItemsRec(prefix, chars, wordPos + 1, nextIndex, replaces));
                }
            }

            const next = this.dic.followBytes(bStep, cur);
            if (next === null) return res;
            cur = next;
            wordPos += 1;
        }

        const payloadIndex = this.dic.followBytes(new Uint8Array([PAYLOAD_SEPARATOR]), cur);
        if (payloadIndex !== null) {
            const foundKey = currentPrefix + chars.slice(startPos).join('');
            res.unshift({ key: foundKey, payloads: this.payloadsForIndex(payloadIndex) });
        }
        return res;
    }

    /**
     * Перечисляет все записи словаря: `word` и сырой payload (расшифрованный
     * из base64). Порт обхода completion‑ключей через `Completer`.
     */
    *iterateRecords(): Generator<{ word: string; payload: Uint8Array }> {
        if (!this.guide) return;
        const completer = new Completer(this.dic, this.guide);
        completer.start(DawgDictionary.ROOT);
        const decoder = new TextDecoder();
        const wordBytes: number[] = [];
        while (completer.next()) {
            const sep = completer.key.indexOf(PAYLOAD_SEPARATOR);
            if (sep < 0) continue;
            wordBytes.length = 0;
            for (let i = 0; i < sep; i++) wordBytes.push(completer.key[i]);
            yield { word: decoder.decode(Uint8Array.from(wordBytes)), payload: base64ToBytes(completer.key.slice(sep + 1)) };
        }
    }

    /** «Похожие» ключи (без payload) — порт `DAWG._similar_keys`. */
    similarKeys(key: string, replaces: ReplaceMap): string[] {
        const chars = Array.from(key);
        return this.similarKeysRec('', chars, 0, DawgDictionary.ROOT, replaces);
    }

    private similarKeysRec(
        currentPrefix: string,
        chars: string[],
        startPos: number,
        index: number,
        replaces: ReplaceMap,
    ): string[] {
        const res: string[] = [];
        let wordPos = startPos;
        let cur = index;

        while (wordPos < chars.length) {
            const ch = chars[wordPos];
            const bStep = toUtf8(ch);

            const replaced = replaces.get(ch);
            if (replaced !== undefined) {
                const nextIndex = this.dic.followBytes(toUtf8(replaced), cur);
                if (nextIndex !== null) {
                    const prefix = currentPrefix + chars.slice(startPos, wordPos).join('') + replaced;
                    res.push(...this.similarKeysRec(prefix, chars, wordPos + 1, nextIndex, replaces));
                }
            }

            const next = this.dic.followBytes(bStep, cur);
            if (next === null) return res;
            cur = next;
            wordPos += 1;
        }

        if (this.dic.followBytes(new Uint8Array([PAYLOAD_SEPARATOR]), cur) !== null) {
            res.unshift(currentPrefix + chars.slice(startPos).join(''));
        }
        return res;
    }
}

/** Слово‑DAWG pymorphy2: payload = одна запись `>HH` (paradigm_id, word_idx). */
export class WordsDawg extends RecordDawg {
    constructor(dic: DawgDictionary, guide: DawgGuide | null) {
        super(dic, guide);
    }
    static override load(bytes: Uint8Array): WordsDawg {
        const { dict, offset } = DawgDictionary.read(bytes, 0);
        const { guide } = DawgGuide.read(bytes, offset);
        return new WordsDawg(dict, guide);
    }
    /** Список (paradigm_id, word_idx) для слова, с учётом замен. */
    parsesFor(word: string, replaces: ReplaceMap): Array<{ word: string; parses: Array<[number, number]> }> {
        return this.similarItems(word, replaces).map((item) => ({
            word: item.key,
            parses: item.payloads.map((p) => {
                const r = Array.from({ length: p.length / 2 }, () => 0);
                for (let i = 0; i < r.length; i++) r[i] = (p[i * 2] << 8) | p[i * 2 + 1];
                return r as [number, number];
            }),
        }));
    }
}

/** Декодирует base64 (без Buffer — работает в браузере/Electron/Node). */
export function base64ToBytes(codes: ArrayLike<number>): Uint8Array {
    const out: number[] = [];
    let buffer = 0;
    let bits = 0;
    for (let i = 0; i < codes.length; i++) {
        const code = codes[i];
        if (code === BASE64_PADDING) break; // '='
        const v = BASE64_LOOKUP[code];
        if (v < 0) continue;
        buffer = (buffer << 6) | v;
        bits += 6;
        if (bits >= 8) {
            bits -= 8;
            out.push((buffer >> bits) & 0xff);
        }
    }
    return Uint8Array.from(out);
}
