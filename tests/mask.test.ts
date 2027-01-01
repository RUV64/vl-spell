import assert from "node:assert/strict";
import test from "node:test";

import { maskIgnoredRegions } from "../src/core/mask";

/** Слова, которые остаются после маскирования (проверяемая проза). */
function visibleWords(text: string): string[] {
    return maskIgnoredRegions(text).match(/[A-Za-zА-Яа-яЁё0-9]+/g) ?? [];
}

test("mask: обычный текст не меняется", () => {
    const text = "Привет, мир! Это обычное предложение.";
    assert.equal(maskIgnoredRegions(text), text);
});

test("mask: длина и переводы строк сохраняются", () => {
    const text = "---\ntitle: Тест\n---\n\nПривет\n";
    const masked = maskIgnoredRegions(text);
    assert.equal(masked.length, text.length);
    assert.equal(masked.split("\n").length, text.split("\n").length);
});

test("mask: frontmatter затирается", () => {
    const text = "---\ntitle: Секретный заголовок\n---\nТекст заметки.";
    const words = visibleWords(text);
    assert.deepEqual(words, ["Текст", "заметки"]);
});

test("mask: блок кода затирается, проза вокруг остаётся", () => {
    const text = "Начало.\n\n```js\nconst privet = 1;\n```\n\nКонец.";
    const words = visibleWords(text);
    assert.deepEqual(words, ["Начало", "Конец"]);
});

test("mask: незакрытый блок кода затирается до конца", () => {
    const text = "Начало.\n```\nвнутри кода";
    const words = visibleWords(text);
    assert.deepEqual(words, ["Начало"]);
});

test("mask: строчный код затирается", () => {
    const text = "Вызови `console.log` и проверь.";
    assert.deepEqual(visibleWords(text), ["Вызови", "и", "проверь"]);
});

test("mask: вики-ссылка — цель затирается, алиас остаётся", () => {
    const text = "Смотри [[Заметка|Красивый дом]] здесь.";
    assert.deepEqual(visibleWords(text), ["Смотри", "Красивый", "дом", "здесь"]);
});

test("mask: вики-ссылка без алиаса затирается целиком", () => {
    const text = "Смотри [[Заметка]] здесь.";
    assert.deepEqual(visibleWords(text), ["Смотри", "здесь"]);
});

test("mask: адрес Markdown-ссылки затирается, текст остаётся", () => {
    const text = "См. [документацию](https://example.com/привет) тут.";
    assert.deepEqual(visibleWords(text), ["См", "документацию", "тут"]);
});

test("mask: обычный URL и HTML-тег затираются", () => {
    const text = "Перейди на https://example.com и <span>слово</span>.";
    assert.deepEqual(visibleWords(text), ["Перейди", "на", "и", "слово"]);
});

test("mask: строка-определение ссылки затирается", () => {
    const text = "Текст.\n[ref]: https://example.com\nЕщё текст.";
    assert.deepEqual(visibleWords(text), ["Текст", "Ещё", "текст"]);
});

test("mask: позиции диагностик остаются валидными", () => {
    const text = "Код `x` и слово.";
    const masked = maskIgnoredRegions(text);
    // «слово» стоит на том же смещении, что и в исходном тексте.
    assert.equal(masked.indexOf("слово"), text.indexOf("слово"));
    assert.equal(masked.indexOf("x"), -1);
});
