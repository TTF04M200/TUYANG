// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';

const root = resolve(process.cwd());
const prepare = spawn(process.execPath, [resolve(root, 'scripts/prepare-dist.mjs'), '--dev'], {
  stdio: 'inherit',
  cwd: root,
});

prepare.on('exit', (code) => {
  if (code !== 0) {
    process.exit(code ?? 1);
  }
  const viteCmd = process.platform === 'win32' ? 'npx.cmd' : 'npx';
  const child = spawn(viteCmd, ['vite', 'build', '--config', 'vite.host.config.ts', '--watch'], {
    stdio: 'inherit',
    cwd: root,
    shell: process.platform === 'win32',
  });
  child.on('exit', (exitCode) => process.exit(exitCode ?? 0));
});
