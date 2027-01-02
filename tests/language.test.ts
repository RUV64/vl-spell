import assert from "node:assert/strict";
import test from "node:test";

import { isProbablyRussian } from "../src/core/language";

test("язык: русский текст распознаётся", () => {
    assert.equal(isProbablyRussian("Привет, мир!"), true);
    assert.equal(isProbablyRussian("Это длинное русское предложение для проверки."), true);
});

test("язык: нерусский текст не распознаётся", () => {
    assert.equal(isProbablyRussian("Hello world, this is English."), false);
    assert.equal(isProbablyRussian("code snippet here"), false);
});

test("язык: смешанный текст считается русским", () => {
    assert.equal(isProbablyRussian("Привет hello world"), true);
});

test("язык: без букв — считается русским (проверки безвредны)", () => {
    assert.equal(isProbablyRussian("123 456 !!!"), true);
});
