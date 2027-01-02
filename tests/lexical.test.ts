import assert from "node:assert/strict";
import test from "node:test";

import { checkLexical } from "../src/core/lexical";

/** Применяет замены к тексту (для проверки результата). */
function apply(text: string, rules?: Parameters<typeof checkLexical>[1]): string {
    const issues = checkLexical(text, rules).sort((a, b) => b.from - a.from);
    let out = text;
    for (const i of issues) out = out.slice(0, i.from) + i.replacement + out.slice(i.to);
    return out;
}

test("лексика: плеоназм", () => {
    const issues = checkLexical("Это более лучший вариант.");
    assert.equal(issues.length, 1);
    assert.equal(issues[0].id, "pleonasm");
    assert.equal(apply("Это более лучший вариант."), "Это лучший вариант.");
});

test("лексика: плеоназм сохраняет регистр", () => {
    assert.equal(apply("Более лучший"), "Лучший");
});

test("лексика: типовые ошибки словоупотребления", () => {
    assert.equal(apply("Он ложит книгу."), "Он кладёт книгу.");
    assert.equal(apply("Ихний дом."), "Их дом.");
    assert.equal(apply("Сколько время?"), "Сколько времени?");
});

test("лексика: возвратные формы «ложиться» не трогаются", () => {
    assert.deepEqual(checkLexical("Он ложится спать."), []);
    assert.deepEqual(checkLexical("Я ложусь спать."), []);
    assert.deepEqual(checkLexical("Он положил книгу."), []);
});

test("лексика: расширенные плеоназмы и управление", () => {
    assert.equal(apply("Это главная суть."), "Это суть.");
    assert.equal(apply("Прошёл период времени."), "Прошёл период.");
    assert.equal(apply("Оплатить за проезд."), "Оплатить проезд.");
});

test("лексика: коллокации", () => {
    assert.equal(apply("Это играет значение."), "Это играет роль.");
    assert.equal(apply("Он представляет из себя лидера."), "Он представляет собой лидера.");
});

test("лексика: коллокация «иметь роль»", () => {
    assert.equal(apply("Он имеет роль в команде."), "Он играет роль в команде.");
});

test("лексика: категорию можно отключить", () => {
    assert.deepEqual(checkLexical("более лучший", { pleonasm: false }), []);
});
