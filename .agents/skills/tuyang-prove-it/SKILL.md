---
name: tuyang-prove-it
description: TuYang Next（Photoshop UXP mv5 + WebView 插件）实机自证与回归验收技能。让 agent 拿单测、QA 红线、真实 Photoshop 实机 E2E 结果以及画布/面板双截图交差，而不是口头说「做好了」。用在改完插件功能准备交差时、修复 PS 内核或面板 bug 后、用户要求实机测验/验证/prove it，或需要防止同类 PS 坑复发时。
---

「做好了」不算数；跑过的单测、QA 红线、真实 Photoshop 实机结果和双截图才算。

## 交差前必跑清单

按顺序执行，任一项失败先修好再交差：

1. **L1 静态与单测**（每次改动必跑）：
   ```bash
   npm run typecheck
   npm test
   npm run qa
   ```
2. **L3 真 Photoshop 实机 E2E**（改动涉及 `src/host/`、`src/webview/`、`src/core/`、`manifest.json` 时必跑）：
   - 先用 E2E 专用构建打测试包：
     ```bash
     npm run build:e2e
     ```
   - 确认本地 Photoshop 2026 已启动，且 `dist/manifest.json` 已通过 UXP Developer Tools 加载/重载（面板处于打开状态）。
   - 运行实机测试 Runner：
     ```bash
     npm run e2e:ps
     ```
   - **硬闸门**：
     - 如果 Runner 返回 `GATE_BLOCKED`（PS 未启动或插件未连上测试桥），**禁止跳过并宣称通过**；如实告知用户需要启动 PS / 在 UDT 点击 Reload，并在「没验证到的」栏写明。
     - Host 或 WebView 任一端出现哪怕 **1 条** `console.error` / 未捕获异常，即判失败，必须修掉重跑。
3. **亲眼读图验收**：
   - 读完 `test-artifacts/ps-ui-initial.png`（真机面板 UI，核对无白屏、无横向溢出、中性灰工业风样式正常）和 `test-artifacts/ps-canvas-after.png`（真机画布导出，核对无偏色、错位、透明异常），读完再回复。
4. **切回生产构建验证**：
   - 如果本次需要交付构建产物或确认发布包干净，运行 `npm run build && npm run qa`，确保 `dist/host.js` 不含测试桥代码（`__TUYANG_E2E__` 在生产构建中被完全 tree-shake 剔除）。

## 交差输出格式

```text
做了什么：一句话说明改动
静态与单测：typecheck / vitest（通过 N，失败 0）/ qa（通过）
实机 E2E：e2e:ps → 通过 M，失败 0（Host/WebView 控制台报错 0）
实机截图：test-artifacts/ps-ui-initial.png、test-artifacts/ps-canvas-after.png
没验证到的：哪些、为什么；没有就写「无」
```

## 踩坑与协议参考

需要扩展实机用例、排查 UXP `executeAsModal` / WebView2 消息桥问题，或确认本地 Mock AI 测试接缝时，先读 [`references/uxp-e2e-playbook.md`](references/uxp-e2e-playbook.md)，读完再动手。

## 防复发规则

被用户第二次纠正同一个问题时：
1. 先修 bug，并按 `AGENTS.md` 第 5 节的测试铁律补一条只守「用户可感知行为」的回归用例（不准自己考自己，不准死抠内部实现）。
2. 能用 `scripts/qa-check.mjs` 静态拦住的，加进 QA 规则；只能在真 PS 拦住的，加进 `scripts/e2e-ps-runner.mjs`。
