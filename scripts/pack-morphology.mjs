#!/usr/bin/env node
/**
 * Упаковка морфологии (`data/morph`) в один архив `release/morph.zip`.
 *
 * Архив публикуется как отдельный ассет релиза GitHub и скачивается плагином
 * «по запросу» (в настройках), после чего распаковывается через `fflate`.
 *
 * Запуск:
 *   pnpm run morph:pack
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { zipSync } from 'fflate';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const morphDir = join(root, 'data', 'morph');
const out = join(root, 'release', 'morph.zip');

/** Runtime-файлы + метаданные/лицензия (для атрибуции OpenCorpora CC BY-SA). */
const FILES = [
	'words.dawg',
	'paradigms.array',
	'suffixes.json',
	'gramtab-opencorpora-int.json',
	'grammemes.json',
	'meta.json',
	'manifest.json',
	'LICENSE',
];

const missing = FILES.filter((name) => !existsSync(join(morphDir, name)));
if (missing.length > 0) {
	console.error(`[morph:pack] нет файлов: ${missing.join(', ')}`);
	console.error('[morph:pack] Сначала выполните: pnpm run morph:fetch');
	process.exit(1);
}

const entries = {};
for (const name of FILES) {
	entries[name] = new Uint8Array(readFileSync(join(morphDir, name)));
}

mkdirSync(join(root, 'release'), { recursive: true });
const zip = zipSync(entries, { level: 9 });
writeFileSync(out, zip);
console.log(`[morph:pack] ${out} (${(zip.length / 1048576).toFixed(2)} MiB)`);
