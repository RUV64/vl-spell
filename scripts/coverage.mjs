#!/usr/bin/env node
/**
 * Покрытие тестами по модулям (приблизительно, по байтам).
 *
 * Компилирует `src/**` и `tests/*.test.ts` (esbuild, без бандла), запускает
 * тесты под `NODE_V8_COVERAGE` и считает покрытие по «самым глубоким»
 * V8‑диапазонам для каждого исходного модуля.
 *
 * Запуск: pnpm run coverage
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, rmSync, mkdirSync, statSync, writeFileSync, existsSync, cpSync } from 'node:fs';
import { join, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'covout');
const rawDir = join(out, 'raw');

/** Собирает все .ts файлы каталога (рекурсивно). */
function collectTs(dir, outArr = []) {
    for (const name of readdirSync(dir)) {
        const full = join(dir, name);
        if (statSync(full).isDirectory()) collectTs(full, outArr);
        else if (name.endsWith('.ts')) outArr.push(full);
    }
    return outArr;
}

/** Покрытие одного V8‑скрипта (самый глубокий диапазон на позицию). */
function coverageOf(script, limit = Infinity) {
    const ranges = [];
    for (const fn of script.functions) for (const r of fn.ranges) ranges.push({ s: r.startOffset, e: Math.min(r.endOffset, limit), c: r.count });
    ranges.sort((a, b) => a.s - b.s || b.e - a.e);
    let max = 0;
    for (const r of ranges) if (r.e > max) max = r.e;

    const stack = [];
    let idx = 0;
    let exec = 0;
    let cov = 0;
    for (let pos = 0; pos <= max; pos++) {
        while (stack.length && stack[stack.length - 1].e === pos) stack.pop();
        while (idx < ranges.length && ranges[idx].s === pos) { stack.push(ranges[idx]); idx++; }
        if (stack.length) { exec++; if (stack[stack.length - 1].c > 0) cov++; }
    }
    return { exec, cov };
}

/**
 * Смещение начала esbuild‑обвязки `0 && (module.exports = …)` в файле.
 * Она не исполняется и не относится к коду плагина — исключаем из подсчёта.
 */
function scaffoldStart(scriptUrl) {
    try {
        const filePath = decodeURIComponent(scriptUrl.replace(/^file:\/\//, ''));
        const text = readFileSync(filePath, 'utf8');
        const at = text.indexOf('0 && (module.exports');
        return at >= 0 ? at : Infinity;
    } catch {
        return Infinity;
    }
}

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

await esbuild.build({ entryPoints: collectTs(join(root, 'src')), outdir: join(out, 'src'), platform: 'node', format: 'cjs', logLevel: 'error', loader: { '.gz': 'binary' } });
await esbuild.build({ entryPoints: collectTs(join(root, 'tests')).filter((f) => f.endsWith('.test.ts')), outdir: join(out, 'tests'), platform: 'node', format: 'cjs', logLevel: 'error', loader: { '.gz': 'binary' } });
// Локали нужны скомпилированному i18n (JSON импортируется в рантайме, без бандла).
cpSync(join(root, 'locales'), join(out, 'locales'), { recursive: true });
// Сжатые ассеты (assets/*.gz) — импортируются модулями; копируем и учим Node их читать.
cpSync(join(root, 'assets'), join(out, 'assets'), { recursive: true });

const testFiles = readdirSync(join(out, 'tests')).filter((f) => f.endsWith('.test.js'));
const prelude = [
    "const fs = require('fs');",
    "require.extensions['.gz'] = (module, filename) => { module.exports = fs.readFileSync(filename); };",
].join('\n');
writeFileSync(join(out, 'run.cjs'), prelude + '\n' + testFiles.map((f) => `require('./tests/${f}');`).join('\n') + '\n');

execFileSync('node', [join(out, 'run.cjs')], { cwd: root, env: { ...process.env, NODE_V8_COVERAGE: rawDir }, stdio: 'ignore' });

const agg = {};
for (const f of readdirSync(rawDir).filter((x) => x.endsWith('.json'))) {
    const data = JSON.parse(readFileSync(join(rawDir, f), 'utf8'));
    for (const script of data.result) {
        let url = script.url;
        try { url = decodeURIComponent(url); } catch { /* ignore */ }
        const marker = '/covout/src/';
        if (!url.includes(marker)) continue;
        const mod = url.split(marker)[1].replace(/\.js$/, '');
        const { exec, cov } = coverageOf(script, scaffoldStart(url));
        const a = agg[mod] ?? (agg[mod] = { exec: 0, cov: 0 });
        a.exec += exec;
        a.cov += cov;
    }
}

const allModules = collectTs(join(root, 'src')).map((f) => relative(join(root, 'src'), f).replace(/\.ts$/, '')).sort();
console.log('module'.padEnd(38), 'cover%');
for (const m of allModules) {
    const a = agg[m];
    const pct = a && a.exec ? `${((100 * a.cov) / a.exec).toFixed(0)}%` : '0% (нет тестов)';
    console.log(m.padEnd(38), pct);
}

rmSync(out, { recursive: true, force: true });
if (!existsSync(out)) console.log('\n(временный каталог covout удалён)');
