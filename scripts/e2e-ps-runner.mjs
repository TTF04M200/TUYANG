// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const artifactsDir = path.join(root, 'test-artifacts');
const WS_PORT = 9333;
const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

const args = process.argv.slice(2);
const flagValue = (name, fallback) => {
  const idx = args.indexOf(name);
  return idx !== -1 && args[idx + 1] ? args[idx + 1] : fallback;
};
const suite = flagValue('--suite', 'all');
const connectTimeoutSec = Number(flagValue('--timeout', '45'));
const skipCapture = args.includes('--skip-capture');
const selfTest = args.includes('--self-test');

fs.mkdirSync(artifactsDir, { recursive: true });

function encodeWsFrame(text, opcode = 0x1) {
  const payload = Buffer.from(text, 'utf8');
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.from([0x80 | opcode, len]);
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

function createWsServer(onMessage, onConnect, onClose) {
  let activeSocket = null;
  const server = http.createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, connected: activeSocket !== null }));
  });

  server.on('upgrade', (req, socket) => {
    const key = req.headers['sec-websocket-key'];
    if (!key) {
      socket.destroy();
      return;
    }
    const accept = crypto.createHash('sha1').update(`${key}${WS_GUID}`).digest('base64');
    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\n' +
      'Upgrade: websocket\r\n' +
      'Connection: Upgrade\r\n' +
      `Sec-WebSocket-Accept: ${accept}\r\n\r\n`,
    );

    if (activeSocket) {
      try { activeSocket.destroy(); } catch { /* ignore */ }
    }
    activeSocket = socket;
    let buffer = Buffer.alloc(0);
    let fragments = [];

    const send = (obj) => {
      if (!socket.destroyed) socket.write(encodeWsFrame(JSON.stringify(obj), 0x1));
    };

    onConnect(send);

    socket.on('data', (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);
      while (buffer.length >= 2) {
        const b0 = buffer[0];
        const b1 = buffer[1];
        const fin = (b0 & 0x80) !== 0;
        const opcode = b0 & 0x0f;
        const masked = (b1 & 0x80) !== 0;
        let payloadLen = b1 & 0x7f;
        let offset = 2;

        if (payloadLen === 126) {
          if (buffer.length < 4) return;
          payloadLen = buffer.readUInt16BE(2);
          offset = 4;
        } else if (payloadLen === 127) {
          if (buffer.length < 10) return;
          payloadLen = Number(buffer.readBigUInt64BE(2));
          offset = 10;
        }

        const maskLen = masked ? 4 : 0;
        if (buffer.length < offset + maskLen + payloadLen) return;

        const mask = masked ? buffer.subarray(offset, offset + 4) : null;
        offset += maskLen;
        const data = Buffer.from(buffer.subarray(offset, offset + payloadLen));
        buffer = buffer.subarray(offset + payloadLen);

        if (mask) {
          for (let i = 0; i < data.length; i += 1) data[i] ^= mask[i & 3];
        }

        if (opcode === 0x8) {
          socket.end();
          return;
        }
        if (opcode === 0x9) {
          socket.write(encodeWsFrame(data.toString('utf8'), 0xA));
          continue;
        }
        if (opcode === 0x1 || opcode === 0x0) {
          fragments.push(data);
          if (fin) {
            const text = Buffer.concat(fragments).toString('utf8');
            fragments = [];
            try {
              onMessage(JSON.parse(text));
            } catch {
              // ignore non-JSON frames
            }
          }
        }
      }
    });

    socket.on('close', () => {
      if (activeSocket === socket) activeSocket = null;
      onClose();
    });
    socket.on('error', () => {
      if (activeSocket === socket) activeSocket = null;
    });
  });

  return {
    listen: () => new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(WS_PORT, '127.0.0.1', () => resolve());
    }),
    close: () => new Promise((resolve) => {
      if (activeSocket) {
        try { activeSocket.destroy(); } catch { /* ignore */ }
      }
      server.close(() => resolve());
    }),
  };
}

function isPhotoshopRunning() {
  if (process.platform !== 'win32') return true;
  const res = spawnSync('powershell.exe', [
    '-NoProfile',
    '-Command',
    '(Get-Process -Name Photoshop -ErrorAction SilentlyContinue | Measure-Object).Count',
  ], { encoding: 'utf8' });
  return Number((res.stdout ?? '0').trim()) > 0;
}

function capturePsWindow(filename) {
  if (skipCapture || process.platform !== 'win32') return null;
  const outPath = path.join(artifactsDir, filename);
  const res = spawnSync('powershell.exe', [
    '-NoProfile',
    '-ExecutionPolicy', 'Bypass',
    '-File', path.join(root, 'scripts/capture-ps.ps1'),
    '-OutPath', outPath,
  ], { encoding: 'utf8' });
  try {
    return JSON.parse((res.stdout ?? '').trim());
  } catch {
    return { ok: false, reason: (res.stderr || res.stdout || 'capture failed').trim() };
  }
}

function saveBase64Image(base64, filename) {
  const clean = base64.replace(/^data:image\/\w+;base64,/, '');
  const outPath = path.join(artifactsDir, filename);
  fs.writeFileSync(outPath, Buffer.from(clean, 'base64'));
  return outPath;
}

function validateShadowCapture(capture, width, height) {
  if (capture?.bitsPerChannel !== 16 || capture.capturedWidth !== width ||
      capture.capturedHeight !== height || !capture.imageBase64) {
    throw new Error('Unexpected 16-bit shadow capture metadata');
  }
  const png = Buffer.from(capture.imageBase64, 'base64');
  const channels = { 2: 3, 6: 4 }[png[25]];
  if (png.length < 33 || png.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' ||
      png.toString('ascii', 12, 16) !== 'IHDR' || png.readUInt32BE(8) !== 13 ||
      png.readUInt32BE(16) !== width || png.readUInt32BE(20) !== height ||
      png[24] !== 8 || !channels || png[26] || png[27] || png[28]) {
    throw new Error('Shadow capture did not produce an 8-bit RGB/RGBA PNG with the expected dimensions');
  }
  const chunks = [];
  let ended = false;
  for (let offset = 33; offset + 12 <= png.length;) {
    const length = png.readUInt32BE(offset);
    const type = png.toString('ascii', offset + 4, offset + 8);
    const next = offset + 12 + length;
    if (next > png.length) throw new Error('Truncated shadow PNG chunk');
    if (type === 'IDAT') chunks.push(png.subarray(offset + 8, next - 4));
    if (type === 'IEND') {
      ended = length === 0 && next === png.length;
      break;
    }
    offset = next;
  }
  if (!ended || chunks.length === 0) throw new Error('Incomplete shadow PNG');
  const stride = width * channels + 1;
  const scanlines = inflateSync(Buffer.concat(chunks), { maxOutputLength: stride * height });
  if (scanlines.length !== stride * height) throw new Error('Invalid shadow PNG pixel count');
  for (let row = 0; row < height; row++) {
    if (scanlines[row * stride] > 4) throw new Error('Invalid shadow PNG row filter');
  }
  return { width, height, channels };
}

async function waitForWebviewReady(call, maxWaitMs = 15_000) {
  const deadline = performance.now() + maxWaitMs;
  const deadlineReached = Symbol('webview readiness deadline');
  let deadlineTimer;
  let lastResult = 'no ping response received';

  const deadlinePromise = new Promise((resolve) => {
    deadlineTimer = setTimeout(() => resolve(deadlineReached), maxWaitMs);
  });

  try {
    while (performance.now() < deadline) {
      try {
        const req = call('webview.cmd', { action: 'ping', timeoutMs: 1200 }, 2500);
        req.catch(() => {});
        const ping = await Promise.race([req, deadlinePromise]);

        if (ping === deadlineReached) {
          break;
        }

        if (
          ping?.ready === true &&
          typeof ping.rootTextLength === 'number' &&
          ping.rootTextLength > 0
        ) {
          return ping;
        }

        lastResult = `last ping response: ${JSON.stringify(ping) ?? String(ping)}`;
      } catch (error) {
        lastResult = `last ping error: ${error instanceof Error ? error.message : String(error)}`;
      }

      const remainingMs = deadline - performance.now();
      if (remainingMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, Math.min(350, remainingMs)));
      }
    }
  } finally {
    clearTimeout(deadlineTimer);
  }

  throw new Error(`WebView did not become ready within ${maxWaitMs} ms (${lastResult})`);
}

async function runSelfTest() {
  let receivedHello = false;
  let sendToClient = null;
  let cmdResolve = null;

  const wsServer = createWsServer(
    (msg) => {
      if (msg.kind === 'hello') receivedHello = true;
      if (msg.kind === 'resp' && cmdResolve) cmdResolve(msg);
    },
    (send) => { sendToClient = send; },
    () => {},
  );
  await wsServer.listen();

  const client = new WebSocket(`ws://127.0.0.1:${WS_PORT}`);
  await new Promise((resolve, reject) => {
    client.onopen = () => {
      client.send(JSON.stringify({ kind: 'hello', client: 'self-test' }));
      resolve();
    };
    client.onerror = reject;
  });
  client.onmessage = (ev) => {
    const req = JSON.parse(String(ev.data));
    if (req.kind === 'cmd') {
      client.send(JSON.stringify({ kind: 'resp', id: req.id, ok: true, data: { echo: req.action } }));
    }
  };

  await new Promise((r) => setTimeout(r, 50));
  const resp = await new Promise((resolve, reject) => {
    cmdResolve = resolve;
    setTimeout(() => reject(new Error('self-test timeout')), 3000);
    sendToClient({ kind: 'cmd', id: 'st-1', action: 'ping' });
  });

  client.close();
  await wsServer.close();

  if (!receivedHello || !resp.ok || resp.data?.echo !== 'ping') {
    throw new Error('E2E WS self-test assertion failed');
  }
  console.log('PASS e2e-ps-runner self-test (WebSocket bridge protocol verified)');
}

async function main() {
  if (selfTest) {
    await runSelfTest();
    return;
  }

  if (!isPhotoshopRunning()) {
    console.error('GATE_BLOCKED: Photoshop.exe is not running.');
    console.error('请先启动 Adobe Photoshop 2026，使用 `npm run build:e2e` 构建，并在 UXP Developer Tools 中 Load/Reload `dist/manifest.json`。');
    process.exit(2);
  }

  const consoleErrors = [];
  const pending = new Map();
  let sendCmdRaw = null;
  let onReadyResolve = null;
  let seq = 0;

  const readyPromise = new Promise((resolve) => { onReadyResolve = resolve; });

  const wsServer = createWsServer(
    (msg) => {
      if (msg.kind === 'hello' && onReadyResolve) {
        onReadyResolve();
        onReadyResolve = null;
      } else if (msg.kind === 'log' && msg.level === 'error') {
        consoleErrors.push(`[${msg.source}] ${msg.message}`);
      } else if (msg.kind === 'resp' && typeof msg.id === 'string') {
        const entry = pending.get(msg.id);
        if (!entry) return;
        pending.delete(msg.id);
        clearTimeout(entry.timer);
        if (msg.ok) entry.resolve(msg.data);
        else entry.reject(new Error(msg.error || 'E2E host command failed'));
      }
    },
    (send) => { sendCmdRaw = send; },
    () => {},
  );

  await wsServer.listen();
  console.log(`[e2e:ps] Bridge listening on ws://127.0.0.1:${WS_PORT} (waiting up to ${connectTimeoutSec}s for TuYang Next plugin)...`);

  const connected = await Promise.race([
    readyPromise.then(() => true),
    new Promise((resolve) => setTimeout(() => resolve(false), connectTimeoutSec * 1000)),
  ]);

  if (!connected || !sendCmdRaw) {
    await wsServer.close();
    console.error(`GATE_BLOCKED: No plugin connected within ${connectTimeoutSec}s.`);
    console.error('请确认已运行 `npm run build:e2e`，并在 UXP Developer Tools 中点击 Reload 加载 `dist/manifest.json`，且面板已打开。');
    process.exit(2);
  }

  const call = (action, payload = {}, timeoutMs = 30_000) => {
    const id = `cmd-${++seq}`;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`Timeout waiting for ${action}`));
      }, timeoutMs);
      pending.set(id, { resolve, reject, timer });
      sendCmdRaw({ kind: 'cmd', id, action, payload });
    });
  };

  const results = [];
  const screenshots = [];

  async function runCase(name, fn) {
    const started = Date.now();
    try {
      const detail = await fn();
      results.push({ name, ok: true, durationMs: Date.now() - started, detail });
      console.log(`PASS ${name} (${Date.now() - started}ms)`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      results.push({ name, ok: false, durationMs: Date.now() - started, error: message });
      console.error(`FAIL ${name}: ${message}`);
    }
  }

  await runCase('host-ping', async () => {
    const info = await call('ping');
    if (!info?.ok || info.host !== 'photoshop') {
      throw new Error(`Unexpected ping response: ${JSON.stringify(info)}`);
    }
    if (!info.webviewMounted) {
      throw new Error('WebView element is not mounted in UXP panel');
    }
    return info;
  });

  await runCase('webview-ui-render', async () => {
    await waitForWebviewReady(call);
    const tabs = [
      { label: '生成', content: '[aria-labelledby="model-card-title"]' },
      { label: '对话', content: '[aria-label="输入消息"]' },
      { label: '工具', content: '[aria-label="工具分类"]' },
    ];
    const clickTab = async (index) => {
      const click = await call('webview.cmd', {
        action: 'click', payload: { selector: `nav[aria-label="主导航"] > button:nth-of-type(${index + 1})` },
      });
      if (click?.clicked !== true || click.text !== tabs[index].label) {
        throw new Error(`Could not select the ${tabs[index].label} tab`);
      }
    };
    const renderedTabs = [];
    try {
      for (const [index, tab] of tabs.entries()) {
        await clickTab(index);
        const snap = await call('webview.cmd', { action: 'snapshot' });
        if (snap?.scrollOverflowX !== false) {
          throw new Error(`${tab.label} tab has horizontal overflow or no layout snapshot at ${snap?.viewport?.width}x${snap?.viewport?.height}`);
        }
        const content = await call('webview.cmd', { action: 'query', payload: { selector: tab.content } });
        if (!content?.exists || !snap.textPreview?.trim() ||
            !(snap.viewport?.width > 0 && snap.viewport?.height > 0)) {
          throw new Error(`${tab.label} tab did not render`);
        }
        renderedTabs.push({ tab: tab.label, viewport: snap.viewport, theme: snap.theme,
          buttonCount: snap.buttons?.length ?? 0, scrollOverflowX: snap.scrollOverflowX });
      }
    } finally {
      await clickTab(0);
    }
    await call('rpc', { method: 'focusHostWindow', params: [] });
    const uiShot = capturePsWindow('ps-ui-initial.png');
    if (uiShot?.ok !== true) {
      throw new Error(`Photoshop UI screenshot failed: ${uiShot?.reason || 'capture unavailable'}`);
    }
    screenshots.push(uiShot.path);
    const { viewport, theme, buttonCount } = renderedTabs[0];
    return { viewport, theme, buttonCount, tabs: renderedTabs, uiShot };
  });

  if (suite === 'core' || suite === 'all') {
    const rpc = (method, ...params) => call('rpc', { method, params });
    const withTestDoc = async (options, test) => {
      const created = await call('ps.createTestDoc', options);
      try {
        return await test(created);
      } finally {
        const active = await rpc('getDocumentSummary');
        if (active?.id === created.documentId) await call('ps.closeDoc');
        else throw new Error(`Test document ${created.documentId} is no longer active; cannot close it safely`);
      }
    };
    const verifyCommitUndo = async (beforeCount) => {
      const committedLayers = (await call('ps.getLayers')).layers.length;
      if (committedLayers !== beforeCount + 1) {
        throw new Error(`Expected ${beforeCount + 1} layers after commit, got ${committedLayers}`);
      }
      const layersAfterUndo = (await call('ps.undo')).layers.length;
      if (layersAfterUndo !== beforeCount) {
        throw new Error(`Single-step undo failed: expected ${beforeCount} layers, got ${layersAfterUndo}`);
      }
      return { beforeCount, committedLayers, layersAfterUndo };
    };

    await runCase('ps-capture-commit-undo', async () => {
      const created = await call('ps.createTestDoc', { width: 512, height: 512, name: 'TuYang_E2E_Smoke' });
      try {
        const beforeCount = created.layers.length;
        const summary = await call('rpc', { method: 'getDocumentSummary', params: [] });
        if (!summary || summary.width !== 512 || summary.height !== 512) {
          throw new Error(`Document summary mismatch: ${JSON.stringify(summary)}`);
        }

        const captured = await call('rpc', { method: 'captureImage', params: ['full_canvas'] });
        if (!captured?.imageBase64) throw new Error('captureImage returned empty imageBase64');
        screenshots.push(saveBase64Image(captured.imageBase64, 'ps-canvas-before.png'));

        await call('rpc', {
          method: 'commitResultLayer',
          params: [{
            capture: captured,
            resultBase64: captured.imageBase64,
            layerName: 'TuYang E2E Layer',
            enableColorFix: false,
            preserveHighFreqTexture: false,
            maskFeatherPx: 0,
          }],
        });

        const afterCommit = await call('ps.getLayers');
        if (afterCommit.layers.length !== beforeCount + 1) {
          throw new Error(`Expected ${beforeCount + 1} layers after commit, got ${afterCommit.layers.length}`);
        }
        if (!afterCommit.layers.some((l) => l.name === 'TuYang E2E Layer')) {
          throw new Error(`Committed layer not found: ${JSON.stringify(afterCommit.layers)}`);
        }

        const capturedAfter = await call('rpc', { method: 'captureImage', params: ['full_canvas'] });
        screenshots.push(saveBase64Image(capturedAfter.imageBase64, 'ps-canvas-after.png'));

        const afterUndo = await call('ps.undo');
        if (afterUndo.layers.length !== beforeCount) {
          throw new Error(`Single-step Ctrl+Z undo failed: expected ${beforeCount} layers, got ${afterUndo.layers.length}`);
        }

        return { documentId: created.documentId, beforeCount, committedLayers: afterCommit.layers.length };
      } finally {
        try { await call('ps.closeDoc'); } catch { /* ignore */ }
      }
    });

    await runCase('ps-probe-2026', () =>
      withTestDoc({ width: 32, height: 32, name: 'TuYang_E2E_Probe' }, async () =>
        await call('ps.probe')));

    await runCase('ps-selection-colorfix-undo', () =>
      withTestDoc({ width: 512, height: 512, pattern: true, name: 'TuYang_E2E_Selection' }, async (created) => {
        await call('ps.setSelection', { left: 0, top: 64, right: 220, bottom: 280 });
        const capture = await rpc('captureImage', 'selection_padded', 0.2);
        const padded = capture?.paddedBounds;
        if (!capture?.imageBase64 || padded?.left !== 0 ||
            !(padded.top >= 0 && padded.top < 64 && padded.right > 220 &&
              padded.right <= 512 && padded.bottom > 280 && padded.bottom <= 512)) {
          throw new Error(`Unexpected clipped selection capture bounds: ${JSON.stringify(padded)}`);
        }
        const commit = await rpc('commitResultLayer', {
          capture,
          resultBase64: capture.imageBase64,
          layerName: 'TuYang E2E Selection ColorFix',
          enableColorFix: true,
          includeColorFixPreview: true,
          preserveHighFreqTexture: true,
          maskFeatherPx: 12,
        });
        if (commit.maskApplied !== true || commit.highFreqBlendApplied !== true) {
          throw new Error(`Expected mask and high-frequency blend, got mask=${commit.maskApplied}, blend=${commit.highFreqBlendApplied}`);
        }
        return { paddedBounds: padded, maskApplied: commit.maskApplied,
          highFreqBlendApplied: commit.highFreqBlendApplied, colorFixApplied: commit.colorFixApplied,
          ...await verifyCommitUndo(created.layers.length) };
      }));

    await runCase('ps-16bit-widegamut-undo', async () => {
      const colorProfile = 'Adobe RGB (1998)';
      const options = { width: 256, height: 256, depth: 16, colorProfile };
      const wideGamut = await withTestDoc({
        ...options, pattern: true, name: 'TuYang_E2E_WideGamut',
      }, async (created) => {
        const summary = await rpc('getDocumentSummary');
        if (summary?.bitsPerChannel !== 16 || summary.colorProfileName !== colorProfile) {
          throw new Error(`Unexpected wide-gamut document summary: ${JSON.stringify(summary)}`);
        }
        const capture = await rpc('captureImage', 'full_canvas');
        if (!capture?.imageBase64 || capture.bitsPerChannel !== 16) {
          throw new Error('Expected a full-canvas capture from the 16-bit document');
        }
        await rpc('commitResultLayer', {
          capture,
          resultBase64: capture.imageBase64,
          layerName: 'TuYang E2E Wide Gamut',
          enableColorFix: false,
          preserveHighFreqTexture: false,
          maskFeatherPx: 0,
        });
        return { bitsPerChannel: summary.bitsPerChannel, colorProfile,
          ...await verifyCommitUndo(created.layers.length) };
      });
      const shadow = await withTestDoc({
        ...options, name: 'TuYang_E2E_ShadowGradient', shadowGradient: true, shadowStart: 0, shadowEnd: 2048,
      }, async () => validateShadowCapture(await rpc('captureImage', 'full_canvas'), options.width, options.height));
      return { ...wideGamut, shadow };
    });
  }

  await wsServer.close();

  const passed = results.filter((r) => r.ok).length;
  const failed = results.filter((r) => !r.ok).length;
  const report = {
    timestamp: new Date().toISOString(),
    suite,
    passed,
    failed,
    consoleErrorCount: consoleErrors.length,
    consoleErrors,
    screenshots,
    results,
  };
  const reportPath = path.join(artifactsDir, 'e2e-report.json');
  fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');

  console.log('\n=== TuYang Next Live PS E2E Summary ===');
  console.log(`用例：通过 ${passed}，失败 ${failed}`);
  console.log(`控制台报错：${consoleErrors.length}`);
  if (consoleErrors.length > 0) {
    for (const err of consoleErrors) console.error(`  ERR ${err}`);
  }
  console.log(`截图产物：${screenshots.length > 0 ? screenshots.join(', ') : '无'}`);
  console.log(`报告路径：${reportPath}`);

  if (failed > 0 || consoleErrors.length > 0) {
    process.exit(1);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack ?? error.message : String(error));
  process.exit(1);
});
