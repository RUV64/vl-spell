#!/usr/bin/env node
/**
 * Локальная проверка готовности к заявке в Obsidian Community Plugins.
 *
 * Что проверяет:
 *   • обязательные файлы в корне репозитория;
 *   • поля manifest.json (id, name, version, minAppVersion, description);
 *   • согласованность manifest.json и versions.json;
 *   • вшиваемые в main.js ассеты (словарь Hunspell и частотный список);
 *   • наличие собранных артефактов текущей версии в release/.
 *
 * Запуск: pnpm run submission:check (после pnpm run build)
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const errors = [];
const warnings = [];

function fail(message) {
	errors.push(message);
}

function warn(message) {
	warnings.push(message);
}

function readJson(name) {
	return JSON.parse(readFileSync(join(root, name), 'utf8'));
}

// ─── Обязательные файлы ──────────────────────────────────────────────
for (const name of ['README.md', 'LICENSE', 'manifest.json', 'versions.json']) {
	if (!existsSync(join(root, name))) fail(`нет обязательного файла: ${name}`);
}

const manifest = readJson('manifest.json');
const versions = readJson('versions.json');

// ─── manifest.json ───────────────────────────────────────────────────
if (!/^[a-z0-9-]+$/.test(manifest.id)) {
	fail(`manifest.id должен содержать только строчные латинские буквы, цифры и дефис: ${manifest.id}`);
}
if (manifest.id.includes('obsidian') || manifest.id.endsWith('plugin')) {
	fail('manifest.id не должен содержать "obsidian" или заканчиваться на "plugin"');
}
if (/obsidian|plugin|obsi|sidian|^ob/i.test(manifest.name)) {
	fail(`manifest.name не должен содержать "Obsidian"/"Plugin" или их части: ${manifest.name}`);
}
if (!/^\d+\.\d+\.\d+$/.test(manifest.version)) {
	fail(`manifest.version должен быть в формате x.y.z: ${manifest.version}`);
}
if (!/^\d+\.\d+\.\d+$/.test(manifest.minAppVersion)) {
	fail(`manifest.minAppVersion должен быть в формате x.y.z: ${manifest.minAppVersion}`);
}

const description = manifest.description ?? '';
if (description.length < 10 || description.length > 250) {
	fail(`manifest.description должен быть от 10 до 250 символов: ${description.length}`);
}
if (!/[.!?]$/.test(description.trim())) {
	fail('manifest.description должен заканчиваться точкой');
}
if (/\p{Extended_Pictographic}/u.test(description)) {
	fail('manifest.description не должен содержать эмодзи');
}
if (/obsidian/i.test(description)) {
	fail('manifest.description не должен содержать слово "Obsidian" — оно подразумевается каталогом');
}
if (/\b(this\s+(obsidian\s+)?(plugin|tool|extension|add-?on|mod)\b|an?\s+(obsidian\s+)?plugin\s+(that|for|to|which)\b)/i.test(description)) {
	fail('manifest.description не должен ссылаться на сам плагин ("this plugin")');
}
if (description.trim().toLowerCase().startsWith(manifest.name.trim().toLowerCase())) {
	fail('manifest.description не должен начинаться с имени плагина');
}
if (versions[manifest.version] !== manifest.minAppVersion) {
	fail(
		`versions.json[${manifest.version}] должен совпадать с minAppVersion ` +
		`(${versions[manifest.version]} != ${manifest.minAppVersion})`
	);
}

// ─── Ассеты, вшиваемые в main.js ─────────────────────────────────────
for (const name of [
	'assets/ru_RU.aff.gz', 'assets/ru_RU.dic.gz', 'assets/en_US.aff.gz', 'assets/en_US.dic.gz',
	'assets/ru_freq.txt.gz', 'assets/surnames.txt.gz', 'assets/extra.txt.gz', 'assets/prediction.bin.gz',
]) {
	if (!existsSync(join(root, name))) fail(`нет вшиваемого ассета: ${name}`);
}

// ─── Артефакты релиза ────────────────────────────────────────────────
const releaseDir = join(root, 'release', `vl-spell-v.${manifest.version}`);
const pluginDir = join(releaseDir, manifest.id);
for (const name of ['main.js', 'manifest.json', 'styles.css']) {
	const path = join(pluginDir, name);
	if (!existsSync(path)) {
		fail(`нет артефакта релиза: release/vl-spell-v.${manifest.version}/${manifest.id}/${name}`);
	}
}
const zipPath = join(root, 'release', `vl-spell-v.${manifest.version}.zip`);
if (!existsSync(zipPath)) {
	warn(`нет zip-архива: release/vl-spell-v.${manifest.version}.zip`);
}

const mainJs = join(pluginDir, 'main.js');
const mainSize = existsSync(mainJs) ? statSync(mainJs).size : 0;

console.log('Проверка заявки в Community Plugins');
console.log(`  id:              ${manifest.id}`);
console.log(`  name:            ${manifest.name}`);
console.log(`  version:         ${manifest.version}`);
console.log(`  minAppVersion:   ${manifest.minAppVersion}`);
console.log(`  description:     ${description.length} символов`);
console.log(`  main.js:         ${(mainSize / 1024).toFixed(0)} КиБ`);
console.log(`  repo:            ${process.env.GITHUB_REPOSITORY || 'RUV64/vl-spell'}`);

for (const message of warnings) console.warn(`  warning: ${message}`);
if (errors.length > 0) {
	for (const message of errors) console.error(`  error: ${message}`);
	process.exit(1);
}

console.log('  OK: обязательные проверки пройдены');
