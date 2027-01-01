/**
 * Чистые функции разбора/сериализации данных спеллчекера.
 *
 * Без Obsidian — используются при загрузке `data.json` (`main`) и в тестах.
 *
 * `normalize*` принимают уже разобранное значение (из `data.json`),
 * `parse*` — строку JSON (совместимость со старым форматом файлов).
 */
import type { AutoReplacement, PersistedCollections, UserDictionaryEntry } from '../types';
import { normalizeForLookup } from '../core/tokenizer';

/** Нормализует слово: снимает невидимые символы, приводит к нижнему регистру. */
function normalizeWord(value: string): string {
    return normalizeForLookup(value.trim().toLowerCase());
}

/** Приводит значение к списку нормализованных слов. */
export function normalizeWordList(value: unknown): string[] {
    if (!Array.isArray(value)) return [];
    const out: string[] = [];
    for (const item of value) {
        if (typeof item !== 'string') continue;
        const normalized = normalizeWord(item);
        if (normalized.length > 0) out.push(normalized);
    }
    return out;
}

/** Разбирает одну запись пользовательского словаря (строка или объект). */
function normalizeUserEntry(item: unknown): UserDictionaryEntry | null {
    if (typeof item === 'string') {
        const word = normalizeWord(item);
        return word ? { word } : null;
    }
    if (!item || typeof item !== 'object') return null;
    const rec = item as Record<string, unknown>;
    const word = typeof rec.word === 'string' ? normalizeWord(rec.word) : '';
    if (!word) return null;
    const lemma = typeof rec.lemma === 'string' ? normalizeWord(rec.lemma) : '';
    if (!lemma) return { word };
    const tag = typeof rec.tag === 'string' ? rec.tag.trim() : '';
    return { word, lemma, ...(tag ? { tag } : {}) };
}

/**
 * Приводит значение к пользовательскому словарю.
 *
 * Поддерживает два вида записей: строку («как есть») и объект
 * ``{word, lemma, tag}`` (основа + характеристики).
 */
export function normalizeUserDictionary(value: unknown): UserDictionaryEntry[] {
    if (!Array.isArray(value)) return [];
    const out: UserDictionaryEntry[] = [];
    for (const item of value) {
        const entry = normalizeUserEntry(item);
        if (entry) out.push(entry);
    }
    return out;
}

/** Приводит значение к списку правил автозамены. */
export function normalizeAutoReplacements(value: unknown): AutoReplacement[] {
    if (!Array.isArray(value)) return [];
    const out: AutoReplacement[] = [];
    for (const item of value) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as Record<string, unknown>;
        const pattern = typeof rec.pattern === 'string' ? rec.pattern.trim() : '';
        const replacement = typeof rec.replacement === 'string' ? rec.replacement.trim() : '';
        if (pattern && replacement) out.push({ pattern, replacement });
    }
    return out;
}

/**
 * Объединяет пользовательские коллекции (импорт): при конфликте побеждает
 * базовая (уже установленная) запись. Дедупликация — по слову+основе,
 * слову и шаблону автозамены соответственно.
 */
export function mergeCollections(
    base: PersistedCollections,
    incoming: PersistedCollections,
): PersistedCollections {
    const entryKey = (e: UserDictionaryEntry): string =>
        `${e.word}\u0000${(e.lemma ?? '').toLowerCase()}`;

    const entrySeen = new Set(base.userDictionary.map(entryKey));
    const userDictionary = [...base.userDictionary];
    for (const entry of incoming.userDictionary) {
        const key = entryKey(entry);
        if (entrySeen.has(key)) continue;
        entrySeen.add(key);
        userDictionary.push(entry);
    }

    const wordSeen = new Set(base.ignoredWords.map((w) => w.toLowerCase()));
    const ignoredWords = [...base.ignoredWords];
    for (const word of incoming.ignoredWords) {
        const key = word.toLowerCase();
        if (wordSeen.has(key)) continue;
        wordSeen.add(key);
        ignoredWords.push(word);
    }

    const patternSeen = new Set(base.autoReplacements.map((r) => r.pattern.toLowerCase()));
    const autoReplacements = [...base.autoReplacements];
    for (const rule of incoming.autoReplacements) {
        const key = rule.pattern.toLowerCase();
        if (patternSeen.has(key)) continue;
        patternSeen.add(key);
        autoReplacements.push(rule);
    }

    return { userDictionary, ignoredWords, autoReplacements };
}

// ─── Совместимость: разбор строк JSON (старый формат отдельных файлов) ───

/** Разбирает JSON‑массив строк в список слов. */
export function parseWordList(raw: string): string[] {
    return normalizeWordList(JSON.parse(raw));
}

/** Разбирает JSON‑файл пользовательского словаря. */
export function parseUserDictionary(raw: string): UserDictionaryEntry[] {
    return normalizeUserDictionary(JSON.parse(raw));
}

/** Разбирает JSON‑массив правил автозамены. */
export function parseAutoReplacements(raw: string): AutoReplacement[] {
    return normalizeAutoReplacements(JSON.parse(raw));
}

// ─── Сериализация (для тестов и отладки) ───

/** Сериализует список слов (компактно). */
export function serializeWordList(words: Iterable<string>): string {
    return JSON.stringify([...words], null, 0);
}

/** Сериализует пользовательский словарь (строки — «как есть», объекты — основа+характеристики). */
export function serializeUserDictionary(entries: UserDictionaryEntry[]): string {
    const payload = entries.map((entry) =>
        entry.lemma ? { word: entry.word, lemma: entry.lemma, tag: entry.tag ?? '' } : entry.word,
    );
    return JSON.stringify(payload, null, 2) + '\n';
}

/** Сериализует правила автозамены. */
export function serializeAutoReplacements(replacements: AutoReplacement[]): string {
    const payload = replacements.map((r) => ({ pattern: r.pattern, replacement: r.replacement }));
    return JSON.stringify(payload, null, 2) + '\n';
}
