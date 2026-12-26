/**
 * Команда массовой проверки заметок.
 *
 * .. module:: commands.check_all_nested
 *    :synopsis: Проверка текущей заметки и всех заметок в её папке/подпапках.
 *
 * Алгоритм:
 *
 * 1. Собирает целевые ``.md``-файлы (текущий + вложенные).
 * 2. Для каждого файла применяет 100%-уверенные автоисправления
 *    (:meth:`core.spellchecker_core.SpellcheckerCore.getAutoFixes`).
 * 3. Пересчитывает оставшиеся ошибки и формирует отчёт.
 * 4. Создаёт заметку-отчёт ``Spellcheck_Report_<timestamp>.md`` при наличии проблем.
 */

import { Notice } from "obsidian";
import type SpellcheckerPlugin from "../main";
import { t } from "../i18n";

/**
 * Выполняет массовую проверку текущей заметки и вложенных заметок.
 *
 * :param plugin: Экземпляр плагина спеллчекера.
 * :type plugin: SpellcheckerPlugin
 * :returns: Promise без значения.
 * :rtype: Promise<void>
 */
export async function checkAllNestedNotes(plugin: SpellcheckerPlugin): Promise<void> {
    await plugin.ensureDictionariesLoaded();
    if (!plugin.spellchecker.isDictionaryReady()) {
        new Notice(t('notices.dictionaryLoading'));
        return;
    }
    const activeFile = plugin.app.workspace.getActiveFile();
    if (!activeFile) {
        new Notice(t('notices.noActiveNote'));
        return;
    }

    const activeDir = activeFile.parent?.path ?? "";
    const allFiles = plugin.app.vault.getMarkdownFiles();

    // Если активный файл в корне — берём все файлы хранилища.
    const targetFiles = allFiles.filter(f => {
        if (f.path === activeFile.path) return true;
        if (activeDir === "") return true;
        return f.path.startsWith(activeDir + "/");
    });

    targetFiles.sort((a, b) => {
        if (a.path === activeFile.path) return -1;
        if (b.path === activeFile.path) return 1;
        return a.path.localeCompare(b.path);
    });

    new Notice(t('notices.startCheck', { count: targetFiles.length }));
    let checkedCount = 0;
    let errorCount = 0;
    const report: string[] = [];

    for (const file of targetFiles) {
        const text = await plugin.app.vault.read(file);
        const errors = plugin.spellchecker.checkText(text);

        if (errors.length > 0) {
            const autoFixes = plugin.spellchecker.getAutoFixes(text);
            let newText = text;

            if (autoFixes.length > 0) {
                // Замены с конца, чтобы индексы не «съезжали».
                autoFixes.sort((a, b) => b.from - a.from);
                for (const fix of autoFixes) {
                    newText =
                        newText.substring(0, fix.from) +
                        fix.replacement +
                        newText.substring(fix.to);
                }
                await plugin.app.vault.modify(file, newText);
            }

            // Пересчёт по новому тексту — честный остаток ошибок.
            const remaining = newText === text
                ? errors.length
                : plugin.spellchecker.checkText(newText).length;

            if (remaining > 0) {
                report.push(
                    t('report.entry', { path: file.path, count: remaining })
                );
                errorCount += remaining;
            }
        }

        checkedCount++;
        if (checkedCount % 10 === 0) {
            new Notice(t('notices.progress', { done: checkedCount, total: targetFiles.length }));
            // Даём UI перерисоваться, не блокируя event loop надолго.
            await new Promise((r) => window.setTimeout(r, 0));
        }
    }

    new Notice(t('notices.done', { checked: checkedCount, errors: errorCount }));

    if (report.length > 0) {
        const content = `# ${t('report.title')}\n\n` + report.join("\n");
        const reportFile = await plugin.app.vault.create(
            `Spellcheck_Report_${Date.now()}.md`,
            content
        );
        await plugin.app.workspace.getLeaf().openFile(reportFile);
    }
}
