# TuYang Next UXP 实机 E2E 手册

## 1. 测试桥架构

仅当 `TUYANG_E2E=1`（通过 `npm run build:e2e` 触发）时，构建产物才会启用两段轻量测试桥：
- `src/host/e2e-bridge.ts`：连接 `ws://127.0.0.1:9333`，转发 Host 报错、直调 Host RPC 与 PS 辅助动作（创建合成测试文档、读图层列表、单步撤销、无保存关闭）。
- `src/webview/core/e2e-bridge.ts`：复用 `window.uxpHost.postMessage` 的 `tuyang-e2e-v1` 通道，转发 WebView 报错并响应 UI 指令（`ping`、`snapshot`、`query`、`click`、`fill`）。

生产构建（`npm run build` / `npm run build:release`）中 `__TUYANG_E2E__` 为编译期常量 `false`，测试桥会被 Rollup 完整 tree-shake 剔除。

## 2. 常用命令

```bash
# 1. 打 E2E 测试包（仅本地实机测验用，严禁发布）
npm run build:e2e

# 2. 跑全量实机套件（host-ping + webview-ui-render + ps-capture-commit-undo）
npm run e2e:ps

# 3. 仅跑冒烟（不创建 PS 文档，适合快速验 UI 与握手）
node scripts/e2e-ps-runner.mjs --suite smoke

# 4. 离线自检 Runner 的 WebSocket 协议（不需要开 Photoshop）
node scripts/e2e-ps-runner.mjs --self-test
```

## 3. UXP mv5 实机常见坑

- **面板未打开导致连不上**：UXP 面板在 Photoshop 中首次展开前不会执行 `index.html`，UDT 点击 Load/Reload 后确认「TuYang Next」面板可见。
- **Photoshop 最小化导致 UI 截图失败**：`scripts/capture-ps.ps1` 检测到最小化会返回失败，需保持 PS 窗口非最小化。
- **模态锁冲突**：如果 PS 正处于文字编辑、自由变换或弹窗状态，`executeAsModal` 会报错；先退出编辑态再跑 `npm run e2e:ps`。
- **单步 Ctrl+Z 验收**：`ps-capture-commit-undo` 会验证 `commitResultLayer` 写入后，执行一次 `historyState: previous` 就能完整退回提交前的图层数，用于守住 `suspendHistory` 红线。
