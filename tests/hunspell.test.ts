import assert from "node:assert/strict";
import test from "node:test";

import { HunspellDictionary, boundedLevenshteinDistance, weightedEditDistance } from "../src/core/hunspell";

// Синтетический словарь: префикс A (на-), суффикс S (-ы), REP (ф→в), MAP (е/ё), IGNORE (́).
const AFF = [
    "SET UTF-8",
    "TRY еаоитнсрвмдк",
    "IGNORE \u0301",
    "REP 2",
    "REP ф в",
    "REP а о",
    "MAP 2",
    "MAP её",
    "MAP ьъ",
    "PFX A Y 1",
    "PFX A 0 на .",
    "SFX S Y 1",
    "SFX S 0 ы .",
    "SFX Z N 1",
    "SFX Z 0 а [я-а]",
].join("\n");

const DIC = ["7", "дом/S", "стол/AS", "вода", "ёж", "кот", "код", "ком"].join("\n");

function engine(): HunspellDictionary {
    return HunspellDictionary.fromContent({ aff: AFF, dic: DIC });
}

test("hunspell: корни, суффикс, префикс, cross-product", () => {
    const d = engine();
    assert.equal(d.size, 7);
    assert.equal(d.has("дом"), true);
    assert.equal(d.has("домы"), true); // суффикс S
    assert.equal(d.has("стол"), true);
    assert.equal(d.has("настол"), true); // префикс A
    assert.equal(d.has("настолы"), true); // кросс-произведение A+S
    assert.equal(d.has("нетслова"), false);
});

test("hunspell: IGNORE снимает невидимые символы", () => {
    const d = engine();
    assert.equal(d.has("до\u0301м"), true); // с комбинирующим ударением
});

test("hunspell: подсказки — перестановка, REP, MAP, TRY", () => {
    const d = engine();
    assert.ok(d.suggest("дмо").includes("дом")); // транспозиция
    assert.ok(d.suggest("фода").includes("вода")); // REP ф→в
    assert.ok(d.suggest("еж").includes("ёж")); // MAP е/ё
});

test("hunspell: fromFiles (async) читает тот же словарь", async () => {
    const d = await HunspellDictionary.fromFiles({ aff: AFF, dic: DIC });
    assert.equal(d.has("настолы"), true);
});

test("hunspell: пустой/битый словарь не падает", () => {
    const d = HunspellDictionary.fromContent({ aff: "SET UTF-8", dic: "0" });
    assert.equal(d.size, 0);
    assert.equal(d.has("дом"), false);
    assert.deepEqual(d.suggest("дом"), []);
});

test("hunspell: составные через дефис", () => {
    const d = HunspellDictionary.fromContent({ aff: "SET UTF-8", dic: ["2", "кто", "нибудь"].join("\n") });
    assert.equal(d.has("кто"), true);
    assert.equal(d.has("кто-нибудь"), true);
    assert.equal(d.has("кто-либо"), false);
});

test("hunspell: FLAG LONG / NUM и битая condition", () => {
    const long = HunspellDictionary.fromContent({
        aff: ["SET UTF-8", "FLAG LONG", "SFX AA Y 1", "SFX AA 0 ы ."].join("\n"),
        dic: ["1", "стол/AA"].join("\n"),
    });
    assert.equal(long.has("столы"), true);

    const num = HunspellDictionary.fromContent({
        aff: ["SET UTF-8", "FLAG NUM", "SFX 1 Y 1", "SFX 1 0 ы ."].join("\n"),
        dic: ["1", "дом/1"].join("\n"),
    });
    assert.equal(num.has("домы"), true);

    const bad = HunspellDictionary.fromContent({
        aff: ["SET UTF-8", "SFX X Y 1", "SFX X 0 s ["].join("\n"),
        dic: ["1", "кот/X"].join("\n"),
    });
    assert.equal(bad.has("котs"), true);
});

test("hunspell: подсказки — пусто/валидно/регистр/лимит", () => {
    const d = engine();
    assert.deepEqual(d.suggest(""), []);
    assert.deepEqual(d.suggest("дом"), []);
    assert.ok(d.suggest("Дмо").includes("Дом"));
    assert.ok(d.suggest("дмо", 1).length <= 1);
});

test("hunspell: ранжирование нескольких кандидатов", () => {
    const d = engine();
    const s = d.suggest("кон");
    assert.ok(s.length >= 2, JSON.stringify(s));
    assert.ok(s.includes("кот"));
});

test("hunspell: регистр и удаление буквы", () => {
    const d = engine();
    assert.equal(d.has("СТОЛ"), true);
    assert.equal(d.has("СТОЛЫ"), true);
    assert.ok(d.suggest("домм").includes("дом"));
});

test("hunspell: словарь без строки-счётчика и REP с подчёркиванием", () => {
    const noCount = HunspellDictionary.fromContent({ aff: "SET UTF-8", dic: "дом" });
    assert.equal(noCount.has("дом"), true);

    const oddAff = [
        "SET UTF-8",
        "MAP abc",
        "REP a_b c d",
        "SFX W Y 1",
        "SFX W 0 x .",
    ].join("\n");
    const odd = HunspellDictionary.fromContent({ aff: oddAff, dic: "1\nслово/W" });
    assert.equal(odd.has("словоx"), true);
});

test("hunspell: расстояние Левенштейна — границы", () => {
    assert.equal(boundedLevenshteinDistance("abc", "abcdefgh", 2), 3);
    assert.equal(boundedLevenshteinDistance("abc", "abcd", 5), 1);
    assert.equal(boundedLevenshteinDistance("aaaa", "bbbb", 1), 2);
});

test("hunspell: fromFiles с прогрессом", async () => {
    const seen: string[] = [];
    const d = await HunspellDictionary.fromFiles({ aff: AFF, dic: DIC }, (m) => seen.push(m));
    assert.equal(d.has("дом"), true);
    assert.ok(seen.length > 0);
});

test("hunspell: две гласные опечатки находит второй проход", () => {
    const d = HunspellDictionary.fromContent({
        aff: "SET UTF-8",
        dic: ["2", "фонтан", "собака"].join("\n"),
    });
    assert.ok(d.suggest("фунтун").includes("фонтан"));
    assert.ok(d.suggest("сыбыка").includes("собака"));
});

test("hunspell: путаница гласных/знаков дешевле согласных", () => {
    assert.equal(weightedEditDistance("дом", "дом"), 0);
    assert.ok(
        weightedEditDistance("сабака", "собака") < weightedEditDistance("сабака", "салака"),
        "гласная-опечатка должна быть дешевле согласной",
    );
    assert.ok(
        weightedEditDistance("канфета", "конфета") < weightedEditDistance("канфета", "конфетах"),
    );
});
