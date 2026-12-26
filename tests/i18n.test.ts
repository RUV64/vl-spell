import assert from "node:assert/strict";
import test from "node:test";

import {
    getLocale,
    localeFromLanguageTag,
    localeFromNavigator,
    nativeName,
    setLocale,
    t,
} from "../src/i18n/core";

test("t: текущая локаль, интерполяция, fallback, отсутствующий ключ", () => {
    setLocale("ru");
    assert.equal(getLocale(), "ru");
    assert.equal(t("grammar.apply"), "Исправить");
    assert.ok(t("grammar.commaBefore", { conj: "а" }).includes("а"));
    assert.equal(t("grammar.commaBefore"), "Пропущена запятая перед «{conj}»");

    setLocale("en");
    assert.equal(t("grammar.apply"), "Fix");

    assert.equal(t("нет.такого"), "нет.такого");
});

test("nativeName", () => {
    assert.equal(nativeName("ru"), "Русский");
    assert.equal(nativeName("en"), "English");
});

test("localeFromLanguageTag", () => {
    assert.equal(localeFromLanguageTag("ru"), "ru");
    assert.equal(localeFromLanguageTag("EN"), "en");
    assert.equal(localeFromLanguageTag("de"), null);
});

test("localeFromNavigator", () => {
    assert.equal(localeFromNavigator("ru-RU"), "ru");
    assert.equal(localeFromNavigator("en_GB"), "en");
    assert.equal(localeFromNavigator("de-DE"), null);
});
