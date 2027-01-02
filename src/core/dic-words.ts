/**
 * Разбор простых словарных файлов (`.dic` / `.txt`) в список слов.
 *
 * Формат — по строке на слово; поддерживаются:
 *
 * * Hunspell-заголовок со счётчиком слов (первая строка — число) — пропускается;
 * * флаги после ``/`` (``слово/XYZ``) — отбрасываются;
 * * произвольные пробелы/пустые строки и строки ``#`` — пропускаются.
 *
 * Чистая функция без Obsidian API.
 */

/** Регулярка «допустимого слова» (кириллица/латиница/дефис). */
const WORD = /^[а-яёa-z-]{2,}$/i;

/** Разбирает содержимое файла словаря в уникальные слова (нижний регистр). */
export function parseDicWords(content: string): string[] {
    const out: string[] = [];
    const seen = new Set<string>();
    let first = true;
    for (const rawLine of content.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith('#')) { first = false; continue; }
        // Заголовок Hunspell: первая строка — только число.
        if (first && /^\d+$/.test(line)) { first = false; continue; }
        first = false;

        const word = line.split('/')[0].split(/\s+/)[0].trim().toLowerCase();
        if (!WORD.test(word) || seen.has(word)) continue;
        seen.add(word);
        out.push(word);
    }
    return out;
}
