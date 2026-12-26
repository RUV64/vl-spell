/**
 * Мост к плагину-тулбару `vl-tools`.
 *
 * Контракт: `vl-tools` (при наличии) предоставляет на своём инстансе объект
 * `api` с методом `registerHandlers(provider)`. Плагин публикует свой дескриптор
 * обработчиков — группы, команды, иконки, i18n-ключи. Связь — только через
 * реестр плагинов Obsidian, без импорта чужого кода.
 *
 * Ничего не ломается, если `vl-tools` не установлен: `publishToVlTools`
 * просто вернёт `false`.
 */
import type { App, Editor } from 'obsidian';

/** id плагина-тулбара. */
export const VL_TOOLS_PLUGIN_ID = 'vl-tools';

/** Контекст, который интегратор передаёт обработчику. */
export interface VlEditorContext {
    /** Активный редактор (если есть). */
    editor?: Editor;
}

/** Подкоманда обработчика-меню. */
export interface VlSubcommand {
    id: string;
    titleKey: string;
    icon?: string;
    run(ctx: VlEditorContext): void | Promise<void>;
}

/** Описание одного обработчика для тулбара. */
export interface VlHandlerDescriptor {
    /** Стабильный id (совпадает с id команды без префикса плагина). */
    id: string;
    /** i18n-ключ названия. */
    titleKey: string;
    /** i18n-ключ описания. */
    descKey?: string;
    /** Группа в тулбаре. */
    group: string;
    /** Имя иконки в наборе. */
    icon?: string;
    /** Доступность обработчика в текущем контексте. */
    available?(ctx: VlEditorContext): boolean;
    /** Выполнить. */
    run(ctx: VlEditorContext): void | Promise<void>;
}

/** Описание группы обработчиков. */
export interface VlGroupDescriptor {
    id: string;
    titleKey: string;
    order?: number;
}

/** Дескриптор, публикуемый плагином. */
export interface VlHandlersProvider {
    pluginId: string;
    pluginName: string;
    groups?: VlGroupDescriptor[];
    handlers: VlHandlerDescriptor[];
}

/** Минимальный вид API, ожидаемый от `vl-tools`. */
export interface VlApiLike {
    registerHandlers(provider: VlHandlersProvider): void;
}

/**
 * Публикует обработчики в `vl-tools`, если он загружен и предоставляет API.
 *
 * :returns: `true`, если дескриптор передан; иначе `false`.
 */
export function publishToVlTools(app: App, provider: VlHandlersProvider): boolean {
    const registry = (app as unknown as {
        plugins?: { plugins?: Record<string, { api?: VlApiLike }> };
    }).plugins?.plugins;
    const api = registry?.[VL_TOOLS_PLUGIN_ID]?.api;
    if (api && typeof api.registerHandlers === 'function') {
        api.registerHandlers(provider);
        return true;
    }
    return false;
}
