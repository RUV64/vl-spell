/**
 * Загрузка морфологических данных (`data/morph`) в анализатор.
 *
 * Читает нативный словарь pymorphy2 через Obsidian adapter: `words.dawg`,
 * `paradigms.array` (бинарные) и JSON‑файлы. Возвращает `MorphAnalyzer`
 * или `null`, если данных нет.
 */
import { App } from 'obsidian';
import {
    createMorphAnalyzer,
    normalizeMeta,
    type MorphAnalyzer,
    type MorphologyData,
} from '../core/morphology';
import { MORPH_FILES as FILES } from './constants';
import { embeddedPrediction } from './embedded';

async function readBinary(app: App, path: string): Promise<Uint8Array> {
    const adapter = app.vault.adapter as unknown as {
        readBinary?: (p: string) => Promise<ArrayBuffer>;
        read: (p: string) => Promise<string>;
    };
    if (typeof adapter.readBinary === 'function') {
        return new Uint8Array(await adapter.readBinary(path));
    }
    return new TextEncoder().encode(await adapter.read(path));
}

/**
 * Загружает морфологию из каталога `morphDir` (например, `<plugin>/data/morph`).
 *
 * :returns: Анализатор или `null`, если ключевые файлы отсутствуют.
 */
export async function loadMorphology(app: App, morphDir: string): Promise<MorphAnalyzer | null> {
    try {
        if (!(await app.vault.adapter.exists(`${morphDir}/${FILES.words}`))) return null;

        const meta = normalizeMeta(JSON.parse(await app.vault.adapter.read(`${morphDir}/${FILES.meta}`)));
        const data: MorphologyData = {
            words: await readBinary(app, `${morphDir}/${FILES.words}`),
            paradigms: await readBinary(app, `${morphDir}/${FILES.paradigms}`),
            suffixes: JSON.parse(await app.vault.adapter.read(`${morphDir}/${FILES.suffixes}`)),
            gramtab: JSON.parse(await app.vault.adapter.read(`${morphDir}/${FILES.gramtab}`)),
            grammemes: JSON.parse(await app.vault.adapter.read(`${morphDir}/${FILES.grammemes}`)),
            meta,
        };
        const analyzer = createMorphAnalyzer(data);
        // Таблица предсказаний для неизвестных слов (если вшита в сборку).
        try {
            analyzer.predictionTable = embeddedPrediction();
        } catch (e) {
            console.error('[Spellchecker] Не удалось загрузить таблицу предсказаний', e);
        }
        return analyzer;
    } catch (e) {
        console.error('[Spellchecker] Не удалось загрузить морфологию', e);
        return null;
    }
}
