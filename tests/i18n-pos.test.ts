import assert from "node:assert/strict";
import test from "node:test";

import { posLabel } from "../src/i18n/pos";
import { setLocale } from "../src/i18n/core";

test("i18n: названия частей речи (ru/en) и фолбэк", () => {
    setLocale("ru");
    assert.equal(posLabel("NOUN"), "существительное");
    assert.equal(posLabel("ADJF"), "прилагательное");

    setLocale("en");
    assert.equal(posLabel("NOUN"), "noun");
    assert.equal(posLabel("VERB"), "verb");

    // Неизвестная часть речи возвращается как есть.
    assert.equal(posLabel("XYZ"), "XYZ");
});
