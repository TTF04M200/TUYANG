// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(process.cwd());
const distDir = resolve(root, 'dist');
const mode = process.argv.includes('--dev') ? 'dev' : 'prod';

mkdirSync(distDir, { recursive: true });
for (const entry of ['presets', 'fonts', 'runninghub-templates.json']) {
  rmSync(resolve(distDir, entry), { recursive: true, force: true });
}

// 1. Write index.html with the right WebView source
const indexTemplate = readFileSync(resolve(root, 'index.html'), 'utf8');
const webviewSrc = mode === 'dev' ? 'http://127.0.0.1:5173' : 'plugin:/webview/index.html';
writeFileSync(resolve(distDir, 'index.html'), indexTemplate.replace('__WEBVIEW_SRC__', webviewSrc), 'utf8');

// 2. Write manifest.json preserving battle-tested UXP v5 WebView bridge permissions
const manifest = JSON.parse(readFileSync(resolve(root, 'manifest.json'), 'utf8'));
writeFileSync(resolve(distDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

// 3. Copy icons
const iconsSrc = resolve(root, 'icons');
const iconsDst = resolve(distDir, 'icons');
if (existsSync(iconsSrc)) {
  cpSync(iconsSrc, iconsDst, { recursive: true });
}

console.log(`[prepare-dist] Prepared ${mode} UXP bundle at ${distDir} (webview=${webviewSrc})`);
