/**
 * Типы для нестандартных импортов (бинарные ассеты esbuild).
 *
 * `*.gz` подключается загрузчиком esbuild `binary` → `Uint8Array`
 * (вшитый сжатый словарь Hunspell).
 */
declare module '*.gz' {
    const data: Uint8Array;
    export default data;
}
