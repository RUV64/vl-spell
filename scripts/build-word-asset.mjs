#!/usr/bin/env node
/**
 * Общий сборщик компактного ассета слов для релиза.
 *
 * Берёт текстовый список (по слову в строке), вычитает формы, которые уже
 * принимает словарь Hunspell, английский словарь, морфология OpenCorpora или
 * уже вшитый словарь фамилий, и пишет отсортированный ассет **front-coding +
 * gzip‑9** (`mtime: 0` для детерминированной сборки).
 *
 * Логика проверки берётся из ядра: временная точка входа бандлится esbuild и
 * исполняется в Node.
 */
import esbuild from 'esbuild';
import { existsSync, mkdirSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * @param {{ source: string, out: string, label: string, loadSurnames?: boolean }} opts
 *   `source` и `out` — пути относительно корня проекта; `loadSurnames` — вычитать
 *   ли уже вшитые фамилии (нельзя при сборке самого словаря фамилий).
 */
export async function buildWordAsset({ source, out, label, loadSurnames = false }) {
    const sourcePath = join(root, source);
    if (!existsSync(sourcePath)) {
        console.error(`[${label}] Нет ${source} — сначала подготовьте список.`);
        process.exit(1);
    }
    if (!existsSync(join(root, 'data', 'morph', 'words.dawg'))) {
        console.error(`[${label}] Нет data/morph — выполните: pnpm run morph:fetch`);
        process.exit(1);
    }

    const entry = `
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'fs';
import { join } from 'path';
import { gunzipSync, strFromU8, gzipSync } from 'fflate';
import { createMorphAnalyzer, type MorphologyData } from ${JSON.stringify(join(root, 'src/core/morphology'))};
import { WordIndex } from ${JSON.stringify(join(root, 'src/core/word-index'))};
import { HunspellDictionary } from ${JSON.stringify(join(root, 'src/core/hunspell'))};
import { SpellcheckerCore } from ${JSON.stringify(join(root, 'src/core/spellchecker-core'))};

const root = ${JSON.stringify(root)};
const dataDir = join(root, 'data');
const morphDir = join(dataDir, 'morph');
const data: MorphologyData = {
    words: new Uint8Array(readFileSync(join(morphDir, 'words.dawg'))),
    paradigms: new Uint8Array(readFileSync(join(morphDir, 'paradigms.array'))),
    suffixes: JSON.parse(readFileSync(join(morphDir, 'suffixes.json'), 'utf8')),
    gramtab: JSON.parse(readFileSync(join(morphDir, 'gramtab-opencorpora-int.json'), 'utf8')),
    grammemes: JSON.parse(readFileSync(join(morphDir, 'grammemes.json'), 'utf8')),
    meta: JSON.parse(readFileSync(join(morphDir, 'meta.json'), 'utf8')),
};
const core = new SpellcheckerCore(true, false, false, false);
core.dictionary = HunspellDictionary.fromContent({
    aff: readFileSync(join(dataDir, 'ru_RU.aff'), 'utf8'),
    dic: readFileSync(join(dataDir, 'ru_RU.dic'), 'utf8'),
});
core.dictionaryLoaded = true;
core.englishDictionary = HunspellDictionary.fromContent({
    aff: readFileSync(join(dataDir, 'en_US.aff'), 'utf8'),
    dic: readFileSync(join(dataDir, 'en_US.dic'), 'utf8'),
});
core.morphology = createMorphAnalyzer(data);
${loadSurnames ? `const surnamesPath = join(root, 'assets', 'surnames.txt.gz');
if (existsSync(surnamesPath)) {
    core.surnames = WordIndex.fromFrontCoded(strFromU8(gunzipSync(new Uint8Array(readFileSync(surnamesPath)))));
}` : '/* фамилии не вычитаем (собираем сам словарь фамилий) */'}

const input = readFileSync(${JSON.stringify(sourcePath)}, 'utf8');
const unknown = [];
const seen = new Set();
for (const line of input.split('\\n')) {
    const w = line.trim().toLowerCase();
    if (w.length < 2 || !/^[а-яё-]+$/.test(w) || seen.has(w)) continue;
    seen.add(w);
    if (!core.isWordValid(w)) unknown.push(w);
}
unknown.sort();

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
writeFileSync(join(root, ${JSON.stringify(out)}), gz);
console.log('[${label}] unknown=' + unknown.length + ' → ${out} (' + (gz.length / 1024).toFixed(0) + ' KiB)');
`;

    const result = await esbuild.build({
        stdin: { contents: entry, loader: 'ts', resolveDir: root },
        bundle: true,
        write: false,
        platform: 'node',
        format: 'esm',
        loader: { '.gz': 'binary' },
        logLevel: 'warning',
    });
    const tmp = join(root, '.tmp', `build-${label}.mjs`);
    mkdirSync(join(root, '.tmp'), { recursive: true });
    writeFileSync(tmp, result.outputFiles[0].text);
    await import(pathToFileURL(tmp).href);
}
