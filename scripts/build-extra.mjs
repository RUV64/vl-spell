#!/usr/bin/env node
/**
 * Сборка ассета дополнительных слов (P1+P2): неологизмы/заимствования,
 * аббревиатуры и иностранные имена.
 *
 * Берёт курируемый список `scripts/extra-words.txt`, вычитает уже известное
 * словарю/морфологии/фамилиям и пишет `assets/extra.txt.gz`
 * (front-coding + gzip‑9). Логика — в `scripts/build-word-asset.mjs`.
 *
 * Запуск:
 *   pnpm run extra:build
 */
import { buildWordAsset } from './build-word-asset.mjs';

await buildWordAsset({
    source: 'scripts/extra-words.txt',
    out: 'assets/extra.txt.gz',
    label: 'extra',
    loadSurnames: true,
});
