#!/usr/bin/env node
/**
 * Сборка компактного ассета фамилий для релиза.
 *
 * Берёт `data/surnames.txt` (см. `scripts/fetch-surnames.mjs`), вычитает формы,
 * которые уже принимает словарь Hunspell или морфология OpenCorpora, и пишет
 * `assets/surnames.txt.gz` (gzip‑9, `mtime: 0`).
 *
 * Формат — **front‑coding** по отсортированному списку (максимальное сжатие):
 * каждая строка = ``символ(длина общего префикса с предыдущим словом + 32)`` +
 * ``суффикс``; строки разделены ``\n``. Читает :class:`core.surnames.SurnameIndex`.
 *
 * Логику проверки берём из самого ядра: временная точка входа (stdin) бандлится
 * esbuild и исполняется в Node.
 *
 * Запуск:
 *   node scripts/fetch-surnames.mjs && node scripts/build-surnames.mjs
 *   pnpm run surnames:fetch && pnpm run surnames:build
 */
import esbuild from 'esbuild';
import { existsSync, mkdirSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const entry = `
import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import { join } from 'path';
import { gzipSync } from 'fflate';
import { createMorphAnalyzer, type MorphologyData } from ${JSON.stringify(join(root, 'src/core/morphology'))};
import { embeddedDictionary } from ${JSON.stringify(join(root, 'src/storage/embedded'))};
import { HunspellDictionary } from ${JSON.stringify(join(root, 'src/core/hunspell'))};
import { SpellcheckerCore } from ${JSON.stringify(join(root, 'src/core/spellchecker-core'))};

const root = ${JSON.stringify(root)};
const morphDir = join(root, 'data', 'morph');
const data: MorphologyData = {
    words: new Uint8Array(readFileSync(join(morphDir, 'words.dawg'))),
    paradigms: new Uint8Array(readFileSync(join(morphDir, 'paradigms.array'))),
    suffixes: JSON.parse(readFileSync(join(morphDir, 'suffixes.json'), 'utf8')),
    gramtab: JSON.parse(readFileSync(join(morphDir, 'gramtab-opencorpora-int.json'), 'utf8')),
    grammemes: JSON.parse(readFileSync(join(morphDir, 'grammemes.json'), 'utf8')),
    meta: JSON.parse(readFileSync(join(morphDir, 'meta.json'), 'utf8')),
};
const { aff, dic } = embeddedDictionary();
const core = new SpellcheckerCore(true, false, false, false);
core.dictionary = HunspellDictionary.fromContent({ aff, dic });
core.dictionaryLoaded = true;
core.morphology = createMorphAnalyzer(data);

const input = readFileSync(join(root, 'data', 'surnames.txt'), 'utf8');
const unknown = [];
const seen = new Set();
for (const line of input.split('\\n')) {
    const w = line.trim();
    if (!w || seen.has(w)) continue;
    seen.add(w);
    if (!core.isWordValid(w)) unknown.push(w);
}
// Front-coding: отсортированный список → «префикс + суффикс».
let encoded = '';
let prev = '';
for (const w of unknown) {
    let i = 0;
    const m = Math.min(prev.length, w.length);
    while (i < m && prev[i] === w[i]) i++;
    const prefix = Math.min(i, 220);
    encoded += String.fromCharCode(prefix + 32) + w.slice(prefix) + '\\n';
    prev = w;
}
const gz = gzipSync(new TextEncoder().encode(encoded), { level: 9, mtime: 0 });
mkdirSync(join(root, 'assets'), { recursive: true });
writeFileSync(join(root, 'assets', 'surnames.txt.gz'), gz);
console.log('[surnames] unknown=' + unknown.length + ' → assets/surnames.txt.gz (' + (gz.length / 1024).toFixed(0) + ' KiB)');
`;

async function main() {
    if (!existsSync(join(root, 'data', 'surnames.txt'))) {
        console.error('[surnames] Нет data/surnames.txt — выполните: pnpm run surnames:fetch');
        process.exit(1);
    }
    if (!existsSync(join(root, 'data', 'morph', 'words.dawg'))) {
        console.error('[surnames] Нет data/morph — выполните: pnpm run morph:fetch');
        process.exit(1);
    }

    const result = await esbuild.build({
        stdin: { contents: entry, loader: 'ts', resolveDir: root },
        bundle: true,
        write: false,
        platform: 'node',
        format: 'esm',
        loader: { '.gz': 'binary' },
        logLevel: 'warning',
    });
    const text = result.outputFiles[0].text;
    const tmp = join(root, '.tmp', 'surnames-build.mjs');
    mkdirSync(join(root, '.tmp'), { recursive: true });
    writeFileSync(tmp, text);
    await import(pathToFileURL(tmp).href);
}

main().catch((e) => { console.error(e); process.exit(1); });
