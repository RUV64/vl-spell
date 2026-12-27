#!/usr/bin/env node
/**
 * Загрузка словарных данных морфологии в `data/morph/`.
 *
 * Источник — пакет `mawo-pymorphy3` (MIT; словари OpenCorpora 2025, CC BY-SA 3.0).
 * Скачивает колёсный пакет (wheel) с PyPI, распаковывает нужные файлы
 * `dicts_ru/*` и пишет `manifest.json` с sha256 каждого файла.
 *
 * Формат — нативный pymorphy2 (самый компактный, ~13 МБ):
 *   • words.dawg                     — RecordDAWG(">HH"): слово → [(paradigm_id, word_idx)]
 *   • paradigms.array                — <H count, затем на парадигму <H len + len×3 uint16
 *                                      (suffix_id[], tag_id[], prefix_id[])
 *   • prediction-suffixes-{0,1,2}.dawg — RecordDAWG(">HH") для неизвестных слов
 *   • suffixes.json, gramtab-opencorpora-int.json, grammemes.json, meta.json
 *
 * Запуск:
 *   pnpm run morph:fetch            # скачать и распаковать
 *   node scripts/fetch-morphology.mjs --force
 */
import { mkdirSync, writeFileSync, existsSync } from 'fs';
import { createHash } from 'crypto';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { unzipSync } from 'fflate';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'data', 'morph');
const force = process.argv.includes('--force');

const PKG = 'mawo-pymorphy3';
const VERSION = process.env.MORPH_VERSION || '1.0.4';
const DICTS_PREFIX = `${PKG.replace(/-/g, '_')}/dicts_ru/`;
const FILES = [
    'words.dawg',
    'paradigms.array',
    'suffixes.json',
    'gramtab-opencorpora-int.json',
    'grammemes.json',
    'meta.json',
];

/** Скачивает wheel с PyPI (URL берётся из JSON API). */
async function fetchWheel() {
    const meta = await (await fetch(`https://pypi.org/pypi/${PKG}/${VERSION}/json`)).json();
    const url = meta.urls.find((u) => u.filename.endsWith('.whl'))?.url;
    if (!url) throw new Error(`Не найден wheel ${PKG}==${VERSION}`);
    console.log(`[morph] wheel: ${url}`);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status} для ${url}`);
    return Buffer.from(await res.arrayBuffer());
}

function sha256(buf) {
    return createHash('sha256').update(buf).digest('hex');
}

async function main() {
    // Sentinel — бинарный словарь (не версионируется). `manifest.json` в git,
    // поэтому он не годится как признак «данные уже скачаны».
    if (!force && existsSync(join(outDir, 'words.dawg'))) {
        console.log('[morph] data/morph уже заполнен (words.dawg есть). Используйте --force.');
        return;
    }

    const wheel = await fetchWheel();
    const entries = unzipSync(new Uint8Array(wheel));

    mkdirSync(outDir, { recursive: true });
    const manifest = { package: PKG, version: VERSION, source: 'PyPI wheel', license: 'MIT (код) / OpenCorpora CC BY-SA 3.0 (словари)', files: {} };

    for (const name of FILES) {
        const entry = entries[DICTS_PREFIX + name];
        if (!entry) throw new Error(`В wheel нет ${DICTS_PREFIX + name}`);
        const buf = Buffer.from(entry);
        writeFileSync(join(outDir, name), buf);
        manifest.files[name] = { size: buf.length, sha256: sha256(buf) };
        console.log(`[ok] ${name} — ${(buf.length / 1024).toFixed(0)} KiB`);
    }

    writeFileSync(join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
    console.log(`\n[morph] Готово: ${outDir}`);
}

main().catch((e) => {
    console.error(e);
    process.exit(1);
});
