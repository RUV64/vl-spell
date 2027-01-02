#!/usr/bin/env node
/**
 * Сборка компактного ассета фамилий для релиза.
 *
 * Берёт `data/surnames.txt` (см. `scripts/fetch-surnames.mjs`), вычитает формы,
 * которые уже принимает словарь/морфология, и пишет `assets/surnames.txt.gz`
 * (front-coding + gzip‑9). Логика — в `scripts/build-word-asset.mjs`.
 *
 * Запуск:
 *   pnpm run surnames:fetch && pnpm run surnames:build
 */
import { buildWordAsset } from './build-word-asset.mjs';

await buildWordAsset({
    source: 'data/surnames.txt',
    out: 'assets/surnames.txt.gz',
    label: 'surnames',
});
