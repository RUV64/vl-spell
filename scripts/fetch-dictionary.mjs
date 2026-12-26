#!/usr/bin/env node
/**
 * Загрузка основного словаря Hunspell для русского языка.
 *
 * Кладёт `data/ru_RU.aff` и `data/ru_RU.dic` (UTF-8) из открытого репозитория
 * словарей LibreOffice (лицензия словаря — см. его репозиторий). Словарь в git
 * не хранится и публикуется/кладётся локально этим скриптом.
 *
 * Запуск:
 *   pnpm run fetch:dictionary
 *   node scripts/fetch-dictionary.mjs [<базовый-url>]
 */
import { writeFileSync, mkdirSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const base = process.argv[2] ||
    'https://raw.githubusercontent.com/LibreOffice/dictionaries/master/ru_RU';
const outDir = join(root, 'data');

const FILES = ['ru_RU.aff', 'ru_RU.dic'];

mkdirSync(outDir, { recursive: true });

for (const name of FILES) {
    const url = `${base}/${name}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status} для ${url}`);
    const text = await res.text();
    writeFileSync(join(outDir, name), text, 'utf8');
    console.log(`[dict] ${name} → data/${name} (${(text.length / 1024).toFixed(0)} KiB)`);
}

console.log('[dict] Готово. Перезапустите плагин в Obsidian.');
