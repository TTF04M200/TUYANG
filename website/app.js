/* SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG */
(() => {
  'use strict';

  const byId = (id) => document.getElementById(id);

  function initTabs(tablist) {
    const tabs = [...tablist.querySelectorAll('button[aria-controls]')];
    const panels = tabs.map((tab) => byId(tab.getAttribute('aria-controls')));
    tablist.setAttribute('role', 'tablist');

    function activate(selected, focus = false) {
      tabs.forEach((tab, index) => {
        const active = index === selected;
        tab.setAttribute('aria-selected', String(active));
        tab.tabIndex = active ? 0 : -1;
        panels[index].hidden = !active;
      });
      if (focus) tabs[selected].focus();
    }

    tabs.forEach((tab, index) => {
      tab.type = 'button';
      tab.setAttribute('role', 'tab');
      panels[index].setAttribute('role', 'tabpanel');
      panels[index].setAttribute('aria-labelledby', tab.id);
      panels[index].tabIndex = 0;
      tab.addEventListener('click', () => activate(index));
      tab.addEventListener('keydown', (event) => {
        const destinations = {
          ArrowLeft: (index + tabs.length - 1) % tabs.length,
          ArrowRight: (index + 1) % tabs.length,
          Home: 0,
          End: tabs.length - 1,
        };
        if (!Object.hasOwn(destinations, event.key)) return;
        event.preventDefault();
        activate(destinations[event.key], true);
      });
    });

    activate(0);
  }

  document.querySelectorAll('[data-tabs]').forEach(initTabs);

  byId('dispatch').addEventListener('click', () => {
    const prompt = byId('prompt');
    prompt.value = byId('sample-prompt').textContent.trim();
    byId('preview-gen-tab').click();
    prompt.focus();
  });

  document.querySelectorAll('.slot input').forEach((input) => {
    let previewUrl;
    input.addEventListener('change', () => {
      const slot = input.closest('.slot');
      const file = input.files[0];
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      previewUrl = file?.type.startsWith('image/') ? URL.createObjectURL(file) : undefined;
      slot.style.backgroundImage = previewUrl ? 'url("' + previewUrl + '")' : '';
      slot.querySelector('span').hidden = Boolean(previewUrl);
    });
  });

  const root = document.documentElement;
  const theme = byId('theme');
  const themeKey = 'tuyang-website-theme';

  function setTheme(clean) {
    root.dataset.theme = clean ? 'clean' : 'industrial';
    theme.setAttribute('aria-pressed', String(clean));
    theme.querySelector('span').textContent = clean ? '纯净暗灰' : '轻工业';
  }

  try {
    setTheme(localStorage.getItem(themeKey) === 'clean');
  } catch {
    setTheme(false);
  }

  theme.addEventListener('click', () => {
    setTheme(root.dataset.theme !== 'clean');
    drawRelight();
    try {
      localStorage.setItem(themeKey, root.dataset.theme);
    } catch {
      // The current page can still switch themes when storage is blocked.
    }
  });

  function copyWithSelection(value) {
    const field = document.createElement('textarea');
    const previousFocus = document.activeElement;
    field.value = value;
    field.readOnly = true;
    field.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
    document.body.append(field);
    try {
      field.select();
      return document.execCommand('copy');
    } finally {
      field.remove();
      previousFocus?.focus({ preventScroll: true });
    }
  }

  async function copyText(value) {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      if (!copyWithSelection(value)) throw new Error('Clipboard unavailable');
    }
  }

  const status = byId('copy-status');
  let statusTimer;
  document.querySelectorAll('[data-copy]').forEach((button) => {
    button.type = 'button';
    button.addEventListener('click', async () => {
      const target = byId(button.dataset.copy);
      try {
        await copyText(target.textContent.trim());
        status.textContent = '已复制到剪贴板';
      } catch {
        status.textContent = '复制失败，请手动选中并复制';
      }
      clearTimeout(statusTimer);
      statusTimer = setTimeout(() => { status.textContent = ''; }, 2600);
    });
  });

  const canvas = byId('relight');
  const context = canvas.getContext('2d');
  const azimuth = byId('azimuth');
  const elevation = byId('elevation');

  const sphereLayer = document.createElement('canvas');
  const sphereContext = sphereLayer.getContext('2d');

  function drawRelight() {
    const angles = [azimuth, elevation].map((input) => {
      const value = Number(input.value);
      document.querySelector('output[for="' + input.id + '"]').value =
        String(value).replace('-', '−') + '°';
      return value * Math.PI / 180;
    });
    if (!context || !sphereContext) return;

    const [yaw, pitch] = angles;
    const lightX = Math.sin(yaw) * Math.cos(pitch);
    const lightY = Math.sin(pitch);
    const lightZ = Math.cos(yaw) * Math.cos(pitch);
    const style = getComputedStyle(root);
    const color = style.getPropertyValue('--sphere-rgb').split(',').map(Number);
    const { width, height } = canvas;
    const radius = Math.floor(height * 0.34);
    const centerX = width / 2;
    const centerY = height * 0.46;

    context.fillStyle = style.getPropertyValue('--canvas-bg').trim();
    context.fillRect(0, 0, width, height);
    const shadow = context.createRadialGradient(0, 0, 0, 0, 0, radius);
    shadow.addColorStop(0, 'rgb(0 0 0 / 75%)');
    shadow.addColorStop(1, 'rgb(0 0 0 / 0%)');
    context.save();
    context.translate(centerX - lightX * 40, centerY + radius + 12);
    context.scale(1.35, 0.19);
    context.fillStyle = shadow;
    context.fillRect(-radius, -radius, radius * 2, radius * 2);
    context.restore();

    const diameter = radius * 2;
    const sphere = context.createImageData(diameter, diameter);
    for (let row = 0; row < diameter; row++) {
      const y = (radius - row - 0.5) / radius;
      for (let col = 0; col < diameter; col++) {
        const x = (col + 0.5 - radius) / radius;
        const lengthSquared = x * x + y * y;
        if (lengthSquared >= 1) continue;
        const z = Math.sqrt(1 - lengthSquared);
        const diffuse = Math.max(0, x * lightX + y * lightY + z * lightZ);
        const specular = Math.max(0, 2 * diffuse * z - lightZ) ** 24 * 70;
        const pixel = (row * diameter + col) * 4;
        for (let channel = 0; channel < 3; channel++) {
          sphere.data[pixel + channel] = color[channel] * (0.19 + 0.83 * diffuse) + specular;
        }
        sphere.data[pixel + 3] = 255;
      }
    }
    // Draw via a detached canvas so transparent pixels preserve the background.
    sphereContext.putImageData(sphere, 0, 0);
    context.drawImage(sphereLayer, centerX - radius, centerY - radius);
  }

  sphereLayer.width = sphereLayer.height = Math.floor(canvas.height * 0.34) * 2;
  [azimuth, elevation].forEach((input) => input.addEventListener('input', drawRelight));
  drawRelight();

  async function loadRelease() {
    try {
      const response = await fetch('https://api.github.com/repos/TTF04M200/TUYANG/releases/latest', {
        headers: { Accept: 'application/vnd.github+json' },
        signal: AbortSignal.timeout(6000),
      });
      if (!response.ok) return;
      const { tag_name: tag } = await response.json();
      if (typeof tag === 'string' && tag.trim()) byId('version').textContent = tag.trim();
    } catch {
      // The version label and latest-release download links remain available.
    }
  }

  void loadRelease();
})();
