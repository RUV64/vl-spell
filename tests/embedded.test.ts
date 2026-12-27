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
