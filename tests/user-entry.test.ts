import assert from "node:assert/strict";
import test from "node:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import {
    createMorphAnalyzer,
    expandUserEntry,
    resolveUserEntry,
    type MorphologyData,
} from "../src/core/morphology";
import { SpellcheckerCore } from "../src/core/spellchecker-core";
import { parseUserDictionary, serializeUserDictionary } from "../src/storage/parse";

// ─── Чистые функции разбора/сериализации ────────────────────────────

test("parseUserDictionary: строки и объекты", () => {
    const entries = parseUserDictionary(
        '["привет", {"word": "Крокозябры", "lemma": "крокозябра", "tag": "NOUN,inan"} , 42, null]',
    );
    assert.deepEqual(entries, [
        { word: "привет" },
        { word: "крокозябры", lemma: "крокозябра", tag: "NOUN,inan" },
    ]);
});

test("parseUserDictionary: пустой объект без word отбрасывается", () => {
    assert.deepEqual(parseUserDictionary('[{"lemma":"x"},{"word":""},""]'), []);
});

test("serializeUserDictionary: строки остаются строками, основа — объектом", () => {
    const out = serializeUserDictionary([
        { word: "привет" },
        { word: "крокозябры", lemma: "крокозябра", tag: "NOUN" },
    ]);
    assert.deepEqual(JSON.parse(out), [
        "привет",
        { word: "крокозябры", lemma: "крокозябра", tag: "NOUN" },
    ]);
});

test("serialize/parseUserDictionary: round-trip", () => {
    const entries = [
        { word: "привет" },
        { word: "крокозябры", lemma: "крокозябра", tag: "NOUN,inan" },
    ];
    assert.deepEqual(parseUserDictionary(serializeUserDictionary(entries)), entries);
});

// ─── Реальные данные (data/morph) — если загружены ──────────────────

const dir = join(process.cwd(), "data", "morph");
const hasData = existsSync(join(dir, "words.dawg"));

function loadMorph() {
    const data: MorphologyData = {
        words: new Uint8Array(readFileSync(join(dir, "words.dawg"))),
        paradigms: new Uint8Array(readFileSync(join(dir, "paradigms.array"))),
        suffixes: JSON.parse(readFileSync(join(dir, "suffixes.json"), "utf8")),
        gramtab: JSON.parse(readFileSync(join(dir, "gramtab-opencorpora-int.json"), "utf8")),
        grammemes: JSON.parse(readFileSync(join(dir, "grammemes.json"), "utf8")),
        meta: JSON.parse(readFileSync(join(dir, "meta.json"), "utf8")),
    };
    return createMorphAnalyzer(data);
}

test("resolveUserEntry: неизвестное слово → определимая форма (основа+характеристики)", { skip: !hasData }, () => {
    const morph = loadMorph();
    const res = resolveUserEntry(morph, "Крокозябры");
    assert.equal(res.kind, "determined");
    if (res.kind !== "determined") return;
    assert.equal(res.entry.word, "крокозябры");
    assert.equal(res.entry.lemma, "крокозябра");
    assert.equal(res.entry.tag?.split(/[,\s]/)[0], "NOUN");
});

test("resolveUserEntry: несколько разборов → сомнительная форма", { skip: !hasData }, () => {
    const morph = loadMorph();
    const res = resolveUserEntry(morph, "стали");
    assert.equal(res.kind, "ambiguous");
    if (res.kind !== "ambiguous") return;
    const lemmas = res.options.map((o) => o.lemma).sort();
    assert.ok(lemmas.includes("стать"), JSON.stringify(lemmas));
    assert.ok(lemmas.includes("сталь"), JSON.stringify(lemmas));
});

test("resolveUserEntry: без морфологии / без разбора → неопределимая форма", { skip: !hasData }, () => {
    const morph = loadMorph();
    assert.equal(resolveUserEntry(null, "чтото").kind, "undetermined");
    assert.equal(resolveUserEntry(morph, "ыы").kind, "undetermined");
});

test("expandUserEntry: восстанавливает все формы из леммы", { skip: !hasData }, () => {
    const morph = loadMorph();
    const forms = expandUserEntry(morph, {
        word: "крокозябры",
        lemma: "крокозябра",
        tag: "NOUN,inan,femn,Sgtm sing,gent",
    });
    for (const expected of ["крокозябра", "крокозябры", "крокозябру", "крокозябре"]) {
        assert.ok(forms.includes(expected), `${expected} в ${JSON.stringify(forms)}`);
    }
});

test("expandUserEntry: запись «как есть» → только сама форма", { skip: !hasData }, () => {
    const morph = loadMorph();
    assert.deepEqual(expandUserEntry(morph, { word: "крокозябры" }), ["крокозябры"]);
});

test("SpellcheckerCore: пользовательский словарь распознаёт формы из основы", { skip: !hasData }, () => {
    const core = new SpellcheckerCore(false, false, false);
    core.setMorphology(loadMorph());
    core.setUserDictionary([
        { word: "крокозябры", lemma: "крокозябра", tag: "NOUN,inan,femn,Sgtm sing,gent" },
        { word: "фуфлофуфло" },
    ]);

    assert.equal(core.isWordValid("крокозябры"), true);
    assert.equal(core.isWordValid("крокозябру"), true);
    assert.equal(core.isWordValid("крокозябра"), true);
    assert.equal(core.isWordValid("фуфлофуфло"), true);

    // «Как есть» — только точная форма, без восстановления.
    assert.equal(core.isWordValid("фуфлофуфлы"), false);
});

test("SpellcheckerCore: setMorphology пересобирает формы после загрузки морфологии", { skip: !hasData }, () => {
    const core = new SpellcheckerCore(false, false, false);
    core.setUserDictionary([
        { word: "крокозябры", lemma: "крокозябра", tag: "NOUN,inan,femn,Sgtm sing,gent" },
    ]);
    // Без морфологии формы ещё не развёрнуты — известна только введённая форма.
    assert.equal(core.isWordValid("крокозябры"), true);
    assert.equal(core.isWordValid("крокозябру"), false);

    core.setMorphology(loadMorph());
    assert.equal(core.isWordValid("крокозябру"), true);
});

test("SpellcheckerCore: добавление «валидное» распознаёт все формы", { skip: !hasData }, () => {
    const morph = loadMorph();
    const res = resolveUserEntry(morph, "валидное");
    assert.equal(res.kind, "determined");
    if (res.kind !== "determined") return;
    assert.equal(res.entry.lemma, "валидный");

    const core = new SpellcheckerCore(false, false, false);
    core.setMorphology(morph);
    core.addUserDictionaryEntry(res.entry);
    for (const word of [
        "валидное", "валидного", "валидному", "валидном",
        "валидный", "валидная", "валидные",
    ]) {
        assert.equal(core.isWordValid(word), true, word);
    }
    // Из предсказанной парадигмы не должно быть «мусорных» форм.
    assert.equal(core.isWordValid("валидныть"), false);
});

test("SpellcheckerCore: легаси-записи «как есть» мигрируют только с однозначным окончанием", { skip: !hasData }, () => {
    const core = new SpellcheckerCore(false, false, false);
    // Так хранились слова до появления функции «основа+характеристики».
    core.setUserDictionary([
        { word: "валидное" },   // -ое → прилагательное, мигрирует
        { word: "валидны" },    // -ы → неоднозначно, НЕ мигрирует
        { word: "ыы" },         // неопределимо, остаётся «как есть»
    ]);
    core.setMorphology(loadMorph());
    assert.equal(core.upgradeUserDictionary(), true);

    const entries = core.getUserEntries();
    assert.equal(entries[0].lemma, "валидный");
    assert.equal(entries[1].lemma, undefined);
    assert.equal(entries[2].lemma, undefined);

    for (const word of ["валидное", "валидному", "валидным", "валидные", "валидных", "валидном"]) {
        assert.equal(core.isWordValid(word), true, word);
    }
    // Из-за короткого неоднозначного окончания мнимые формы не появляются.
    assert.equal(core.isWordValid("валидон"), false);
});
