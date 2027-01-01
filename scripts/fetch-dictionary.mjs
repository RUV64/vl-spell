#!/usr/bin/env node
/**
 * Загрузка словарей Hunspell для русского и английского языков.
 *
 * Кладёт `data/ru_RU.aff` + `data/ru_RU.dic` и `data/en_US.aff` + `data/en_US.dic`
 * (UTF-8) из открытого репозитория словарей LibreOffice (лицензию см. в его
 * репозитории). Словари в git не хранятся и публикуются/кладутся локально этим
 * скриптом; в `main.js` они вшиваются сжатыми (`pnpm run embed`).
 *
 * Английский словарь нужен, чтобы слова в латинице не считались ошибкой
 * раскладки клавиатуры.
 *
 * Запуск:
 *   pnpm run fetch:dictionary
 *   node scripts/fetch-dictionary.mjs [<базовый-url для ru_RU>]
 */
import { writeFileSync, mkdirSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'data');

const DEFAULT_BASE = 'https://raw.githubusercontent.com/LibreOffice/dictionaries/master';

/** Наборы словарей: язык → базовый URL → файлы. */
const SOURCES = [
    {
        base: process.argv[2] || `${DEFAULT_BASE}/ru_RU`,
        files: ['ru_RU.aff', 'ru_RU.dic'],
    },
    {
        base: `${DEFAULT_BASE}/en`,
        files: ['en_US.aff', 'en_US.dic'],
    },
];

mkdirSync(outDir, { recursive: true });

for (const { base, files } of SOURCES) {
    for (const name of files) {
        const url = `${base}/${name}`;
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status} для ${url}`);
        const text = await res.text();
        writeFileSync(join(outDir, name), text, 'utf8');
        console.log(`[dict] ${name} → data/${name} (${(text.length / 1024).toFixed(0)} KiB)`);
    }
}

console.log('[dict] Готово. Перезапустите плагин в Obsidian.');
