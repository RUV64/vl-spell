#!/usr/bin/env node
/**
 * Загрузка списка русских фамилий (во всех падежах).
 *
 * Источник: `danakt/russian-words` → `russian_surnames.txt`
 * (**MIT**, © Danakt Frost; кодировка windows-1251). Файл нормализуется
 * (нижний регистр, только кириллица), дедуплицируется и сортируется в
 * `data/surnames.txt` (utf8). В git не хранится.
 *
 * Готовый сжатый ассет собирает `scripts/build-surnames.mjs`
 * (`pnpm run surnames:build`): он вычитает слова, уже известные словарю и
 * морфологии, и пишет `assets/surnames.txt.gz` (gzip‑9).
 *
 * Запуск:
 *   pnpm run surnames:fetch
 */
import { writeFileSync, mkdirSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = 'https://raw.githubusercontent.com/danakt/russian-words/master/russian_surnames.txt';

/** Скачивает и нормализует список фамилий → `data/surnames.txt`. */
export async function fetchSurnames() {
    const res = await fetch(SOURCE);
    if (!res.ok) throw new Error(`HTTP ${res.status} для ${SOURCE}`);
    const buffer = new Uint8Array(await res.arrayBuffer());
    const text = new TextDecoder('windows-1251').decode(buffer);

    const seen = new Set();
    for (const line of text.split('\n')) {
        const word = line.trim().toLowerCase();
        if (word.length < 2 || !/^[а-яё-]+$/.test(word)) continue;
        seen.add(word);
    }
    const words = [...seen].sort();
    mkdirSync(join(root, 'data'), { recursive: true });
    writeFileSync(join(root, 'data', 'surnames.txt'), words.join('\n') + '\n', 'utf8');
    console.log(`[surnames] ${words.length} форм → data/surnames.txt`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    fetchSurnames().catch((e) => { console.error(e); process.exit(1); });
}
