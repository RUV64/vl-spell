#!/usr/bin/env node
/**
 * Сборка таблицы предсказаний для неизвестных слов (алгоритм pymorphy2).
 *
 * Перебирает все формы `data/morph/words.dawg`, для каждого окончания длиной
 * 1..5 накапливает частоты (окончание → (paradigm_id, idx)) и пишет компактный
 * ассет `assets/prediction.bin.gz` (gzip‑9). Пороги как в pymorphy2:
 * min_ending_freq = 2, min_paradigm_popularity = 3.
 *
 * Формат (до gzip): `[uint32 keysLen][front-coded ключи][записи]`.
 *   • ключи — отсортированные окончания: `символ(общий префикс+32) + суффикс`,
 *     разделитель `\n` (front-coding, как в словаре фамилий);
 *   • записи — по порядку ключей: `uint8 N`, затем `N × [uint16 count,
 *     uint16 para_id, uint16 idx]` (big-endian).
 *
 * Логика чтения DAWG берётся из ядра (бандл esbuild).
 *
 * Запуск: pnpm run prediction:build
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
import { WordsDawg } from ${JSON.stringify(join(root, 'src/core/morphology/dawg'))};

const root = ${JSON.stringify(root)};
const dawg = WordsDawg.load(new Uint8Array(readFileSync(join(root, 'data', 'morph', 'words.dawg'))));

const MAX_SUFFIX = 5;
const MIN_ENDING_FREQ = 2;
const MIN_PARADIGM_POPULARITY = 3;
const MIN_SUFFIX_TOTAL = 3;
const MAX_PER_SUFFIX = 6;

const acc = new Map();
const t = Date.now();
let records = 0;
for (const { word, payload } of dawg.iterateRecords()) {
    if (payload.length < 4) continue;
    records++;
    const para = (payload[0] << 8) | payload[1];
    const idx = (payload[2] << 8) | payload[3];
    const w = word.toLowerCase();
    const key = para * 100000 + idx;
    for (let L = 1; L <= MAX_SUFFIX && L <= w.length; L++) {
        const suf = w.slice(w.length - L);
        let m = acc.get(suf);
        if (!m) { m = new Map(); acc.set(suf, m); }
        m.set(key, (m.get(key) || 0) + 1);
    }
}
console.log('[prediction] records=' + records + ' in ' + (Date.now() - t) + 'ms');

const paraTotal = new Map();
for (const m of acc.values()) {
    for (const [key, cnt] of m) {
        const para = Math.floor(key / 100000);
        paraTotal.set(para, (paraTotal.get(para) || 0) + cnt);
    }
}

const suffixes = [...acc.keys()].sort();
const enc = new TextEncoder();
const keyChunks = [];
const recChunks = [];
let totalRecords = 0;
let prev = '';
for (const suf of suffixes) {
    const m = acc.get(suf);
    const arr = [];
    let total = 0;
    for (const [key, cnt] of m) {
        if (cnt < MIN_ENDING_FREQ) continue;
        const para = Math.floor(key / 100000);
        if ((paraTotal.get(para) || 0) < MIN_PARADIGM_POPULARITY) continue;
        if (cnt > 65535) continue;
        arr.push([cnt, para, key % 100000]);
        total += cnt;
    }
    if (total < MIN_SUFFIX_TOTAL) continue;
    arr.sort((a, b) => b[0] - a[0]);
    const top = arr.slice(0, MAX_PER_SUFFIX);

    let p = 0;
    const mlen = Math.min(prev.length, suf.length);
    while (p < mlen && prev[p] === suf[p]) p++;
    if (p > 220) p = 220;
    keyChunks.push(String.fromCharCode(p + 32), suf.slice(p), '\\n');
    prev = suf;

    const buf = new Uint8Array(1 + top.length * 6);
    buf[0] = top.length;
    for (let i = 0; i < top.length; i++) {
        const [c, pa, ix] = top[i];
        buf[1 + i * 6] = c >> 8; buf[2 + i * 6] = c & 0xff;
        buf[3 + i * 6] = pa >> 8; buf[4 + i * 6] = pa & 0xff;
        buf[5 + i * 6] = ix >> 8; buf[6 + i * 6] = ix & 0xff;
    }
    recChunks.push(buf);
    totalRecords += top.length;
}

const keysBytes = enc.encode(keyChunks.join(''));
const header = new Uint8Array(4);
const keysLen = keysBytes.length;
header[0] = keysLen >>> 24; header[1] = (keysLen >>> 16) & 0xff; header[2] = (keysLen >>> 8) & 0xff; header[3] = keysLen & 0xff;
const total = 4 + keysLen + recChunks.reduce((s, b) => s + b.length, 0);
const out = new Uint8Array(total);
out.set(header, 0);
out.set(keysBytes, 4);
let off = 4 + keysLen;
for (const b of recChunks) { out.set(b, off); off += b.length; }

const gz = gzipSync(out, { level: 9, mtime: 0 });
mkdirSync(join(root, 'assets'), { recursive: true });
writeFileSync(join(root, 'assets', 'prediction.bin.gz'), gz);
console.log('[prediction] records=' + totalRecords + ' → assets/prediction.bin.gz (' + (gz.length / 1024).toFixed(0) + ' KiB)');
`;

if (!existsSync(join(root, 'data', 'morph', 'words.dawg'))) {
    console.error('[prediction] Нет data/morph — выполните: pnpm run morph:fetch');
    process.exit(1);
}

const result = await esbuild.build({
    stdin: { contents: entry, loader: 'ts', resolveDir: root },
    bundle: true,
    write: false,
    platform: 'node',
    format: 'esm',
    logLevel: 'warning',
});
mkdirSync(join(root, '.tmp'), { recursive: true });
const tmp = join(root, '.tmp', 'build-prediction.mjs');
writeFileSync(tmp, result.outputFiles[0].text);
await import(pathToFileURL(tmp).href);
