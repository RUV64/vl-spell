/**
 * Чистый сбор диагностик для линтера (без Obsidian/CodeMirror).
 *
 * Объединяет орфографические ошибки и грамматические проблемы в единый список
 * с диапазонами; контроллер линтера превращает их в `Diagnostic` (+ lint‑actions).
 */
import type { SpellError } from '../types';

/** Грамматическая диагностика (от провайдера). */
export interface GrammarLintItem {
    from: number;
    to: number;
    message: string;
    replacement?: string;
}

/** Диагностика оформления (пробелы/пунктуация/регистр) от провайдера. */
export type StyleLintItem = GrammarLintItem;

/** Диагностика линтера (без привязки к CodeMirror). */
export interface LintItem {
    from: number;
    to: number;
    severity: 'error' | 'warning';
    message: string;
    replacement?: string;
}

/**
 * Собирает диагностики: орфография (`error`) + грамматика и оформление
 * (`warning`).
 */
export function collectLintItems(
    spelling: SpellError[],
    grammar: GrammarLintItem[],
    style: StyleLintItem[] = [],
): LintItem[] {
    const items: LintItem[] = [];
    for (const err of spelling) {
        items.push({ from: err.from, to: err.to, severity: 'error', message: '' });
    }
    for (const warn of [...grammar, ...style]) {
        items.push({ from: warn.from, to: warn.to, severity: 'warning', message: warn.message, replacement: warn.replacement });
    }
    return items;
}
