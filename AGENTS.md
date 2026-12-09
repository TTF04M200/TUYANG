# TuYang Next — Teamwork / Swarm 全局工程约束

## 1. 权威文档优先级
所有架构、接口、代码规范与验收标准严格以 `docs/` 下三份文档为最高依据，冲突时按以下优先级裁决：
1. `docs/TuYang_Decision_And_QA_Gate.md`（方向决策与质量红线）
2. `docs/TuYang_Refactor_Blueprint.md`（四层架构与 TypeScript 契约）
3. `docs/TuYang_Test_Plan.md`（阶段测试与真机验收标准）

## 2. 不可逾越的红线（Violation = 立即打回）
- **禁止改动 `legacy_ref/`**：旧工程仅作为只读参考，严禁修改旧文件，严禁整文件复制粘贴旧版 JS/CSS。
- **严禁跨阶段抢跑**：未经人工确认当前 Phase 验收通过，禁止提前编写下一阶段业务代码。
- **严禁违反单向依赖**：`src/core/` 与 `src/host/ps/`、`src/providers/` 必须保持纯 TypeScript，严禁反向引入任何 React / DOM / WebView 代码。
- **严禁引入重型依赖或偏离技术栈**：锁定 Bolt UXP（WebView 模式）+ React + TypeScript + Zustand + Tailwind CSS；禁止引入 AntD/MUI、禁止接入本地 ComfyUI、禁止把静态预设硬编码进运行时 JS。
- **视觉与画质底线**：UI 必须保持中性灰主底色 + 克制的轻工业风细节（提供纯净暗灰开关）；所有 PS 写入必须包裹在 `executeAsModal` + `suspendHistory` 内，保证单步 `Ctrl+Z` 无损撤回。

## 3. Swarm / Teamwork 角色编排与权限边界
- **@Architect（主控架构师）**：负责执行 `/plan` 拆解任务、锁定 `src/core/types.ts` 契约、协调各 Agent 接口对接与并行合流。
- **@PS-Engine（PS 摄影内核工程师）**：独占 `src/host/ps/` 目录。负责审计旧版采图与校色算法，用强类型 TS 重写 `bridge / capture / colorfix / commit`。
- **@UI-Bridge（前端与通信工程师）**：独占 `src/webview/` 与 Bolt UXP IPC 桥接层。负责中性灰轻工业风 Design Tokens、极简面板与状态管理。
- **@QA-Gatekeeper（质量与测试把关官）**：拥有阶段交付**一票否决权**。对照 `TuYang_Decision_And_QA_Gate.md` 与 `TuYang_Test_Plan.md` 审查代码依赖、类型安全（`tsc --noEmit`）、构建产物（`.ccx` + 绿色文件夹脚本），并输出真机测试核对表。

## 4. 协作交付协议
- 涉及跨目录修改前，必须由 `@Architect` 先锁定接口类型，各 Agent 再并行施工。
- 每个任务完成后必须经过 `@QA-Gatekeeper` 静态检查与红线核对，发现越界（如文件过大、漏掉 `suspendHistory`、出现 `any` 滥用、测试违反下方三条测试铁律）直接退回对应 Agent 修复。

## 5. 测试项编写硬性规则（后续新增与修改测试必须遵守）
1. **只准测用户真正能感知到的核心功能**：聚焦画质色彩、不偏色/不爆栈/不漏 Key、单步 `Ctrl+Z` 无损回贴、生图/副驾驶/云精修核心链路、配置升级不丢数据等端到端或用户可感知行为。
2. **不准自己考自己**：禁止测试写死的离线 Demo/常量、把 mock 原样塞进去再原样断言出来、或在运行时单测里重复校验静态资产文件（静态规范校验统一放 `scripts/qa-check.mjs`）。
3. **不准死抠内部细节**：禁止单测私有 helper、锁死内部状态流转数组、内部 `batchPlay` 指令顺序、请求报文非关键内部字段、精确报错文案或穷举几十种畸形 schema 字段组合。
