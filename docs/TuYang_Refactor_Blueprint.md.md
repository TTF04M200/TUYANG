# TuYang Next — Photoshop 摄影 AI 修图插件重构蓝图

> **文档用途**：本文档为 `TuYang` 插件彻底重构的顶层设计规范（Spec），用于直接对接 **Antigravity** 进行新仓库初始化、代码迁移与分阶段迭代开发。
> **核心原则**：**克制、干净、强边界、高可维护性**。一切设计与实现必须严格围绕“摄影图生图 MVP”展开，禁止过度设计与功能膨胀。

---

## 1. 产品定位与严格边界

### 1.1 目标用户与核心痛点
* **核心人群**：ACG / Cosplay 人像摄影师与后期修图师（个人及同好开源自用）。
* **核心 MVP 闭环**：在 Photoshop 2025+ 内直接桥接云端图像模型，完成 **`框选/采图 → 提示词/预设/参考图 → 云端图生图 → 自动校色/纹理保护 → 无损蒙版回贴（支持单步撤回）`**。
* **高频实战场景**：漫展/外景穿帮消除、假发炸毛与服装褶皱修整、特定角色道具添加与替换、氛围光影重塑、人像保真放大。

### 1.2 明确的非目标（Non-Goals / 开发红线）
Antigravity 在编码与架构演进中**严禁**引入以下内容：
1. **不接入本地 ComfyUI**：彻底剔除本地节点连接、本地模型扫描等所有 ComfyUI 逻辑。
2. **不做万能 RunningHub 节点编辑器**：RunningHub 仅做极简模板封装（内置 2–4 个精选工作流，如商业超分、锁脸精修），绝不开发通用动态节点图解析器。
3. **不内置强绑定商业渠道**：移除旧版硬编码中转（如 `ximilu-api.js`），所有模型请求统一走配置化端点协议，开源中立，未来中转商合作仅以“可选线路预设”接入。
4. **不做花哨重视觉**：禁止引入大面积高饱和背景、复杂动画或重型 UI 组件库（如 AntD / MUI），避免干扰摄影师肉眼判色。

---

## 2. 技术栈与工程规范（方案 A）

锁定为单人 + AI 协作下维护成本最低的现代化 UXP 架构：

| 层级 | 选型 | 选型原因与约束 |
| :--- | :--- | :--- |
| **工程脚手架** | **Bolt UXP（WebView 模式）** | 原生打通 Host 与 WebView 双端热重载、强类型 RPC 通信及 `.ccx` 打包，避开 UXP 原生渲染引擎的 CSS 缺陷 |
| **开发语言** | **TypeScript（Strict Mode）** | 强制前后端通信与接口契约类型安全，杜绝散装 JS 隐式耦合 |
| **UI 框架** | **React 18+（函数组件）** | 生态与 AI 编码准确率最高，开源社区接手成本最低 |
| **状态管理** | **Zustand** | 轻量无样板代码，统一管理任务队列、选区上下文、预设库与设置状态 |
| **样式方案** | **Tailwind CSS + CSS Variables** | 通过设计 Token 控制“中性灰底色 + 轻工业风细节”，替代旧版 8 个散装 CSS |
| **运行目标** | **Adobe Photoshop 2025+** | UXP Manifest v5，兼容正版 CC 安装与国内绿色文件夹直接加载 |

### 关键架构红线
* **单向依赖原则**：`UI (WebView) → Core Services → Providers / PS Host`，底层模块绝不允许反向依赖 React 或任何 UI 状态。
* **网络请求归口**：统一由适配层（`providers/`）发起，严格通过 `manifest.json` 声明网络权限，支持自定义 BaseURL 与自定义请求头以适配各类中转网关。
* **纯数据外置**：静态预设与工作流模板全部以纯 JSON 存储在 `public/` 并在运行时按需懒加载，禁止将数百 KB 文本硬编码进 JS Bundle。

---

## 3. 四层架构与目录规划

```text
tuyang-next/
├── manifest.json                     # UXP v5 配置（声明 PS 2025+ 最低版本与网络/文件权限）
├── scripts/
│   └── build-release.ts              # 构建脚本：同时产出 .ccx + 免安装绿色目录 + Win/Mac 安装脚本
├── public/
│   ├── presets/                      # 从旧版清洗拆分的静态预设 JSON（按分类懒加载）
│   │   ├── index.json                # 分类索引
│   │   ├── portrait-hair.json        # 人像面部 / 表情 / 假发
│   │   ├── costume-props.json        # 服装褶皱 / 道具替换 / 穿帮消除
│   │   └── lighting-atmosphere.json  # 光影重塑 / 场景氛围
│   └── runninghub-templates.json     # 精选 2–4 个 RunningHub 工作流极简声明
├── src/
│   ├── shared/                       # [Host 与 WebView 共享的纯类型与常量]
│   │   ├── types.ts                  # 全局核心契约（Task / Provider / Capture / Preset / RPC）
│   │   ├── model-registry.ts         # 声明式模型能力清单（Nano Banana / GPT Image / Seedream）
│   │   └── defaults.ts               # 默认配置与官方直连端点模板
│   ├── host/                         # [UXP 宿主层：纯 TS，负责 PS 内核与本地持久化]
│   │   ├── index.ts                  # UXP 入口与 Bolt RPC 服务注册
│   │   ├── ps/
│   │   │   ├── bridge.ts             # executeAsModal + suspendHistory 统一安全包装
│   │   │   ├── capture.ts            # 整图 / 选区+上下文外扩裁切 / 参考图层抓取 + sRGB 8-bit 转换
│   │   │   ├── colorfix.ts           # 边缘重叠带 Lab 校色算法（无状态纯函数）
│   │   │   ├── frequency-blend.ts    # 整图改氛围时的原图高频纹理保留回贴
│   │   │   └── commit.ts             # 对齐原选区坐标、自动羽化蒙版、规范图层命名
│   │   └── storage.ts                # 本地配置与用户自定义预设读写、JSON 导入导出
│   └── webview/                      # [WebView UI 层：React + Zustand + Tailwind]
│       ├── core/
│       │   ├── rpc-client.ts         # 强类型 Host RPC 客户端封装
│       │   ├── task-queue.ts         # 异步并发出图队列、取消、重试、候选图本地缓存
│       │   └── providers/            # 云端模型协议适配器（纯 TS，零 React 依赖）
│       │       ├── base.ts           # ImageEditProvider / ChatProvider 接口
│       │       ├── gateway.ts        # EndpointProfile 统一请求与鉴权路由
│       │       ├── gemini-banana.ts  # Nano Banana (Gemini Image) 适配器
│       │       ├── openai-image.ts   # GPT Image 适配器
│       │       ├── seedream.ts       # Seedream 适配器
│       │       ├── chat-copilot.ts   # AI 副驾驶（多模态看图写词）
│       │       └── runninghub.ts     # 极简 RunningHub 提交、轮询与取图器
│       ├── store/                    # Zustand 状态切片
│       │   ├── useWorkbenchStore.ts  # 修图台选区、提示词、参考图、候选结果
│       │   ├── useCopilotStore.ts    # AI 副驾驶多轮会话
│       │   ├── useConfigStore.ts     # API Key、线路配置、主题开关
│       │   └── usePresetStore.ts     # 静态 + 自定义预设检索与管理
│       ├── styles/
│       │   ├── tokens.css            # 中性灰基础色板 + 轻工业风变量 + 纯净模式切换
│       │   └── industrial.css        # 极克制的 1px 线框、等宽刻度、角标样式
│       └── ui/
│           ├── App.tsx               # 3-Tab 顶栏 + 设置抽屉外壳
│           ├── components/           # 通用极简组件（选区预览、参考图槽、对比滑块、任务卡片）
│           ├── tabs/
│           │   ├── EditWorkbench.tsx # Tab 1: 核心修图台（MVP 主战场）
│           │   ├── CopilotChat.tsx   # Tab 2: AI 副驾驶（独立对话 + 一键填入修图台）
│           │   └── CloudFlows.tsx    # Tab 3: RunningHub 精选云端精修
│           └── SettingsDrawer.tsx    # 抽屉式设置（线路管理 / 主题切换 / 配置导入导出）
```

---

## 4. 核心技术模块规范

### 4.1 PS 摄影级画质内核（`src/host/ps/`）
本模块是产品的核心护城河，必须提供三种回贴保护机制：
1. **智能局部采图与上下文外扩（默认模式，覆盖 80% 场景）**：
   * 读取当前文档选区 Bounding Box，自动向外扩充可配置的上下文留白（默认 `20%`），供云端模型感知周边环境光与透视；非选区像素完全不动，保留原片 5000 万级像素画质。
   * 自动处理 16-bit/32-bit 与非 sRGB 色域的安全降采样与格式转换（PNG/JPEG 压缩至模型最优尺寸）。
2. **自动校色后处理（`colorfix.ts`）**：
   * 回贴前优先采样**“外扩重叠带”**（选区之外、外扩框之内）的生成图与原图像素差异，在 Lab 空间计算亮度（L）与色偏（a/b）均值及标准差补偿，消除云端模型局部偏黄、提亮或对比度漂移。
   * 在候选图卡片上提供一键开关，允许摄影师自由对比校色前后效果。
3. **整图氛围模式的高频纹理回填（`frequency-blend.ts`）**：
   * 当用户对整图做光影/色调大改导致小图放大变糊时，提供“保留原片纹理”回贴选项：基于高低频分离/混合模式，保留模型的新光影与色阶，叠回原图皮肤毛孔、睫毛与服装布料细节。
4. **无损回贴与单步撤回（`commit.ts` + `bridge.ts`）**：
   * 所有修改严格落在新图层，自动对齐原始画布坐标并附带羽化图层蒙版，按 `[模型简称] 简短描述 HH:mm` 自动命名。
   * 所有写操作必须包裹在 `core.executeAsModal` 与 `document.suspendHistory` 中，确保摄影师按一次 `Ctrl/Cmd + Z` 即可完整回退。

### 4.2 统一云端模型与中转适配层（`providers/`）
* **配置化端点（`EndpointProfile`）**：
  * 将“模型协议类型”与“服务商线路”彻底分离。支持官方直连与任意兼容中转站，只需配置 `baseUrl`、`apiKey`、`protocol` 与 `modelMapping`。
* **声明式能力清单（`model-registry.ts`）**：
  * 定义 `Nano Banana`、`GPT Image`、`Seedream` 的能力边界（最大参考图数量、是否支持原生 Mask、可选画幅与分辨率档位）。UI 参数区完全由能力清单动态驱动，禁止在组件中硬编码模型分支 `if/else`。
* **异步任务队列（`task-queue.ts`）**：
  * 生成请求不阻塞 PS 画布操作；支持后台并发（如一次抽 2–4 张候选图）、取消任务、失败重试与结果缩略图缓存；支持点击任意候选图“无损回贴”或“一键接力送入 RunningHub 超分”。

### 4.3 界面布局与视觉规范（轻工业极简风）
* **3-Tab 顶栏 + 抽屉设置**：
  * **Tab 1 修图台（MVP 核心）**：一屏内完成高频操作——`[采图模式/参考图槽] → [提示词框 + 快捷预设检索] → [模型与精简参数] → [生成]`；底部为候选结果流，每张卡自带「无损回贴」「自动校色开关」「前后对比」「送入云端超分」。
  * **Tab 2 AI 副驾驶（方案 B）**：专攻静态预设覆盖不到的复杂修改（如给指定角色加特定道具、限定某部位修改其他不变）。顶部常驻「抓取当前画布/选区」「添加参考图」；AI 返回的结构化修改建议卡片底部内置**「一键填入修图台」**与**「直接生图」**按钮。
  * **Tab 3 云端精修（RunningHub）**：读取 `runninghub-templates.json` 极简清单，只渲染选定模板的 1–3 个核心参数，复用底层的采图与无损回贴管线。
  * **设置抽屉**：线路与 API Key 管理、视觉模式开关（轻工业风 / 纯净暗灰）、配置文件一键导入/导出 JSON。
* **防偏色视觉规范**：
  * 面板背景严格采用贴近 Photoshop 原生界面的无色偏中性灰（如 `#1E1E1E` / `#262626` / `#323232`）。
  * 个人工业风特色（复用旧版 `Saira` 字体与轻线条元素）仅体现在标题/数值排版、1px 精细分割线、微弱角标与极小面积的状态强调色上。

---

## 5. 核心 TypeScript 接口契约（供直接落盘至 `src/shared/types.ts`）

```typescript
// 1. 采图模式与载荷
export type CaptureMode = 'selection_padded' | 'full_canvas' | 'active_layer';

export interface RectBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface CapturePayload {
  documentId: number;
  documentWidth: number;
  documentHeight: number;
  mode: CaptureMode;
  selectionBounds?: RectBounds;     // 原始选区坐标
  paddedBounds: RectBounds;         // 实际外扩裁切坐标（回贴对齐依据）
  paddingRatio: number;             // 默认 0.2
  imageBase64: string;              // 8-bit sRGB 输入底图
  maskBase64?: string;              // 可选二值/羽化遮罩（供 GPT Image 等使用）
  mimeType: 'image/png' | 'image/jpeg';
}

// 2. 回贴选项
export interface CommitOptions {
  capture: CapturePayload;
  resultBase64: string;
  layerName: string;
  enableColorFix: boolean;          // 是否开启外扩重叠带 Lab 自动校色
  preserveHighFreqTexture: boolean; // 整图模式是否保留原片高频纹理
  maskFeatherPx: number;            // 自动蒙版羽化半径
}

// 3. 渠道线路配置（解耦官方直连与第三方中转）
export type ProviderProtocol = 'gemini-image' | 'openai-image' | 'seedream' | 'openai-chat' | 'runninghub';

export interface EndpointProfile {
  id: string;
  name: string;
  protocol: ProviderProtocol;
  baseUrl: string;
  apiKey: string;
  modelId: string;                  // 实际请求模型名（中转站映射用）
  customHeaders?: Record<string, string>;
}

// 4. 统一图像编辑协议
export interface ImageEditRequest {
  endpoint: EndpointProfile;
  baseImage: CapturePayload;
  referenceImages?: string[];       // 额外参考图 base64（如道具图、人设图）
  prompt: string;
  aspectRatio?: string;
  resolutionTier?: '1K' | '2K' | '4K';
  signal?: AbortSignal;
}

export interface ImageEditResult {
  imageBase64: string;
  mimeType: string;
  revisedPrompt?: string;
  durationMs: number;
}

export interface ImageEditProvider {
  readonly protocol: ProviderProtocol;
  editImage(req: ImageEditRequest): Promise<ImageEditResult>;
}

// 5. 极简 RunningHub 精选模板定义
export interface RunningHubTemplate {
  id: string;
  name: string;                     // 如："商业级无损超分 2x" / "Cos 锁脸细节精修"
  description: string;
  webappId: string;
  imageNodeId: string;              // 主输入图节点映射
  refImageNodeId?: string;          // 可选参考图/锁脸图节点映射
  params: Array<{
    key: string;
    label: string;
    nodeId: string;
    fieldName: string;
    type: 'number' | 'string' | 'select';
    defaultValue: string | number;
    options?: Array<{ label: string; value: string | number }>;
  }>;
}

// 6. 静态/自定义预设结构
export interface PresetItem {
  id: string;
  category: 'portrait' | 'costume_props' | 'lighting' | 'custom';
  title: string;
  tags: string[];
  prompt: string;
  recommendedModel?: 'gemini-image' | 'openai-image' | 'seedream';
}

// 7. Host ↔ WebView 强类型 RPC 契约
export interface HostRpcApi {
  getDocumentSummary(): Promise<{ id: number; name: string; width: number; height: number; hasSelection: boolean } | null>;
  captureImage(mode: CaptureMode, paddingRatio?: number): Promise<CapturePayload>;
  captureActiveLayerAsReference(): Promise<string>; // 返回 base64 作为参考图
  commitResultLayer(options: CommitOptions): Promise<{ layerId: number }>;
  loadConfig(): Promise<string | null>;
  saveConfig(json: string): Promise<void>;
  exportConfigFile(json: string): Promise<boolean>;
  importConfigFile(): Promise<string | null>;
}
```

---

## 6. 旧工程（`TuYang.zip`）资产迁移对照表

Antigravity 在参考旧版源码时，严格按以下策略执行“抽干精华、清理历史债”：

| 旧版路径 | 处置策略 | 对接执行要求 |
| :--- | :--- | :--- |
| `host/legacy/ps-io.js`<br>`host/legacy/ps-pixels.js` | **审计提炼 → 重写** | 仅提取已验证的 `batchPlay` / `imaging.getPixels` 选区读取、坐标系换算与图层写入细节，重写进 `src/host/ps/` 并补全严格类型与边界兜底 |
| `host/colorfix.js` | **提炼升级** | 保留色彩校正核心数学逻辑，改造为支持“外扩边缘重叠带采样”的纯函数模块 `src/host/ps/colorfix.ts` |
| `shared/preset-catalog.js` (670 KB)<br>`panel/hemisynth-prompts.js` (125 KB) | **脚本清洗 → JSON** | 编写一次性 Node 转换脚本提取并去重，按 ACG 人像摄影场景归类输出为 `public/presets/*.json` |
| `panel/assets/Saira-latin.woff2`<br>`panel/assets/lucide-subset.js` | **直接保留** | 复用为新版轻工业风排版字体与轻量图标集 |
| `host/legacy/ai-api.js`<br>`host/openai.js`<br>`host/ximilu-api.js` | **彻底废弃** | 仅可参考接口字段格式，全部按 `EndpointProfile` + `providers/` 协议重写 |
| `host/legacy/runninghub.js`<br>`host/runninghub-*.js` | **极简重写** | 丢弃复杂目录与节点解析器，仅提炼“上传图片 → 提交任务 → 轮询状态 → 拉取结果”四步最简 API 逻辑 |
| `panel/app.js` (308 KB)<br>`panel/chat-panel.js` 等全部 UI 脚本 | **彻底废弃** | 巨石耦合代码，全部使用 React + Zustand + Tailwind 重新实现 |
| 8 个 `endfield*.css` 与大尺寸背景图 | **彻底废弃** | 替换为 `tokens.css` + `industrial.css`，严控包体并消除偏色干扰 |

---

## 7. 分发与安装体验设计（兼容正版与国内绿色环境）

通过 `scripts/build-release.ts` 在每次发布时同步输出两套产物：
1. **标准安装包（`TuYang-Next.ccx`）**：供正版 Creative Cloud 用户双击安装。
2. **绿色免安装版（`TuYang-Next-Portable.zip`）**：
   * 内含可直接加载的插件编译目录。
   * 附带 Windows `一键安装到PS.bat` 与 macOS `一键安装到PS.command`，自动探测本机 Photoshop 2025+ 的 `Plug-ins` 目录完成复制（支持用户手动输入自定义 PS 安装路径）。
3. **无痛升级与配置迁移**：所有 API Key、中转线路和个人预设支持在设置抽屉内一键导出/导入单个 `.json` 文件，重装插件或换机零配置成本。

---

## 8. 分阶段研发里程碑（给 Antigravity 的执行顺序）

请严格按以下 4 个阶段串行推进，**每一阶段必须通过验收标准后再进入下一阶段**：

### Phase 1：工程基座 + PS 摄影内核（MVP 地基）
* **任务**：
  1. 使用 Bolt UXP（WebView + React + TypeScript）初始化新工程，配置 Zustand、Tailwind CSS 与 `manifest.json`（PS 2025+）。
  2. 落地 `src/shared/types.ts` 契约与 Host ↔ WebView 强类型 RPC 通道。
  3. 参考旧版 `ps-io.js`、`ps-pixels.js`、`colorfix.js`，完整实现 `src/host/ps/` 下的 `bridge`、`capture`（含外扩裁切）、`colorfix`（边缘重叠带校色）、`frequency-blend`（高频纹理保留）与 `commit`（自动羽化蒙版 + 单步撤回）。
  4. 制作一个极简测试调试页，用本地 Mock 图像跑通完整采图 → 校色 → 回贴闭环。
* **验收标准**：在 PS 2025+ 中框选任意区域，点击采集并回贴模拟图，坐标 100% 像素级对齐、无明显边缘色差、自动附带羽化蒙版，按一次 `Ctrl+Z` 完整撤销。

### Phase 2：三大模型适配 + 核心修图台 MVP（可投入实拍内测）
* **任务**：
  1. 实现 `EndpointProfile` 配置存储（含 JSON 导入导出）与 `providers/` 下的 `Nano Banana (Gemini)`、`GPT Image`、`Seedream` 三个适配器。
  2. 实现 `task-queue.ts`（异步并发、中断取消、多候选图缓存）。
  3. 编写清洗脚本将旧版 670 KB 静态预设转为 `public/presets/*.json` 并实现搜索与分类过滤。
  4. 按“中性灰 + 轻工业风 + 纯净模式开关”落地 **Tab 1 修图台** 与 **设置抽屉**。
* **验收标准**：配好任意官方或中转 Key，在 PS 内真实完成 ACG 人像去杂物、换道具、改光影，全流程一屏直达且不卡顿 PS 主界面。

### Phase 3：AI 副驾驶（补齐复杂改图闭环）
* **任务**：
  1. 实现 `chat-copilot.ts`（支持 OpenAI 兼容及 Gemini 多模态接口）。
  2. 落地 **Tab 2 AI 副驾驶**：支持一键抓取当前 PS 画布/选区截图与多张参考图作为视觉上下文。
  3. 设计系统提示词引导 LLM 输出结构化“修图执行建议卡”，支持**一键将生成的专业 Prompt 填入 Tab 1 修图台**或直接触发出图。
* **验收标准**：面对静态预设无法解决的特定角色道具/局部约束需求，可通过看图对话生成精准提示词并一键流转至修图台出图。

### Phase 4：RunningHub 精选流 + 打包与开源发布
* **任务**：
  1. 敲定 2–4 个精选 RunningHub 工作流并写入 `public/runninghub-templates.json`。
  2. 实现极简 `runninghub.ts`（上传 → 提交 → 轮询 → 下载），落地 **Tab 3 云端精修**，并在 Tab 1 候选图卡片上挂载「接力送入云端超分」快捷入口。
  3. 编写 `scripts/build-release.ts`，自动生成 `.ccx`、绿色版压缩包及 Win/Mac 一键安装脚本，完善 `README.md` 与开源协议。
* **验收标准**：普通用户下载绿色版双击脚本即可在 PS 2025+ 中启用，完整跑通三大模型 + AI 副驾驶 + RunningHub 超分精修全链路。