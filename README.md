# TuYang Next

面向 Adobe Photoshop 2025+（v26.0+）的开源 UXP 摄影 AI 修图插件。将 AI 局部修图、多模态视觉审片与云端工作流无缝融入 Photoshop，同时严守专业摄影修图所需的色彩准确与无损工作流。

## 核心特性

### 三大工作区

- **Tab 1 · 修图台**：支持选区自适应外扩与整画布采图，内置参考图槽位、外置摄影预设库、并发任务队列与一键局部回贴。
- **Tab 2 · AI 副驾驶**：支持多模态视觉审片，自动生成结构化修图方案卡，一键派发至修图台执行。
- **Tab 3 · RunningHub 精选云端流**：面向商业级超分、Cos 锁脸精修、肤质重塑等高频场景，提供零节点连线的轻量参数面板、异步任务轮询与无损回贴。

### PS 摄影级无损内核

- **选区自适应外扩**：自动向外扩展重叠采图带，为 AI 提供充分的周边语义与光影上下文。
- **重叠带 CIE Lab ColorFix**：基于重叠带像素统计自动校正亮度与色偏，消除局部生成接缝。
- **高低频纹理保留（Frequency Blend）**：保留原始皮肤毛孔、发丝与布料高频细节，降低 AI 涂抹感。
- **羽化蒙版与单步 `Ctrl+Z`**：所有 Photoshop 写入均包裹在 `executeAsModal` + `suspendHistory` 事务中，自动生成带羽化蒙版的新图层，支持单步 `Ctrl+Z` 完整无损撤回。

### 视觉与开源中立架构

- **中性灰防偏色 UI**：采用克制的轻工业中性灰面板，并支持一键切换**纯净暗灰**模式，减少对修图师色彩判断的干扰。
- **BYOK 配置化端点**：完全开放用户自定义 API 端点与密钥，支持配置 JSON 一键导入导出，不绑定任何商业中转站。

## 环境要求

- **Adobe Photoshop 2025 或更新版本**（`v26.0+`）
- **操作系统**：Windows / macOS

## 安装方式

### 1. 标准 `.ccx` 安装包（推荐正版 Creative Cloud 用户）

直接双击 `TuYang-Next.ccx`，通过 Adobe Creative Cloud 自动完成安装。

### 2. 免安装绿色版（`TuYang-Next-Portable.zip`）

解压 `TuYang-Next-Portable.zip` 后，先关闭 Photoshop，再按系统执行：

- **Windows**：双击运行 `一键安装到PS.bat`（如提示权限不足，请右键“以管理员身份运行”）。
- **macOS**：双击运行 `一键安装到PS.command`（或在终端赋予执行权限后运行）。
- **手动安装**：将解压出的 `TuYang-Next` 目录完整复制至 Photoshop 2025+ 的 `Plug-ins` 目录。

安装完成后重启 Photoshop，在顶部菜单 **增效工具 → TuYang Next** 中打开面板。

## 快速配置指南

在面板设置中配置你的自有 API 端点（BYOK）：

1. **生图线路（Tab 1 修图台）**：支持 **Nano Banana（Gemini Image）**、**GPT Image**、**Seedream**，可填入官方直连或自建兼容端点地址、Model ID 与 API Key。
2. **AI 副驾驶线路（Tab 2）**：支持 **OpenAI** 与 **Gemini** 多模态视觉对话兼容线路。
3. **RunningHub 云端流（Tab 3）**：支持 **国内站**（`https://www.runninghub.cn`）与 **国际站**（`https://www.runninghub.ai`），填写 RunningHub API Key 后，在精选模板中绑定你自己的 **WebApp ID** 即可运行。

所有端点与自定义预设均支持 JSON 一键导入/导出（请妥善保管含 API Key 的本地配置文件）。

## 本地开发、测试与打包

```bash
# 安装依赖
npm install

# 启动本地开发（WebView + UXP Host 监听）
npm run dev

# 运行单元测试
npm run test

# 执行架构与质量门禁检查
node scripts/qa-check.mjs

# 构建生产产物并生成 .ccx 与免安装绿色版发布包（输出至 release/）
npm run build:release
```

## 开源声明与许可证

- **零商业绑定**：项目保持开源中立，不内置、不强制依赖任何商业中转站或付费代理。
- **纯本地配置与隐私保护**：所有 API Key 与配置仅保存在本地，插件不会向开发者或任何第三方遥测服务器收集用户图片、提示词或密钥（请求仅直发至你自行配置的 API 端点）。
- **开源协议**：本项目基于 [MIT License](LICENSE) 开源。
