/**
 * Управление CodeMirror-линтером для live-проверки орфографии.
 *
 * .. module:: editor.linter_controller
 *    :synopsis: Регистрация и принудительный перезапуск линтера CodeMirror.
 *
 * Ключевой момент: ``needsRefresh`` в ``@codemirror/lint`` позволяет
 * перезапускать линтер по не-документным транзакциям. Отправляется
 * :data:`dictionaryVersionEffect` — ``needsRefresh`` обнаруживает его
 * в ``update.transactions`` и возвращает ``true``. Вызов ``forceLinting(cm)``
 * запускает пересчёт немедленно, не дожидаясь idle-таймаута.
 *
 * Регистрация расширения выполняется **один раз** в ``onload()``.
 * Дальнейшие обновления — через :meth:`LinterController.updateLiveCheck`.
 */

import { Plugin } from "obsidian";
import { linter, forceLinting } from "@codemirror/lint";
import type { Action, Diagnostic, LintSource } from "@codemirror/lint";
import { StateEffect } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { SpellcheckerCore } from "../core/spellchecker-core";
import { ignoredRanges, maskWithRanges, mergeRanges, type IgnoredRange } from "../core/mask";
import { parseDirectives } from "../core/ignore-zones";
import { isProbablyRussian } from "../core/language";
import { collectLintItems, type LintItem } from "./lint-items";
import { t } from "../i18n";

/**
 * Эффект состояния «словарь/настройки изменились».
 *
 * Несёт номер версии, чтобы каждая транзакция была уникальной.
 *
 * :type: StateEffectType<number>
 */
export const dictionaryVersionEffect = StateEffect.define<number>();

/**
 * Контроллер регистрации и обновления линтера CodeMirror.
 */
export class LinterController {
    /** Порог длины документа, с которого проверяем только видимые участки. */
    private static readonly LARGE_DOC = 150_000;
    /** Запас вокруг видимого участка (контекст токенизации/грамматики). */
    private static readonly MARGIN = 1500;

    /** Текущая версия словаря/настроек (монотонно возрастает). */
    private version = 0;

    /**
     * :param plugin: Экземпляр плагина Obsidian.
     * :type plugin: Plugin
     * :param getSpellchecker: Геттер активного ядра (ядро может пересоздаваться).
     * :type getSpellchecker: () => SpellcheckerCore
     * :param getLiveCheck: Геттер флага live-режима.
     * :type getLiveCheck: () => boolean
     */
    constructor(
        private plugin: Plugin,
        /** Геттер ядра — ядро пересоздаётся при изменении настроек. */
        private getSpellchecker: () => SpellcheckerCore,
        /** Геттер флага liveCheck — читается на каждом проходе. */
        private getLiveCheck: () => boolean,
        /** Геттер грамматических диагностик (warning) — может отсутствовать. */
        private getGrammar: (text: string) => Array<{ from: number; to: number; message: string; replacement?: string }> = () => [],
        /** Геттер диагностик оформления (warning) по сырому тексту и диапазонам. */
        private getStyle: (text: string, ranges: ReadonlyArray<IgnoredRange>) => Array<{ from: number; to: number; message: string; replacement?: string }> = () => [],
        /** Геттер флага автоопределения языка (не проверять нерусские заметки). */
        private getAutoLanguage: () => boolean = () => false,
        /** Геттер пользовательских regex-зон (паттерны из настроек). */
        private getUserZones: (text: string) => ReadonlyArray<IgnoredRange> = () => [],
    ) {}

    /**
     * Регистрирует линтер как расширение редактора.
     *
     * Вызывать **ровно один раз** из ``onload()``. Повторная регистрация
     * приводит к дублированию диагностик.
     *
     * :returns: ``undefined``.
     * :rtype: void
     */
    public register(): void {
        const source: LintSource = (view) => this.lint(view);
        this.plugin.registerEditorExtension(
            linter(source, {
                // Небольшая задержка сглаживает набирание текста.
                delay: 500,
                needsRefresh: (update) =>
                    update.transactions.some(tr =>
                        tr.effects.some(e => e.is(dictionaryVersionEffect))
                    ),
                // Инлайновые подсказки линтера не нужны: они перекрываются
                // контекстным меню и дают пустое «окошечко» с цветной полосой.
                // Орфографию и грамматику исправляем через меню по ПКМ.
                tooltipFilter: () => [],
            })
        );
    }

    /**
     * Пересчитывает диагностики во всех открытых редакторах.
     *
     * Вызывается после изменения словарей, автозамен, настроек или
     * применения типографических преобразований.
     *
     * :returns: ``undefined``.
     * :rtype: void
     */
    public updateLiveCheck(): void {
        this.version++;
        const v = this.version;
        this.plugin.app.workspace.iterateAllLeaves((leaf) => {
            const cm = (leaf.view as unknown as { editor?: { cm?: EditorView } })
                ?.editor?.cm;
            if (!cm) return;
            cm.dispatch({ effects: dictionaryVersionEffect.of(v) });
            forceLinting(cm);
        });
    }

    /**
     * Формирует диагностики CodeMirror для текущего документа.
     *
     * :param view: Экземпляр :class:`EditorView` CodeMirror.
     * :type view: EditorView
     * :returns: Массив диагностик (ошибок) или пустой массив при выключенном live-режиме.
     * :rtype: Diagnostic[]
     */
    private lint(view: EditorView): Diagnostic[] {
        if (!this.getLiveCheck()) return [];
        const raw = view.state.doc.toString();

        // Большие документы проверяем только в видимых участках (+ запас),
        // чтобы не пересчитывать весь текст на каждой правке.
        const regions: Array<readonly [number, number]> = raw.length > LinterController.LARGE_DOC
            ? view.visibleRanges.map((r) => [
                Math.max(0, r.from - LinterController.MARGIN),
                Math.min(raw.length, r.to + LinterController.MARGIN),
            ])
            : [[0, raw.length]];

        const items: LintItem[] = [];
        const seen = new Set<string>();
        for (const [from, to] of regions) {
            if (to <= from) continue;
            for (const item of this.lintSlice(raw.slice(from, to))) {
                const start = item.from + from;
                const key = `${start}:${item.to + from}`;
                if (seen.has(key)) continue;
                seen.add(key);
                items.push({ ...item, from: start, to: item.to + from });
            }
        }

        return items.map((item) => {
            const diagnostic: Diagnostic = {
                from: item.from,
                to: item.to,
                severity: item.severity,
                message: item.message,
            };
            if (item.replacement !== undefined) {
                const insert = item.replacement;
                diagnostic.actions = [{
                    name: t('grammar.apply'),
                    apply: (v: EditorView, from: number, to: number) => {
                        v.dispatch({ changes: { from, to, insert } });
                    },
                } satisfies Action];
            }
            return diagnostic;
        });
    }

    /**
     * Проверяет фрагмент текста целиком (маскирование, орфография, грамматика,
     * оформление) и возвращает диагностики со смещениями от начала фрагмента.
     */
    private lintSlice(slice: string): LintItem[] {
        const directives = parseDirectives(slice);
        const ranges = mergeRanges([
            ...ignoredRanges(slice),
            ...directives.ranges,
            ...this.getUserZones(slice),
        ]);
        const masked = maskWithRanges(slice, ranges);

        // Автоопределение языка: нерусские заметки не проверяем по словарю
        // и грамматике (оформление — языконезависимо).
        const russian = !this.getAutoLanguage() || isProbablyRussian(masked);

        let spelling = russian ? this.getSpellchecker().checkTextFast(masked) : [];
        // Директивы vl-spell:ignore / words — скрыть эти слова в документе.
        if (directives.ignoreWords.size || directives.validWords.size) {
            spelling = spelling.filter((e) => {
                const w = e.word.toLowerCase();
                return !directives.ignoreWords.has(w) && !directives.validWords.has(w);
            });
        }

        return collectLintItems(
            spelling,
            russian ? this.getGrammar(masked) : [],
            this.getStyle(slice, ranges),
        );
    }
}
