#!/usr/bin/env node
/**
 * Подготовка частотного списка русского языка для ранжирования подсказок.
 *
 * Источник: `hermitdave/FrequencyWords` → `content/2018/ru/ru_50k.txt`
 * (лицензия контента **CC BY-SA 4.0**, на основе субтитров OpenSubtitles).
 * Оставляем только кириллические слова (без счётчиков), top-N в порядке
 * убывания частоты, сжимаем gzip в `assets/ru_freq.txt.gz` (версионируется в git;
 * сборка читает готовый ассет, сеть на сборке не нужна).
 *
 * Чем больше список, тем точнее ранжирование подсказок: редкие слова получают
 * заметный штраф, частотные — нулевой. Источник содержит до 50k строк.
 *
 * Запуск:
 *   node scripts/fetch-frequency.mjs
 */
import { mkdirSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { gzipSync } from 'fflate';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = 'https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2018/ru/ru_50k.txt';
const TOP = 50000;

/** Скачивает и сохраняет `assets/ru_freq.txt.gz`. */
export async function fetchFrequency() {
	const response = await fetch(SOURCE);
	if (!response.ok) throw new Error(`HTTP ${response.status} для ${SOURCE}`);
	const text = await response.text();

	const words = [];
	const seen = new Set();
	for (const line of text.split('\n')) {
		const word = line.split(' ')[0].trim().toLowerCase();
		if (word.length < 2 || seen.has(word)) continue;
		if (!/^[а-яё-]+$/.test(word)) continue;
		seen.add(word);
		words.push(word);
		if (words.length >= TOP) break;
	}

	const gz = gzipSync(new TextEncoder().encode(words.join('\n') + '\n'), { level: 9, mtime: 0 });
	mkdirSync(join(root, 'assets'), { recursive: true });
	writeFileSync(join(root, 'assets', 'ru_freq.txt.gz'), gz);
	console.log(`[freq] ${words.length} слов → assets/ru_freq.txt.gz (${(gz.length / 1024).toFixed(0)} KiB)`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	fetchFrequency().catch((e) => { console.error(e); process.exit(1); });
}
