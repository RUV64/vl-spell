/**
 * Команды массовой проверки заметок.
 *
 * .. module:: commands.check_all_nested
 *    :synopsis: Проверка текущей заметки с её папкой или всего хранилища.
 *
 * Алгоритм:
 *
 * 1. Собирает целевые ``.md``-файлы.
 * 2. Для каждого файла применяет 100%-уверенные автоисправления
 *    (:meth:`commands.runCheck` → `proseAutoFixes`).
 * 3. Пересчитывает оставшиеся ошибки и формирует отчёт.
 * 4. Создаёт заметку-отчёт ``Spellcheck_Report_<timestamp>.md`` при наличии проблем.
 *
 * Код, ссылки и frontmatter не проверяются (маскируются).
 */

import { Notice, TFile } from "obsidian";
import type SpellcheckerPlugin from "../main";
import { t } from "../i18n";

/** Проверка текущей заметки и всех заметок в её папке/подпапках. */
export async function checkAllNestedNotes(plugin: SpellcheckerPlugin): Promise<void> {
    if (!(await prepare(plugin))) return;

    const activeFile = plugin.app.workspace.getActiveFile();
    if (!activeFile) {
        new Notice(t('notices.noActiveNote'));
        return;
    }

    const activeDir = activeFile.parent?.path ?? "";
    // Если активный файл в корне — берём все файлы хранилища.
    const targetFiles = plugin.app.vault.getMarkdownFiles().filter((f) => {
        if (f.path === activeFile.path) return true;
        if (activeDir === "") return true;
        return f.path.startsWith(activeDir + "/");
    });

    targetFiles.sort((a, b) => {
        if (a.path === activeFile.path) return -1;
        if (b.path === activeFile.path) return 1;
        return a.path.localeCompare(b.path);
    });

    await runCheck(plugin, targetFiles);
}

/** Проверка всех заметок хранилища. */
export async function checkVaultNotes(plugin: SpellcheckerPlugin): Promise<void> {
    if (!(await prepare(plugin))) return;
    const targetFiles = plugin.app.vault.getMarkdownFiles()
        .sort((a, b) => a.path.localeCompare(b.path));
    await runCheck(plugin, targetFiles);
}

/** Готовит словарь: ждёт загрузки и проверяет готовность. */
async function prepare(plugin: SpellcheckerPlugin): Promise<boolean> {
    await plugin.ensureDictionariesLoaded();
    if (!plugin.spellchecker.isDictionaryReady()) {
        new Notice(t('notices.dictionaryLoading'));
        return false;
    }
    return true;
}

/** Прогоняет проверку и автоисправления по списку файлов, пишет отчёт. */
async function runCheck(plugin: SpellcheckerPlugin, targetFiles: TFile[]): Promise<void> {
    // Уведомление-«прогресс»: живёт до конца проверки, обновляет текст.
    const progress = new Notice(t('notices.startCheck', { count: targetFiles.length }), 0);
    let checkedCount = 0;
    let errorCount = 0;
    const report: string[] = [];

    for (const file of targetFiles) {
        const text = await plugin.app.vault.read(file);
        // Проверяем «прозу»: код, ссылки и frontmatter пропускаются.
        const errors = plugin.checkProseText(text);

        if (errors.length > 0) {
            const autoFixes = plugin.proseAutoFixes(text);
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
                : plugin.checkProseText(newText).length;

            if (remaining > 0) {
                report.push(
                    t('report.entry', { path: file.path, count: remaining })
                );
                errorCount += remaining;
            }
        }

        checkedCount++;
        if (checkedCount % 10 === 0 || checkedCount === targetFiles.length) {
            progress.setMessage(t('notices.progress', { done: checkedCount, total: targetFiles.length }));
            // Даём UI перерисоваться, не блокируя event loop надолго.
            await new Promise((r) => window.setTimeout(r, 0));
        }
    }

    progress.hide();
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
