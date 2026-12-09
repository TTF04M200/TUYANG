# TuYang Next — 项目进度、迁移交接与后续维护手册

> **更新日期**：2026-12-04  
> **当前版本**：`1.0.0-alpha.1`（Phase 1–4 全部代码、测试、门禁与发布产物均已完成）  
> **运行目标**：Adobe Photoshop 2025+（`minVersion: 26.0.0`，UXP Manifest v5，已在 Windows Photoshop 2026 实机验证）

---

## 1. 当前开发进度总览

| 阶段 | 核心范围 | 自动化校验 | 真机验收状态 |
| :--- | :--- | :---: | :--- |
| **Phase 1：底座与 PS 摄影内核** | Bolt UXP WebView 架构、强类型 RPC、选区外扩采图（8/16/32-bit）、重叠带 Lab ColorFix、羽化蒙版无损回贴、单步 `Ctrl+Z` | PASS | **已通过**（PS 2026 真机验收） |
| **Phase 2：三大模型与核心修图台** | Nano Banana / GPT Image / Seedream 适配器、异步并发队列、高低频纹理保留、73 条静态预设 JSON 懒加载、Tab 1 修图台与设置抽屉 | PASS | **已通过**（PS 2026 真机验收） |
| **Phase 3：AI 副驾驶** | OpenAI / Gemini 多模态视觉对话、抓画布与参考图层上下文、结构化方案卡、一键填入修图台 / 直接生图（已修复多 MB Base64 爆栈与尊重用户当前生图线路） | PASS | **已通过**（PS 2026 真机验收） |
| **Phase 4：RunningHub 云精修与开源发布** | 极简 4 步 RunningHub WebApp 引擎、3 个精选 JSON 模板（`public/runninghub-templates.json`）、Tab 3「云精修」、Tab 1 候选「送入云端超分」接力、设置抽屉三分组、`README.md` / `LICENSE` | PASS（104/104 单测 + 8/8 门禁 + 340px 浏览器全测） | **待新环境终验**（`E2E-06` RunningHub 国际/国内站实机提交与回贴） |

### 当前自动化基线（迁移前实测）
- `npx.cmd tsc --noEmit`：**0 errors**
- `npm.cmd run test`：**12 个测试集，104 / 104 全部通过**（含 `dist/host.js` 严格 UXP VM 端到端测试、3–4 MB 多 MB Base64 与全协议压测）
- `node scripts/qa-check.mjs`：**8 / 8 质量门禁全部通过**
- 发布产物目录：`release/`（已同步生成 `TuYang-Next.ccx`、`TuYang-Next-Portable/`、`TuYang-Next-Portable.zip` 与工程源码迁移包 `TuYang-Next-Project-Migration.zip`）

---

## 2. 工程目录与权威文档地图

### 2.1 权威规范（冲突裁决优先级）
1. `docs/TuYang_Decision_And_QA_Gate.md.md` — 方向决策、一票否决红线与质量门禁
2. `docs/TuYang_Refactor_Blueprint.md.md` — 四层架构、核心契约与阶段里程碑
3. `docs/TuYang_Test_Plan.md.md` — L1–L4 测试与真机验收用例表
4. `AGENTS.md` — AI 协作与全局红线约束
5. `DESIGN.md` & `.stitch/` — Stitch 设计系统（`Achromatic Retouching Console`，Project ID `10318483154920387999`，Design System `assets/fa62a9fc7dda4b938d3d19b8a4bf009d`）及 Phase 1–4 视觉稿

### 2.2 源码四层结构（严格单向依赖）
- **`src/core/`**（纯 TS，零 React / DOM / UXP 依赖，Host 与 WebView 共享）：
  - `types.ts`、`rpc-types.ts`、`copilot-types.ts`、`runninghub-types.ts` — 全局类型契约
  - `base64.ts` — 全仓唯一 O(N) 无正则回溯 Base64 编解码器
  - `model-registry.ts` — 声明式模型/协议能力清单
  - `defaults.ts` — 开源中立官方模板端点与默认配置
- **`src/host/`**（纯 TS，运行在 PS UXP 宿主进程，打包为 `dist/host.js`）：
  - `index.ts` — UXP 面板入口、`window` + `<webview>` 双通道去重 RPC 调度
  - `storage.ts` — 本地配置读写、配置 JSON 导入导出、`readPluginJsonFile` 白名单读取插件内 JSON
  - `http-proxy.ts` — 宿主无 CORS HTTP 代理（支持 `AbortController` 与 Key 脱敏）
  - `ps/` — `bridge.ts`（`executeAsModal` + `suspendHistory`）、`capture.ts`、`pixels.ts`、`png-decode.ts`、`colorfix.ts`、`frequency-blend.ts`、`commit.ts`
- **`src/webview/`**（React + Zustand + Tailwind，打包为 `dist/webview/`）：
  - `core/` — `rpc-client.ts`、`task-queue.ts`、`preset-loader.ts`、`browser-mock-host.ts`、`providers/`（纯 TS 适配器：`base.ts`、`gateway.ts`、`gemini-banana.ts`、`openai-image.ts`、`seedream.ts`、`chat-copilot.ts`、`runninghub.ts`）
  - `store/` — `useConfigStore.ts`、`usePresetStore.ts`、`useWorkbenchStore.ts`、`workbenchHelpers.ts`、`useCopilotStore.ts`、`useCloudFlowStore.ts`
  - `ui/` — `App.tsx`、`SettingsDrawer.tsx`、`tabs/`（`EditWorkbench.tsx`、`CopilotChat.tsx`、`CloudFlows.tsx`）、`components/`
- **`public/`**（静态外置 JSON 数据，运行时按需懒加载）：
  - `presets/{index,portrait-hair,costume-props,lighting-atmosphere}.json`（73 条清洗后的 ACG/人像预设）
  - `runninghub-templates.json`（3 条精选 RunningHub 模板）
- **`scripts/`**：`prepare-dist.mjs`、`dev-uxp.mjs`、`build-release.ts`、`qa-check.mjs`、`extract-presets.mjs`
- **`legacy_ref/`**：旧版只读参考目录（严禁修改，打包发布产物时不会被包含）

---

## 3. 新机器迁移与环境恢复步骤

### 3.1 迁移工程源码
1. 将 `release/TuYang-Next-Project-Migration.zip`（或整个 `tuyang-next/` 目录排除 `node_modules/`）拷贝到新电脑并解压至任意无中文特殊符号路径（例如 `D:\dev\tuyang-next`）。
2. 确认新电脑已安装 **Node.js 20+**（当前验证版本为 `Node v24.21.0` / `npm 11.19.0`）。
3. 在项目根目录执行依赖安装与全量自检（Windows PowerShell 若禁用 `.ps1` 脚本，统一使用 `npm.cmd` / `npx.cmd`）：
   ```powershell
   npm.cmd install
   npx.cmd tsc --noEmit
   npm.cmd run test
   npm.cmd run build:release
   node scripts/qa-check.mjs
   ```
4. 可选初始化 Git 仓库进行版本管理：
   ```powershell
   git init
   git add .
   git commit -m "chore: TuYang Next v1.0.0-alpha.1 (Phase 1-4 complete)"
   ```

### 3.2 迁移个人 API Key 与插件安装
- **个人配置（不含在源码包内，保护隐私）**：
  1. 在旧电脑 Photoshop 内打开 TuYang Next → 右上角设置 → **导出配置 JSON**（保存为 `tuyang-next-config.json`）。
  2. 在新电脑安装插件：右键以**管理员身份运行** `release\TuYang-Next-Portable\一键安装到PS.bat`（macOS 运行 `一键安装到PS.command`，正版 CC 可直接双击 `release\TuYang-Next.ccx`）。
  3. 重启 Photoshop → 打开 TuYang Next → 设置 → **导入配置 JSON**，即可无损还原所有生图线路、AI 副驾驶线路、RunningHub 线路与自定义预设。

---

## 4. 已踩坑并固化的 Photoshop 2026 UXP 运行时铁律（维护必读）

以下 9 条均为实机踩坑后已完成架构级根治的硬约束，**后续维护严禁破坏**：

1. **禁止在 `src/host/` 使用命名空间导入 `import * as photoshop / uxp`**：Rollup `_interopNamespaceDefault` 会调用 `Object.getOwnPropertyDescriptor` 访问 UXP 原生 C++ 对象并立即崩溃。必须使用默认导入并保留 `vite.host.config.ts` 的 `interop: 'default'`（QA Rule 8 自动拦截）。
2. **禁止在 `dist/host.js` 引入调用 `TextDecoder("latin1")` 的库**（如 `fast-png`）：Photoshop UXP 不支持 `latin1` 解码器；PNG 解码统一走 `src/host/ps/png-decode.ts`（基于 `fflate`）（QA Rule 8 自动拦截）。
3. **UXP WebView 通信双通道去重**：Host 必须同时监听 `window` 与 `<webview>` 的 `message` 事件并按 `request.id` 去重。
4. **`action.batchPlay(commands, options)` 第 2 参数必须是非 `undefined` 对象**：PS C++ 绑定会直接报 `Argument 2 has an invalid type`；已在 `src/types/photoshop-uxp.d.ts`、`src/host/ps/bridge.ts` 和 `tests/e2e-uxp-host.test.ts` 锁死。
5. **UXP `postMessage` 尾随 `undefined` 序列化为 `null`**：`rpc-client.ts` 已在 `callHost()` 统一裁剪尾随 `undefined`，Host 侧对可选参数也需兼容 `undefined | null`。
6. **禁止在 Base64 或大图字符串上使用量词分组正则或 `...` 展开**：全仓所有 Base64 编解码与前缀清理必须统一复用 `src/core/base64.ts`，严禁重复实现（QA Rule 8 + `tests/base64-stress.test.ts` 自动拦截）。
7. **WebView2 `plugin:/` 资源与网络访问**：静态 JSON 必须优先通过 `hostRpc.readPluginJson`（由 `src/host/storage.ts` 白名单读取）再回退 `fetch`；所有外部 API 请求走 `hostRpc.httpRequest` / `httpAbort` 代理以彻底规避 CORS。
8. **Tailwind CSS 变量透明度陷阱**：不要对 raw hex CSS 变量（如 `bg-surface-0`）叠加 `/95` 透明度修饰符，会导致背景全透明；如需半透明请使用明确 hex（如 `bg-[#161616]/90`）。
9. **副驾驶接力尊重用户线路**：`applyFromCopilot` 严禁静默覆盖用户已选中并配置好 API Key 的生图线路（逻辑收口在 `workbenchHelpers.ts` 的 `resolveHandoffEndpoint()`）。

---

## 5. 后续维护与迭代清单

### 5.1 高频低成本维护方式
- **修改/新增 RunningHub 精选模板**：直接编辑 `public/runninghub-templates.json`（保持 2–4 个模板、每个 1–3 个核心参数，不要在 TS 中写节点解析器），保存后重新 `npm.cmd run build:release` 即可。
  - RunningHub 国内站 Base URL：`https://www.runninghub.cn`
  - RunningHub 国际站 Base URL：`https://www.runninghub.ai`
- **新增静态修图预设**：编辑 `public/presets/*.json` 并同步更新 `public/presets/index.json` 的 `count` / `totalCount`。
- **修改源码后发版固定四步曲**：
  ```powershell
  npx.cmd tsc --noEmit
  npm.cmd run test
  npm.cmd run build:release
  node scripts/qa-check.mjs
  ```

### 5.2 下一步待办建议（新环境接手即可继续）
1. **完成 Phase 4 实机终验（`E2E-06`）**：在 Photoshop 2026 中配置 RunningHub 国际站（`https://www.runninghub.ai`）或国内站 Key + WebApp ID，实测「Tab 1 候选图 → 送入云端超分 → 轮询/取消 → 无损回贴 → `Ctrl+Z` 单步撤回」。
2. **完成 L2 真机画质全矩阵验收**：按 `docs/TuYang_Test_Plan.md.md` 使用 50MP 16-bit 广色域人像原片实测 `PS-01 ~ PS-09`（含高低频纹理保留 `PS-07` 与极端边缘选区 `PS-02`）。
3. **正式开源发布 `v1.0.0`**：将 `package.json` 与 `manifest.json` 版本号由 `1.0.0-alpha.1` 升级为 `1.0.0`，重新运行 `npm.cmd run build:release`，上传 `TuYang-Next.ccx` 与 `TuYang-Next-Portable.zip` 至 GitHub Release。
4. **若用新 AI 会话继续开发**：直接让新会话先阅读 `AGENTS.md` 与本文件 `docs/PROJECT_HANDOFF_AND_PROGRESS.md`，即可在 1 分钟内无缝接手全部上下文。
