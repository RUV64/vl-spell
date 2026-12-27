/**
 * Мост к плагину-тулбару `vl-tools`.
 *
 * Контракт: `vl-tools` (при наличии) предоставляет на своём инстансе объект
 * `api` с методами `registerHandlers(provider)` / `unregisterHandlers(pluginId)`.
 * Плагин публикует свой дескриптор обработчиков — группы, команды, иконки,
 * локализованные названия. Связь — только через реестр плагинов Obsidian,
 * без импорта чужого кода.
 *
 * Ничего не ломается, если `vl-tools` не установлен: `publishToVlTools`
 * просто вернёт `false`.
 */
import type { App, Editor } from 'obsidian';

/** id плагина-тулбара. */
export const VL_TOOLS_PLUGIN_ID = 'vl-tools';

/** Версия VL-контракта (semver). Совместимость — по мажорной версии. */
export const VL_API_VERSION = '1.0.0';

/** Контекст, который интегратор передаёт обработчику. */
export interface VlEditorContext {
    /** Активный редактор (или `null` у «прикладных» действий). */
    editor: Editor | null;
}

/** Описание одного обработчика для тулбара. */
export interface VlHandlerDescriptor {
    /** Стабильный id (совпадает с id команды без префикса плагина). */
    id: string;
    /** Локализованное название (приоритет). */
    title?: string;
    /** i18n-ключ названия (задел под общий слой i18n). */
    titleKey?: string;
    /** Локализованное описание. */
    desc?: string;
    /** i18n-ключ описания. */
    descKey?: string;
    /** Группа в тулбаре. */
    group: string;
    /** Имя иконки Lucide. */
    icon?: string;
    /** Полный id команды Obsidian (для подсказки и отката на уровень 0). */
    command?: string;
    /** Доступность обработчика в текущем контексте. */
    available?(ctx: VlEditorContext): boolean;
    /** Выполнить. */
    run(ctx: VlEditorContext): void | Promise<void>;
}

/** Описание группы обработчиков. */
export interface VlGroupDescriptor {
    id: string;
    /** Локализованное название (приоритет). */
    title?: string;
    /** i18n-ключ названия (задел под общий слой i18n). */
    titleKey?: string;
    icon?: string;
    order?: number;
}

/** Дескриптор, публикуемый плагином. */
export interface VlHandlersProvider {
    pluginId: string;
    pluginName: string;
    /** Версия VL-контракта (semver). */
    version?: string;
    groups?: VlGroupDescriptor[];
    handlers: VlHandlerDescriptor[];
}

/** Минимальный вид API, ожидаемый от `vl-tools`. */
export interface VlApiLike {
    registerHandlers(provider: VlHandlersProvider): void;
    unregisterHandlers?(pluginId: string): void;
}

/** Возвращает `api` загруженного `vl-tools` или `null`. */
function getVlApi(app: App): VlApiLike | null {
    const registry = (app as unknown as {
        plugins?: { plugins?: Record<string, { api?: VlApiLike }> };
    }).plugins?.plugins;
    const api = registry?.[VL_TOOLS_PLUGIN_ID]?.api;
    return api && typeof api.registerHandlers === 'function' ? api : null;
}

/**
 * Публикует обработчики в `vl-tools`, если он загружен и предоставляет API.
 *
 * :returns: `true`, если дескриптор передан; иначе `false`.
 */
export function publishToVlTools(app: App, provider: VlHandlersProvider): boolean {
    const api = getVlApi(app);
    if (!api) return false;
    api.registerHandlers(provider);
    return true;
}

/**
 * Снимает регистрацию обработчиков плагина в `vl-tools` (при выгрузке).
 *
 * :returns: `true`, если API доступен; иначе `false`.
 */
export function unpublishFromVlTools(app: App, pluginId: string): boolean {
    const api = getVlApi(app);
    if (!api || typeof api.unregisterHandlers !== 'function') return false;
    api.unregisterHandlers(pluginId);
    return true;
}
