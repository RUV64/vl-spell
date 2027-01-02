import assert from "node:assert/strict";
import test from "node:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { Tag } from "../src/core/morphology/tag";
import { createMorphAnalyzer, reshapeSuggestions, checkGrammar, parseParadigms, normalizeMeta, defaultSubstitutes, type MorphologyData } from "../src/core/morphology";
import { SpellcheckerCore } from "../src/core/spellchecker-core";

// ─── Синтетические данные (без DAWG) ────────────────────────────────

test("parseParadigms разбирает LE uint16", () => {
    // count=1, para: len=2, значения [0,1,2,3, 0,0]
    const bytes = new Uint8Array([
        1, 0, // count
        6, 0, // len
        0, 0, 1, 0, 2, 0, 3, 0, 0, 0, 0, 0,
    ]);
    const paradigms = parseParadigms(bytes);
    assert.equal(paradigms.length, 1);
    assert.deepEqual(Array.from(paradigms[0]), [0, 1, 2, 3, 0, 0]);
});

test("Tag: POS, граммемы, продуктивность, редкие падежи", () => {
    const tag = new Tag("NOUN,anim,masc sing,nomn");
    assert.equal(tag.pos, "NOUN");
    assert.ok(tag.grammemes.has("sing"));
    assert.ok(tag.grammemes.has("nomn"));
    assert.equal(tag.isProductive(), true);
    assert.equal(new Tag("PREP").isProductive(), false);

    const fixed = Tag.fixRareCases(new Set(["loc2", "gen2"]));
    assert.deepEqual([...fixed].sort(), ["gent", "loct"]);
});

// ─── Реальные данные (data/morph) — если загружены ──────────────────

const dir = join(process.cwd(), "data", "morph");
const hasData = existsSync(join(dir, "words.dawg"));

function loadData(): MorphologyData {
    return {
        words: new Uint8Array(readFileSync(join(dir, "words.dawg"))),
        paradigms: new Uint8Array(readFileSync(join(dir, "paradigms.array"))),
        suffixes: JSON.parse(readFileSync(join(dir, "suffixes.json"), "utf8")),
        gramtab: JSON.parse(readFileSync(join(dir, "gramtab-opencorpora-int.json"), "utf8")),
        grammemes: JSON.parse(readFileSync(join(dir, "grammemes.json"), "utf8")),
        meta: JSON.parse(readFileSync(join(dir, "meta.json"), "utf8")),
    };
}

test("морфология: словарь читается, известные слова находятся", { skip: !hasData }, () => {
    const morph = createMorphAnalyzer(loadData());

    assert.equal(morph.isKnown("привет"), true);
    assert.equal(morph.isKnown("котёнок"), true);
    assert.equal(morph.isKnown("абракадабракс"), false);

    const стали = morph.parse("стали");
    assert.ok(стали.some((p) => p.normalForm === "стать" && p.tag.pos === "VERB"));
    assert.ok(стали.some((p) => p.normalForm === "сталь" && p.tag.pos === "NOUN"));

    // ё через е
    const мед = morph.parse("мед");
    assert.ok(мед.some((p) => p.normalForm === "мёд"));
});

test("морфология: склонение", { skip: !hasData }, () => {
    const morph = createMorphAnalyzer(loadData());
    const стол = morph.parse("стол").find((p) => p.tag.pos === "NOUN");
    assert.ok(стол);

    const plural = morph.inflect(стол!, new Set(["plur", "nomn"]));
    assert.equal(plural?.word, "столы");

    const datv = morph.inflect(стол!, new Set(["sing", "datv"]));
    assert.equal(datv?.word, "столу");
});

test("морфология: соответствие golden-сэмплу", { skip: !hasData }, () => {
    const morph = createMorphAnalyzer(loadData());
    const sample = JSON.parse(readFileSync(join(dir, "sample.json"), "utf8")) as Record<string, Array<{ normal_form: string; tag: string }>>;

    for (const [word, expected] of Object.entries(sample)) {
        const got = new Set(morph.parse(word).map((p) => `${p.normalForm}|${p.tag.raw}`));
        for (const e of expected) {
            assert.ok(got.has(`${e.normal_form}|${e.tag}`), `${word}: нет разбора ${e.normal_form}|${e.tag}`);
        }
    }
});

test("морфология: предсказание неизвестного слова", { skip: !hasData }, () => {
    const morph = createMorphAnalyzer(loadData());
    // Выдуманное слово с типичным суффиксом должно получить продуктивный разбор.
    const parses = morph.parse("глокая");
    assert.ok(parses.length > 0);
    assert.ok(parses.some((p) => p.tag.pos === "ADJF" || p.tag.pos === "NOUN"));
});

test("морфология: подсказки в нужной форме", { skip: !hasData }, () => {
    const morph = createMorphAnalyzer(loadData());
    // «картины» — форма мн.ч. им.п.; подсказку «картина» приводим к той же форме.
    const out = reshapeSuggestions(morph, "картины", ["картина"]);
    assert.ok(out.includes("картины"), JSON.stringify(out));
});

test("морфология: валидация слов через OpenCorpora", { skip: !hasData }, () => {
    const core = new SpellcheckerCore(false, false, false);
    core.morphology = createMorphAnalyzer(loadData());

    assert.equal(core.isWordValid("ёжик"), true);
    assert.equal(core.isWordValid("котёнок"), true);
    assert.equal(core.isWordValid("абракадабракс"), false);
});

test("грамматика: согласование прилагательного с существительным", { skip: !hasData }, () => {
    const morph = createMorphAnalyzer(loadData());
    const issues = checkGrammar(morph, "красивая стол стоит.");
    const adj = issues.find((i) => i.kind === "agreement-adj-noun");
    assert.ok(adj, JSON.stringify(issues));
    assert.ok(adj!.replacements.includes("красивый"), JSON.stringify(adj));
});

test("грамматика: замена сохраняет регистр слова", { skip: !hasData }, () => {
    const morph = createMorphAnalyzer(loadData());
    const cap = checkGrammar(morph, "Красивая стол стоит.").find((i) => i.kind === "agreement-adj-noun");
    assert.equal(cap?.replacements[0], "Красивый");
    const upper = checkGrammar(morph, "КРАСИВАЯ стол стоит.").find((i) => i.kind === "agreement-adj-noun");
    assert.equal(upper?.replacements[0], "КРАСИВЫЙ");
});

test("грамматика: омонимия рода/падежа не даёт ложного срабатывания", { skip: !hasData }, () => {
    const morph = createMorphAnalyzer(loadData());
    // «валидного написания» — форма род. падежа омонимична м./ср. роду, верна.
    const issues = checkGrammar(morph, "составного валидного написания");
    assert.ok(
        !issues.some((i) => i.kind === "agreement-adj-noun"),
        JSON.stringify(issues),
    );
});

test("грамматика: указательное «это» — не согласование прилагательного", { skip: !hasData }, () => {
    const morph = createMorphAnalyzer(loadData());
    const issues = checkGrammar(morph, "это материал для проверок.");
    assert.ok(
        !issues.some((i) => i.kind === "agreement-adj-noun" && i.word === "это"),
        JSON.stringify(issues),
    );
});

test("грамматика: проблемы без замены не предлагаются", { skip: !hasData }, () => {
    const morph = createMorphAnalyzer(loadData());
    const issues = checkGrammar(morph, "составного валидного написания");
    assert.deepEqual(issues.filter((i) => i.replacements.length === 0), []);
});

test("грамматика: согласование числительного с существительным", { skip: !hasData }, () => {
    const morph = createMorphAnalyzer(loadData());
    const issues = checkGrammar(morph, "5 книга лежит.");
    const num = issues.find((i) => i.kind === "agreement-num-noun");
    assert.ok(num, JSON.stringify(issues));
    assert.equal(num!.replacements[0], "5 книг");
});

test("грамматика: пропущенная запятая перед «а»", { skip: !hasData }, () => {
    const morph = createMorphAnalyzer(loadData());
    const issues = checkGrammar(morph, "Я пришёл а он ушёл.");
    const p = issues.find((i) => i.kind === "punctuation");
    assert.ok(p, JSON.stringify(issues));
    assert.deepEqual(p!.replacements, [", "]);
});

test("грамматика: согласование сказуемого (прош. время)", { skip: !hasData }, () => {
    const morph = createMorphAnalyzer(loadData());
    const issues = checkGrammar(morph, "Мальчик пошла домой.");
    const sp = issues.find((i) => i.kind === "agreement-subject-predicate");
    assert.ok(sp, JSON.stringify(issues));
    assert.equal(sp!.replacements[0], "пошёл");
});

test("грамматика: числительное словом", { skip: !hasData }, () => {
    const morph = createMorphAnalyzer(loadData());
    const issues = checkGrammar(morph, "пять книга лежит.");
    const num = issues.find((i) => i.kind === "agreement-num-noun");
    assert.ok(num, JSON.stringify(issues));
    assert.equal(num!.replacements[0], "пять книг");
});

test("грамматика: запятая перед «что»", { skip: !hasData }, () => {
    const morph = createMorphAnalyzer(loadData());
    const issues = checkGrammar(morph, "Я знаю что он придёт.");
    const p = issues.find((i) => i.kind === "punctuation" && i.word.toLowerCase() === "что");
    assert.ok(p, JSON.stringify(issues));
});

test("грамматика: исключения подавляют проблемы", { skip: !hasData }, () => {
    const morph = createMorphAnalyzer(loadData());
    const text = "пять книга лежит.";
    assert.ok(checkGrammar(morph, text).length > 0);
    assert.deepEqual(checkGrammar(morph, text, new Set(["пять книга"])), []);
});

test("грамматика: тумблеры отключают правила", { skip: !hasData }, () => {
    const morph = createMorphAnalyzer(loadData());
    const text = "пять книга лежит.";
    assert.ok(checkGrammar(morph, text).length > 0);
    assert.deepEqual(checkGrammar(morph, text, undefined, { "agreement-num-noun": false }), []);
});

test("грамматика: корректные предложения без ложных срабатываний", { skip: !hasData }, () => {
    const morph = createMorphAnalyzer(loadData());
    for (const text of [
        "Мальчик пошёл домой.",
        "Дети пришли поздно.",
        "Мы купили 5 книг.",
        "Взяли пять книг.",
        "Я знаю, что он придёт.",
        "Он пришёл, а она ушла.",
        "Работа была быстрой.",
        "Мальчик, читающий книгу, сидел.",
        "Стоящий на углу дом старый.",
        "Он человек известный.",
    ]) {
        assert.deepEqual(checkGrammar(morph, text), [], `ложное срабатывание: "${text}"`);
    }
});

test("морфология: неизвестное короткое слово — UNKN, лексема = сам разбор", { skip: !hasData }, () => {
    const morph = createMorphAnalyzer(loadData());
    const u = morph.parse("ыы")[0];
    assert.equal(u.tag.pos, "UNKN");
    assert.equal(u.paraId, -1);
    assert.equal(morph.getLexeme(u).length, 1);
});

test("морфология: лексема и редкий падеж", { skip: !hasData }, () => {
    const morph = createMorphAnalyzer(loadData());
    const стол = morph.parse("стол").find((p) => p.tag.pos === "NOUN");
    assert.ok(стол);
    assert.ok(morph.getLexeme(стол!).length >= 10);
    const rare = morph.inflect(стол!, new Set(["loc2"]));
    assert.ok(rare && rare.word.startsWith("стол"));
});

test("морфология: предсказанный разбор имеет пониженный score", { skip: !hasData }, () => {
    const morph = createMorphAnalyzer(loadData());
    const p = morph.parse("глокая")[0];
    assert.ok(p.score < 1 && p.score > 0);
});

test("морфология: предсказание по окончанию выбирает прилагательное", { skip: !hasData }, () => {
    const morph = createMorphAnalyzer(loadData());
    const n = morph.parse("валидное")[0];
    assert.equal(n.tag.pos, "ADJF");
    assert.equal(n.normalForm, "валидный");
    assert.equal(morph.parse("пушистый")[0].tag.pos, "ADJF");
});

test("грамматика: числительное 11–14", { skip: !hasData }, () => {
    const morph = createMorphAnalyzer(loadData());
    const issues = checkGrammar(morph, "11 книга лежит.");
    const num = issues.find((i) => i.kind === "agreement-num-noun");
    assert.equal(num?.replacements[0], "11 книг");
});

test("грамматика: цепочка прилагательных", { skip: !hasData }, () => {
    const morph = createMorphAnalyzer(loadData());
    const issues = checkGrammar(morph, "красивая новый стол");
    assert.ok(issues.some((i) => i.kind === "agreement-adj-noun"));
});

test("грамматика: падеж после предлога", { skip: !hasData }, () => {
    const morph = createMorphAnalyzer(loadData());
    const issues = checkGrammar(morph, "без красивый дом");
    const prep = issues.find((i) => i.kind === "agreement-prep-noun");
    assert.ok(prep, JSON.stringify(issues));
    assert.equal(prep!.replacements[0], "красивого дома");
});

test("грамматика: предлог + существительное (дательный)", { skip: !hasData }, () => {
    const morph = createMorphAnalyzer(loadData());
    const issues = checkGrammar(morph, "к новый дом");
    const prep = issues.find((i) => i.kind === "agreement-prep-noun");
    assert.ok(prep, JSON.stringify(issues));
    assert.equal(prep!.replacements[0], "новому дому");
});

test("грамматика: предлог не трогает верные формы, местоимения и неизменяемые", { skip: !hasData }, () => {
    const morph = createMorphAnalyzer(loadData());
    for (const text of [
        "около дома", "к дому", "без проблем", "над столом",
        "между домами", "при школе", "у меня", "для проверок",
        "из-за угла", "из-под стола", "для дома", "благодаря помощи",
        "согласно приказу", "вопреки ожиданиям", "мимо дома",
        "между ними", "перед нами", "над нами", "вместо ответа",
    ]) {
        assert.ok(
            !checkGrammar(morph, text).some((i) => i.kind === "agreement-prep-noun"),
            `ложное срабатывание: "${text}"`,
        );
    }
});

test("грамматика: предлог не связывает слова через запятую/перенос", { skip: !hasData }, () => {
    const morph = createMorphAnalyzer(loadData());
    for (const text of ["без красивый, дом", "без красивый\nдом"]) {
        assert.ok(
            !checkGrammar(morph, text).some((i) => i.kind === "agreement-prep-noun"),
            `ложное срабатывание: ${JSON.stringify(text)}`,
        );
    }
});

test("грамматика: тумблер предлога отключает правило", { skip: !hasData }, () => {
    const morph = createMorphAnalyzer(loadData());
    const issues = checkGrammar(morph, "без красивый дом", undefined, { "agreement-prep-noun": false });
    assert.ok(!issues.some((i) => i.kind === "agreement-prep-noun"), JSON.stringify(issues));
});

test("грамматика: запятая после вводного слова в начале предложения", { skip: !hasData }, () => {
    const morph = createMorphAnalyzer(loadData());
    const issues = checkGrammar(morph, "Итак начнём.");
    const intro = issues.find((i) => i.kind === "punctuation-introductory");
    assert.ok(intro, JSON.stringify(issues));
    assert.deepEqual(intro!.replacements, [", "]);
});

test("грамматика: вводное слово с запятой не трогается", { skip: !hasData }, () => {
    const morph = createMorphAnalyzer(loadData());
    for (const text of ["Итак, начнём.", "Сегодня, например, дождь."]) {
        assert.ok(
            !checkGrammar(morph, text).some((i) => i.kind === "punctuation-introductory"),
            `ложное срабатывание: "${text}"`,
        );
    }
});

test("грамматика: вводное слово в середине фразы", { skip: !hasData }, () => {
    const morph = createMorphAnalyzer(loadData());
    const issues = checkGrammar(morph, "Он кстати ушёл.");
    const intro = issues.find((i) => i.kind === "punctuation-introductory");
    assert.ok(intro, JSON.stringify(issues));
    assert.deepEqual(intro!.replacements, [", кстати, "]);

    // С запятыми с двух сторон — не трогается.
    assert.ok(
        !checkGrammar(morph, "Он, кстати, ушёл.").some((i) => i.kind === "punctuation-introductory"),
    );
    // Одна запятая уже есть — добавляется вторая.
    assert.ok(
        checkGrammar(morph, "Он, кстати ушёл.").some((i) => i.kind === "punctuation-introductory"),
    );
});

test("грамматика: однородные прилагательные с повторяющимся «и»", { skip: !hasData }, () => {
    const morph = createMorphAnalyzer(loadData());
    const issues = checkGrammar(morph, "Флаг и красный и зелёный.");
    const hom = issues.find((i) => i.kind === "punctuation-homogeneous");
    assert.ok(hom, JSON.stringify(issues));
    assert.deepEqual(hom!.replacements, [", "]);

    // Одиночный союз и союз между частями предложения — не трогаются.
    for (const text of ["Красный и зелёный флаг.", "Он пришёл и она ушла."]) {
        assert.ok(
            !checkGrammar(morph, text).some((i) => i.kind === "punctuation-homogeneous"),
            `ложное срабатывание: "${text}"`,
        );
    }
});

test("грамматика: деепричастие выделяется запятой", { skip: !hasData }, () => {
    const morph = createMorphAnalyzer(loadData());
    const issues = checkGrammar(morph, "Он шёл напевая песню.");
    const ger = issues.find((i) => i.kind === "punctuation-gerund");
    assert.ok(ger, JSON.stringify(issues));
    assert.deepEqual(ger!.replacements, [", "]);
});

test("грамматика: деепричастие-наречие и «не» + деепричастие не трогаются", { skip: !hasData }, () => {
    const morph = createMorphAnalyzer(loadData());
    for (const text of ["Он читал лёжа.", "Он ушёл не прощаясь.", "Он вошёл, улыбаясь."]) {
        assert.ok(
            !checkGrammar(morph, text).some((i) => i.kind === "punctuation-gerund"),
            `ложное срабатывание: "${text}"`,
        );
    }
});

test("грамматика: причастный оборот после слова обособляется", { skip: !hasData }, () => {
    const morph = createMorphAnalyzer(loadData());
    const issues = checkGrammar(morph, "Мальчик читающий книгу сидел.");
    const part = issues.find((i) => i.kind === "punctuation-participle");
    assert.ok(part, JSON.stringify(issues));
    assert.deepEqual(part!.replacements, [", читающий книгу, "]);
});

test("грамматика: причастный оборот в конце предложения", { skip: !hasData }, () => {
    const morph = createMorphAnalyzer(loadData());
    const issues = checkGrammar(morph, "Витя купил книгу рассказывающую о войне.");
    const part = issues.find((i) => i.kind === "punctuation-participle");
    assert.ok(part, JSON.stringify(issues));
    assert.deepEqual(part!.replacements, [", рассказывающую о войне"]);
});

test("грамматика: однородные существительные и глаголы", { skip: !hasData }, () => {
    const morph = createMorphAnalyzer(loadData());
    assert.ok(checkGrammar(morph, "и хлеб и молоко").some((i) => i.kind === "punctuation-homogeneous"));
    assert.ok(checkGrammar(morph, "и читал и писал").some((i) => i.kind === "punctuation-homogeneous"));
});

test("грамматика: обращение в начале предложения", { skip: !hasData }, () => {
    const morph = createMorphAnalyzer(loadData());
    const issues = checkGrammar(morph, "Маша иди сюда.");
    const addr = issues.find((i) => i.kind === "punctuation-address");
    assert.ok(addr, JSON.stringify(issues));
    assert.deepEqual(addr!.replacements, [", "]);

    // Подлежащее при утверждении — не обращение.
    assert.ok(
        !checkGrammar(morph, "Маша пришла домой.").some((i) => i.kind === "punctuation-address"),
    );
});

test("грамматика: деепричастный оборот закрывается запятой", { skip: !hasData }, () => {
    const morph = createMorphAnalyzer(loadData());
    for (const text of ["Напевая песню он шёл.", "Он, напевая песню шёл."]) {
        const g = checkGrammar(morph, text).find((i) => i.kind === "punctuation-gerund");
        assert.ok(g, text);
        assert.deepEqual(g!.replacements, [", "]);
    }
    assert.ok(
        !checkGrammar(morph, "Напевая песню, он шёл.").some((i) => i.kind === "punctuation-gerund"),
    );
});

test("грамматика: тире в «X — это Y»", { skip: !hasData }, () => {
    const morph = createMorphAnalyzer(loadData());
    const dash = checkGrammar(morph, "Москва это город.").find((i) => i.kind === "punctuation-dash");
    assert.ok(dash, JSON.stringify(checkGrammar(morph, "Москва это город.")));
    assert.deepEqual(dash!.replacements, [" — "]);

    for (const text of ["Он это сделал.", "Это город."]) {
        assert.ok(
            !checkGrammar(morph, text).some((i) => i.kind === "punctuation-dash"),
            `ложное срабатывание: "${text}"`,
        );
    }
});

test("грамматика: причастный оборот со сказуемым-прилагательным", { skip: !hasData }, () => {
    const morph = createMorphAnalyzer(loadData());
    const part = checkGrammar(morph, "Дом стоящий на углу красив.").find((i) => i.kind === "punctuation-participle");
    assert.ok(part, JSON.stringify(checkGrammar(morph, "Дом стоящий на углу красив.")));
    assert.deepEqual(part!.replacements, [", стоящий на углу, "]);
});

test("грамматика: предлог с местоимением-прилагательным", { skip: !hasData }, () => {
    const morph = createMorphAnalyzer(loadData());
    assert.ok(
        !checkGrammar(morph, "у моего дома").some((i) => i.kind === "agreement-prep-noun"),
    );
});

test("грамматика: двоеточие перед перечислением (эксперим.)", { skip: !hasData }, () => {
    const morph = createMorphAnalyzer(loadData());
    const text = "Таковы результаты, выводы, задачи и цели.";
    assert.ok(
        checkGrammar(morph, text, undefined, { "punctuation-colon": true })
            .some((i) => i.kind === "punctuation-colon"),
    );
    // По умолчанию правило выключено.
    assert.ok(
        !checkGrammar(morph, text, undefined, { "punctuation-colon": false })
            .some((i) => i.kind === "punctuation-colon"),
    );
});

test("грамматика: «-тся» после модального слова", { skip: !hasData }, () => {
    const morph = createMorphAnalyzer(loadData());
    const t = checkGrammar(morph, "Он будет учится.").find((i) => i.kind === "verb-tsya");
    assert.ok(t, JSON.stringify(checkGrammar(morph, "Он будет учится.")));
    assert.deepEqual(t!.replacements, ["ться"]);
    for (const text of ["Он будет учиться.", "Он учится.", "Она учится."]) {
        assert.ok(!checkGrammar(morph, text).some((i) => i.kind === "verb-tsya"), text);
    }
});

test("грамматика: управление предлогом", { skip: !hasData }, () => {
    const morph = createMorphAnalyzer(loadData());
    const g1 = checkGrammar(morph, "Он уверен за результат.").find((i) => i.kind === "government");
    assert.ok(g1, JSON.stringify(checkGrammar(morph, "Он уверен за результат.")));
    assert.deepEqual(g1!.replacements, ["в результате"]);

    const g2 = checkGrammar(morph, "Поступил согласно с законом.").find((i) => i.kind === "government");
    assert.ok(g2, JSON.stringify(checkGrammar(morph, "Поступил согласно с законом.")));
    assert.deepEqual(g2!.replacements, ["закону"]);

    for (const text of ["Он уверен в результате.", "Поступил согласно закону."]) {
        assert.ok(!checkGrammar(morph, text).some((i) => i.kind === "government"), text);
    }
});

test("грамматика: причастный оборот перед союзом", { skip: !hasData }, () => {
    const morph = createMorphAnalyzer(loadData());
    const issues = checkGrammar(morph, "Он взял книгу написанную вчера и ушёл.");
    const part = issues.find((i) => i.kind === "punctuation-participle");
    assert.ok(part, JSON.stringify(issues));
    assert.deepEqual(part!.replacements, [", написанную вчера, "]);
});

test("грамматика: причастие не даёт ложных срабатываний", { skip: !hasData }, () => {
    const morph = createMorphAnalyzer(loadData());
    for (const text of [
        "Мальчик, читающий книгу, сидел.",   // уже обособлено
        "Стоящий на углу дом старый.",        // оборот перед словом
        "Он человек известный.",              // одиночное причастие-сказуемое
    ]) {
        assert.ok(
            !checkGrammar(morph, text).some((i) => i.kind === "punctuation-participle"),
            `ложное срабатывание: "${text}"`,
        );
    }
});

test("грамматика: причастие с дополнением не путается с прилагательным", { skip: !hasData }, () => {
    const morph = createMorphAnalyzer(loadData());
    const issues = checkGrammar(morph, "Мальчик читающий книгу сидел.");
    assert.ok(
        !issues.some((i) => i.kind === "agreement-adj-noun"),
        JSON.stringify(issues),
    );
});

test("грамматика: запятая перед «который»", { skip: !hasData }, () => {
    const morph = createMorphAnalyzer(loadData());
    const issues = checkGrammar(morph, "Дом который стоит на углу старый.");
    assert.ok(issues.some((i) => i.kind === "punctuation"));
});

test("грамматика: составной союз не даёт ложной запятой", { skip: !hasData }, () => {
    const morph = createMorphAnalyzer(loadData());
    const issues = checkGrammar(morph, "Я устал потому что шёл долго.");
    assert.ok(!issues.some((i) => i.kind === "punctuation"), JSON.stringify(issues));
});

test("морфология: длинное слово без кандидатов — UNKN", { skip: !hasData }, () => {
    const morph = createMorphAnalyzer(loadData());
    assert.equal(morph.parse("ъъъъ")[0].tag.pos, "UNKN");
});

test("морфология: лексема предсказанного разбора", { skip: !hasData }, () => {
    const morph = createMorphAnalyzer(loadData());
    const p = morph.parse("глокая")[0];
    assert.ok(morph.getLexeme(p).length >= 1);
});

test("normalizeMeta: массив пар и объект", () => {
    assert.deepEqual(normalizeMeta([["a", 1], ["b", 2]]), { a: 1, b: 2 });
    assert.deepEqual(normalizeMeta({ x: 1 }), { x: 1 });
    assert.deepEqual(normalizeMeta(null), {});
});

test("defaultSubstitutes: е→ё", () => {
    assert.equal(defaultSubstitutes().get("е"), "ё");
});

test("parseParadigms: пусто", () => {
    assert.deepEqual(parseParadigms(new Uint8Array([0, 0])), []);
});

test("морфология: inflect одну форму и null", { skip: !hasData }, () => {
    const morph = createMorphAnalyzer(loadData());
    const стол = morph.parse("стол").find((p) => p.tag.pos === "NOUN");
    assert.equal(morph.inflect(стол!, new Set(["sing", "nomn"]))?.word, "стол");
    assert.equal(morph.inflect(стол!, new Set(["perf"])), null);
});

test("морфология: пустая строка — UNKN", { skip: !hasData }, () => {
    const morph = createMorphAnalyzer(loadData());
    assert.equal(morph.parse("")[0].tag.pos, "UNKN");
});
