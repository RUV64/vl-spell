/**
 * Чистые функции разбора/сериализации файлов данных спеллчекера.
 *
 * Без Obsidian — используются загрузчиком (`loader`) и писателем (`writer`),
 * тестируются напрямую.
 */
import type { AutoReplacement } from '../types';
import { normalizeForLookup } from '../core/tokenizer';

/** Разбирает JSON‑массив строк в нормализованный список слов. */
export function parseWordList(raw: string): string[] {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: string[] = [];
    for (const item of parsed) {
        if (typeof item !== 'string') continue;
        const normalized = normalizeForLookup(item.trim().toLowerCase());
        if (normalized.length > 0) out.push(normalized);
    }
    return out;
}

/** Разбирает JSON‑массив правил автозамены. */
export function parseAutoReplacements(raw: string): AutoReplacement[] {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: AutoReplacement[] = [];
    for (const item of parsed) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as Record<string, unknown>;
        const pattern = typeof rec.pattern === 'string' ? rec.pattern.trim() : '';
        const replacement = typeof rec.replacement === 'string' ? rec.replacement.trim() : '';
        if (pattern && replacement) out.push({ pattern, replacement });
    }
    return out;
}

/** Сериализует список слов (компактно). */
export function serializeWordList(words: Iterable<string>): string {
    return JSON.stringify([...words], null, 0);
}

/** Сериализует правила автозамены. */
export function serializeAutoReplacements(replacements: AutoReplacement[]): string {
    const payload = replacements.map((r) => ({ pattern: r.pattern, replacement: r.replacement }));
    return JSON.stringify(payload, null, 2) + '\n';
}
