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

/** Диагностика линтера (без привязки к CodeMirror). */
export interface LintItem {
    from: number;
    to: number;
    severity: 'error' | 'warning';
    message: string;
    replacement?: string;
}

/** Собирает диагностики: орфография (`error`) + грамматика (`warning`). */
export function collectLintItems(spelling: SpellError[], grammar: GrammarLintItem[]): LintItem[] {
    const items: LintItem[] = [];
    for (const err of spelling) {
        items.push({ from: err.from, to: err.to, severity: 'error', message: '' });
    }
    for (const g of grammar) {
        items.push({ from: g.from, to: g.to, severity: 'warning', message: g.message, replacement: g.replacement });
    }
    return items;
}
