/**
 * Модуль записи словарей и правил автозамены.
 *
 * .. module:: storage.writer
 *    :synopsis: Сохранение данных спеллчекера в JSON-файлы через Obsidian Adapter.
 *
 * Сериализация — чистые функции в :mod:`storage.parse`.
 */
import { App } from 'obsidian';
import { normalizeForLookup } from '../core/tokenizer';
import { AutoReplacement } from '../types';
import { parseWordList, serializeAutoReplacements, serializeWordList } from './parse';

/**
 * Добавляет слово в JSON-файл словаря, если его там ещё нет.
 *
 * ``targetSet`` обновляется **всегда** (даже если слово уже было в файле),
 * чтобы устранить рассинхронизацию при ручном редактировании.
 */
export async function appendToFile(
    app: App,
    filePath: string,
    word: string,
    targetSet: Set<string>,
): Promise<void> {
    const lower = normalizeForLookup(word.toLowerCase());
    if (!lower) return;

    const exists = await app.vault.adapter.exists(filePath);
    let words: string[] = [];

    if (exists) {
        try {
            words = parseWordList(await app.vault.adapter.read(filePath));
        } catch {
            words = [];
        }
    }

    if (!words.includes(lower)) {
        words.push(lower);
        await app.vault.adapter.write(filePath, serializeWordList(words));
    }

    targetSet.add(lower);
}

/** Сохраняет массив правил автозамены в JSON-файл (перезапись целиком). */
export async function saveAutoReplacements(
    app: App,
    filePath: string,
    replacements: AutoReplacement[],
): Promise<void> {
    await app.vault.adapter.write(filePath, serializeAutoReplacements(replacements));
}
