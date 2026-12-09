// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './ui/App';
import { initWebviewE2eBridge } from './core/e2e-bridge';
import { hostRpc, isUxpHostConnected } from './core/rpc-client';
import { findEditableTarget, installWindowFocusRecovery } from './core/window-focus';
import './styles/tokens.css';
import './styles/industrial.css';

if (!document.documentElement.dataset.theme) {
  document.documentElement.dataset.theme = 'industrial';
}

window.addEventListener('keydown', (event) => {
  if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'a') {
    const active = findEditableTarget(document.activeElement) ?? findEditableTarget(event.target);
    if (!active || active.tagName.toUpperCase() === 'SELECT') {
      event.preventDefault();
    }
  }
}, true);

if (isUxpHostConnected()) {
  installWindowFocusRecovery({
    requestHostFocus: () => hostRpc.focusHostWindow(),
  });
}

if (__TUYANG_E2E__) {
  initWebviewE2eBridge();
}

const root = document.getElementById('root');

if (!root) {
  throw new Error('无法找到应用挂载节点。');
}

createRoot(root).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
