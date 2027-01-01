import assert from "node:assert/strict";
import test from "node:test";

import { checkTextStyle } from "../src/core/text-checks";
import { ignoredRanges, intersectsIgnored } from "../src/core/mask";

/** Прочее по умолчанию; заглавную в начале тесты включают отдельно. */
const BASE = { capitalization: false } as const;

/** Заменяет диапазоны проверки на строке (для проверки результата). */
function apply(text: string): string {
    const issues = checkTextStyle(text, BASE).sort((a, b) => b.from - a.from);
    let out = text;
    for (const i of issues) {
        if (i.replacement === undefined) continue;
        out = out.slice(0, i.from) + i.replacement + out.slice(i.to);
    }
    return out;
}

/** Идентификаторы найденных проблем. */
function ids(text: string, rules: Parameters<typeof checkTextStyle>[1] = {}): string[] {
    return checkTextStyle(text, { ...BASE, ...rules }).map((i) => i.id);
}

test("оформление: двойной пробел", () => {
    const issues = checkTextStyle("a  b", BASE);
    assert.equal(issues.length, 1);
    assert.equal(issues[0].id, "double-space");
    assert.equal(issues[0].replacement, " ");
    assert.equal(apply("a  b"), "a b");
});

test("оформление: два пробела в конце строки — не ошибка (жёсткий перенос)", () => {
    assert.deepEqual(ids("a  \nb"), []);
});

test("оформление: отступ в начале строки — не двойной пробел", () => {
    assert.deepEqual(ids("  слово"), []);
});

test("оформление: пробел перед знаком препинания", () => {
    assert.equal(apply("привет , мир"), "привет, мир");
    assert.equal(apply("слово ..."), "слово...");
});

test("оформление: пробел перед знаком и пропуск после устраняются вместе", () => {
    assert.equal(apply("привет ,мир"), "привет, мир");
});

test("оформление: пропущенный пробел после запятой/точки с запятой/двоеточия", () => {
    assert.equal(apply("привет,мир"), "привет, мир");
    assert.equal(apply("да;нет"), "да; нет");
    assert.equal(apply("ключ:значение"), "ключ: значение");
});

test("оформление: время и десятичные дроби не трогаются", () => {
    assert.deepEqual(ids("10:30 и 1,5"), []);
});

test("оформление: заглавная в начале предложения (по умолчанию выкл.)", () => {
    assert.deepEqual(ids("привет. как дела"), []);
    const on = checkTextStyle("привет. как дела", { capitalization: true });
    assert.ok(on.some((i) => i.id === "capitalization" && i.replacement === "К"));
});

test("оформление: сокращение не даёт ложной заглавной", () => {
    const on = checkTextStyle("Ул. ленина дом 5. стоит", { capitalization: true });
    assert.ok(!on.some((i) => i.id === "capitalization"), JSON.stringify(on));
});

test("оформление: непарные скобки", () => {
    assert.deepEqual(ids("текст (скобка)"), []);
    assert.ok(ids("текст (скобка").includes("unpaired-bracket"));
    assert.ok(ids("текст )").includes("unpaired-bracket"));
    assert.deepEqual(ids("массив [1, 2]"), []);
});

test("оформление: отключение правила", () => {
    assert.deepEqual(ids("a  b", { "double-space": false }), []);
});

test("ignoredRanges: диапазоны кода и их пересечение", () => {
    const text = "слово `код` ещё";
    const ranges = ignoredRanges(text);
    assert.ok(ranges.length >= 1);
    const codeStart = text.indexOf("`код`");
    assert.equal(intersectsIgnored(codeStart, codeStart + 5, ranges), true);
    assert.equal(intersectsIgnored(0, 5, ranges), false);
});
