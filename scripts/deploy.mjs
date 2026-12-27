#!/usr/bin/env node
/**
 * Деплой собранного плагина VL Spell в vault Obsidian.
 *
 * Берёт release/vl-spell-v.<version>/vl-spell/ (main.js, manifest.json,
 * styles.css, LICENSE) и копирует в <vault>/.obsidian/plugins/vl-spell/.
 * Словарь Hunspell вшит в main.js; в vault сохраняются data.json (настройки и
 * пользовательские словари) и папка data/ (морфология).
 *
 * Путь к vault:
 *   1. Переменная окружения OBSIDIAN_VAULT (если задана).
 *   2. Дефолт: ~/Документы/vline.
 */
import { existsSync, cpSync, mkdirSync, copyFileSync, readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { homedir } from 'os';
import process from 'process';

const root = process.cwd();
const manifest = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'));
const PLUGIN_ID = manifest.id;
const SRC = join(root, 'release', `vl-spell-v.${manifest.version}`, PLUGIN_ID);
const VAULT_PATH = process.env.OBSIDIAN_VAULT || join(homedir(), 'Документы', 'vline');
const DEST = join(VAULT_PATH, '.obsidian', 'plugins', PLUGIN_ID);

if (!existsSync(SRC)) {
	console.error(`[deploy] Сборка не найдена: ${SRC}`);
	console.error('[deploy] Сначала: pnpm run build');
	process.exit(1);
}

if (!existsSync(join(VAULT_PATH, '.obsidian'))) {
	console.error(`[deploy] Vault не найден: ${VAULT_PATH}`);
	console.error('[deploy] Укажите OBSIDIAN_VAULT=/путь/к/vault');
	process.exit(1);
}

mkdirSync(DEST, { recursive: true });

for (const name of readdirSync(SRC)) {
	// data/ не удаляем — сохраняем словари пользователя.
	if (name === 'data') {
		cpSync(join(SRC, name), join(DEST, name), { recursive: true, force: false });
		console.log('[deploy] data/ (сохранён)');
		continue;
	}
	copyFileSync(join(SRC, name), join(DEST, name));
	console.log(`[deploy] ${name} → ${join(DEST, name)}`);
}

// Морфология — отдельный ассет (data/morph); кладём в vault, если он есть локально.
const morphSrc = join(root, 'data', 'morph');
if (existsSync(join(morphSrc, 'words.dawg'))) {
	mkdirSync(join(DEST, 'data'), { recursive: true });
	cpSync(morphSrc, join(DEST, 'data', 'morph'), { recursive: true, force: true });
	console.log('[deploy] data/morph (морфология)');
}

console.log('');
console.log(`[deploy] ✔ ${PLUGIN_ID} → ${DEST}`);
console.log('[deploy] В Obsidian: Ctrl+P → Reload app without saving');
