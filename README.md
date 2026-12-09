# TUYANG (TuYang Next)

面向 **Adobe Photoshop 2025+（v26.0+）** 的开源 UXP 摄影 AI 修图与副驾驶插件。将 AI 局部修图、3D 重打光、多模态视觉审片与云端工作流无缝融入 Photoshop，同时严守专业摄影修图所需的色彩准确与无损工作流。

> **许可协议**：本项目基于 **CC BY-NC-SA 4.0（署名-非商业性使用-相同方式共享 4.0）** 开源——**允许学习、使用与二次修改，必须保留原作者署名，严禁任何形式的商业用途**。详情见 [LICENSE](LICENSE)。

## 核心特性

### 三大工作区

- **生成（修图台）**：
  - 支持选区自适应外扩与整画布采图，内置参考图槽位（`@图N` 快捷引用）、外置摄影预设库、并发任务队列、多轮「继续修」与一键局部回贴。
  - **智能 `AUTO` 画幅**：自动按当前采图/画布比例匹配最接近的标准画幅（兼容 `16:9`、`21:9` 等宽屏/超宽屏），不再误判为 `1:1`。
  - **全模型适配**：
    - **Nano Banana 3（Gemini Image）**：支持最高 `8K`、14 张参考图、14 种画幅、思考深度、高清放大、硬蒙版、联网搜索、透明背景与视觉通道图（深度图 / 3D 法线图 / 实例分割）。
    - **Seedream 5.0 / 5.5**：支持透明背景与最高 10 张参考图。
    - **Qwen Image**：支持 DashScope 原生与兼容中转站，支持提示词扩展与反向提示词。
    - **GPT Image**：兼容 OpenAI `/images/edits` 协议。
    - **RunningHub 标准图像模型 API（OpenAPI v2）**：支持 Gemini / Seedream / Qwen / GPT 等官方标准生图模型。
  - 支持在设置中**双击模型名自定义显示别名**（实际请求仍发送 API 原始 Model ID），并内置完整 AI 请求日志与一键复制。
- **对话（AI 副驾驶）**：
  - 支持 OpenAI / Gemini / Anthropic 多模态视觉对话，最多附带 **10 张图片（含主图）**，自动生成结构化修图方案卡，一键派发至修图台执行。
- **工具（重打光 & 云端流）**：
  - **重打光**：交互式 3D 光球布光，支持自定义环境光色、三档控制强度与精确 HEX 色值提示词编译，一键联动修图台与 Banana 3 深度思考。
  - **RunningHub 云端流**：面向超分、锁脸精修等高频场景的轻量参数面板与无损回贴。

### PS 摄影级无损内核

- **选区自适应外扩**：自动向外扩展重叠采图带，为 AI 提供充分的周边语义与光影上下文。
- **重叠带 CIE Lab ColorFix**：基于重叠带像素统计自动校正亮度与色偏，消除局部生成接缝。
- **高低频纹理保留（Frequency Blend）**：保留原始皮肤毛孔、发丝与布料高频细节，降低 AI 涂抹感。
- **单步 `Ctrl+Z` 无损撤回**：所有 Photoshop 写入均包裹在 `executeAsModal` + `suspendHistory` 事务中，自动生成带羽化蒙版的新图层。

### 视觉与开源中立架构

- **中性灰防偏色 UI**：克制的轻工业中性灰面板，支持一键切换**纯净暗灰**模式与界面字体缩放。
- **BYOK 纯本地配置**：不绑定任何商业中转站，所有 API Key 仅存储在本地，支持配置 JSON 一键导入/导出。

## 环境要求

- **Adobe Photoshop 2025 或更新版本**（`v26.0+`）
- **操作系统**：Windows / macOS

## 安装方式

### 1. 免安装绿色版（推荐，`TuYang-Next-Portable.zip`）

解压后请先关闭 Photoshop，再按系统运行：

- **Windows**：双击运行 `一键安装到PS.bat`（支持自动识别本机所有 Photoshop 安装位置，检测到多个版本时提供选择或全部安装；若提示权限不足请右键“以管理员身份运行”）。
- **macOS**：双击运行 `一键安装到PS.command`（或在终端赋予执行权限后运行）。
- **手动安装**：将 `TuYang-Next` 文件夹完整复制至 Photoshop 2025+ 的 `Plug-ins` 目录。

### 2. 标准 `.ccx` 安装包（正版 Creative Cloud 用户）

直接双击 `TuYang-Next.ccx`，通过 Adobe Creative Cloud 自动安装。

安装完成后重启 Photoshop，在顶部菜单 **增效工具 → TUYANG** 打开面板。

## 本地开发、测试与打包

```bash
# 安装依赖
npm install

# 启动本地开发（WebView + UXP Host 监听）
npm run dev

# 类型检查
npm run typecheck

# 运行全量单元测试
npm test

# 执行架构与质量门禁检查
npm run qa

# 构建生产产物并生成 .ccx 与免安装绿色版发布包（输出至 release/）
npm run build:release
```

## 作者与开源协议

- **作者**：三千繁华
- **QQ**：`3083713610`
- **GitHub**：https://github.com/TTF04M200/TUYANG
- **许可协议**：[CC BY-NC-SA 4.0（署名-非商业性使用-相同方式共享 4.0）](LICENSE) — 允许学习与修改，**严禁商用**。
