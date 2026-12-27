import assert from "node:assert/strict";
import test from "node:test";

import { embeddedDictionary } from "../src/storage/embedded";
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
