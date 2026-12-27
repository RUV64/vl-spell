import assert from "node:assert/strict";
import test from "node:test";

import { embeddedDictionary, embeddedFrequency } from "../src/storage/embedded";
import { HunspellDictionary } from "../src/core/hunspell";

test("вшитый словарь распаковывается и работает", () => {
    const { aff, dic } = embeddedDictionary();
    assert.ok(aff.includes("SET UTF-8"), "аффиксы не распаковались");
    assert.ok(dic.length > 100_000, "словарь слишком мал");

    const dict = HunspellDictionary.fromContent({ aff, dic });
    assert.ok(dict.size > 100_000);
    assert.equal(dict.has("привет"), true);
    assert.equal(dict.has("абракадабрыкс"), false);
});

test("вшитый словарь: подсказки для слов с двумя опечатками", () => {
    const { aff, dic } = embeddedDictionary();
    const dict = HunspellDictionary.fromContent({ aff, dic });

    assert.ok(dict.suggest("кампютер").includes("компьютер"));
    assert.ok(dict.suggest("малако").includes("молоко"));
    assert.ok(dict.suggest("каньфета").includes("конфета"));
    assert.ok(dict.suggest("магозын").includes("магазин"));
    assert.ok(dict.suggest("тилифон").includes("телефон"));
    assert.equal(dict.suggest("сабака")[0], "собака");
});

test("вшитый частотный список: ранжирование по частоте", () => {
    const { aff, dic } = embeddedDictionary();
    const freq = embeddedFrequency();
    assert.ok(freq.size > 10_000);
    assert.ok(freq.has("собака") && freq.has("телефон"));
    assert.equal(freq.has("абракадабрыкс"), false);

    const dict = HunspellDictionary.fromContent({ aff, dic }, freq);
    // Частотное «город» обгоняет редкие «грот/ворот» и попадает в топ.
    assert.ok(dict.suggest("горот").slice(0, 5).includes("город"));
});
