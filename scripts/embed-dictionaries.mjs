#!/usr/bin/env node
/**
 * Вшивание словаря Hunspell (`data/ru_RU.aff`, `data/ru_RU.dic`) в сборку.
 *
 * Каждый файл сжимается gzip (level 9) в `assets/*.gz`, которые esbuild
 * подключает в `main.js` бинарным загрузчиком. Так словарь распространяется
 * вместе с плагином, а не отдельным файлом данных (требование каталога Obsidian).
 *
 * Запуск:
 *   node scripts/embed-dictionaries.mjs
 *   pnpm run embed
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { gzipSync } from 'fflate';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const assetsDir = join(root, 'assets');

/** Пары «исходный файл в data/» → «сжатый в assets/». */
const FILES = [
	['ru_RU.aff', 'ru_RU.aff.gz'],
	['ru_RU.dic', 'ru_RU.dic.gz'],
];

/** Сжимает словарь из `data/` в `assets/*.gz`. */
export function embedDictionaries() {
	const missing = FILES
		.map(([src]) => join(root, 'data', src))
		.filter((path) => !existsSync(path));
	if (missing.length > 0) {
		console.error(`[embed] Нет файлов словаря: ${missing.join(', ')}`);
		console.error('[embed] Сначала выполните: pnpm run fetch:dictionary');
		process.exit(1);
	}

	mkdirSync(assetsDir, { recursive: true });
	for (const [src, out] of FILES) {
		const gz = gzipSync(new Uint8Array(readFileSync(join(root, 'data', src))), { level: 9 });
		writeFileSync(join(assetsDir, out), gz);
		console.log(`[embed] ${src} → assets/${out} (${(gz.length / 1024).toFixed(0)} KiB)`);
	}
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	embedDictionaries();
}
