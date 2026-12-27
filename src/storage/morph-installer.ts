/**
 * Установка морфологии из архива (`morph.zip`).
 *
 * Плагин скачивает архив из релиза GitHub (`requestUrl` обходит CORS) и
 * распаковывает его в `<plugin>/data/morph` (Obsidian adapter). Архив собирается
 * `scripts/pack-morphology.mjs` (`pnpm run morph:pack`).
 */
import { App, requestUrl } from 'obsidian';
import { unzipSync } from 'fflate';

/** Преобразует срез `Uint8Array` в отдельный `ArrayBuffer` (для `writeBinary`). */
function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

/**
 * Скачивает zip по `url` и распаковывает его в каталог `morphDir`.
 *
 * :returns: Promise без значения; бросает исключение при HTTP-ошибке/сбое.
 */
export async function downloadAndInstallMorphology(
    app: App,
    url: string,
    morphDir: string,
): Promise<void> {
    const response = await requestUrl({ url });
    if (response.status !== 200) throw new Error(`HTTP ${response.status}`);

    const entries = unzipSync(new Uint8Array(response.arrayBuffer));
    const adapter = app.vault.adapter;

    if (!(await adapter.exists(morphDir))) await adapter.mkdir(morphDir);

    for (const [name, bytes] of Object.entries(entries)) {
        if (name.endsWith('/')) continue;
        const path = `${morphDir}/${name}`;
        const slash = path.lastIndexOf('/');
        const dir = slash > 0 ? path.slice(0, slash) : '';
        if (dir && !(await adapter.exists(dir))) await adapter.mkdir(dir);
        await adapter.writeBinary(path, toArrayBuffer(bytes));
    }
}
