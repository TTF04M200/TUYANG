// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const root = resolve(process.cwd());
const env = { ...process.env, TUYANG_E2E: '1' };
const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';

function run(cmd, args, useShell = false) {
  const result = spawnSync(cmd, args, {
    cwd: root,
    env,
    stdio: 'inherit',
    shell: useShell,
  });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

console.log('[build:e2e] Building TuYang Next with TUYANG_E2E=1 (DEV/E2E ONLY — never ship this bundle)...');
run(npx, ['vite', 'build'], process.platform === 'win32');
run(npx, ['vite', 'build', '--config', 'vite.host.config.ts'], process.platform === 'win32');
run(process.execPath, [resolve(root, 'scripts/prepare-dist.mjs')], false);
console.log('[build:e2e] Done. Load or Reload dist/manifest.json in UXP Developer Tools, then run: npm run e2e:ps');
