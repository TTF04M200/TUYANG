// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { zipSync, type Zippable } from 'fflate';

const ROOT = resolve(process.cwd());
const DIST_DIR = resolve(ROOT, 'dist');
const RELEASE_DIR = resolve(ROOT, 'release');
const PLUGIN_FOLDER_NAME = 'PS-TUYANG';
const PORTABLE_DIR = resolve(RELEASE_DIR, `${PLUGIN_FOLDER_NAME}-Portable`);

function buildWinInstallBat(): string {
  const psDetectCmd = [
    String.raw`[Console]::OutputEncoding=[Text.Encoding]::UTF8;`,
    String.raw`$f=New-Object Collections.Generic.List[string];$s=New-Object Collections.Generic.HashSet[string]([StringComparer]::OrdinalIgnoreCase);`,
    String.raw`function A([string]$r){if(!$r){return};$p=$r.Trim().Trim([char]34).TrimEnd([char]92);if($p -match '"(.+?\.exe)"'){$p=$Matches[1]};if($p -match '\.exe$'){$p=Split-Path $p};if($p -match '[\\/]Plug-ins$'){$p=Split-Path $p};if(!$p -or !(Test-Path -LiteralPath $p -PathType Container)){return};if(!(Test-Path -LiteralPath "$p\Photoshop.exe") -and !(Test-Path -LiteralPath "$p\Plug-ins")){return};$q=(Get-Item -LiteralPath $p).FullName.TrimEnd([char]92);if($s.Add($q)){$f.Add($q)}};`,
    String.raw`foreach($k in 'HKLM:\SOFTWARE\Adobe\Photoshop','HKLM:\SOFTWARE\WOW6432Node\Adobe\Photoshop'){if(Test-Path $k){gci $k -ea 0|%{A (gp $_.PSPath -Name ApplicationPath -ea 0).ApplicationPath}}};`,
    String.raw`foreach($k in 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\Photoshop.exe','HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\Photoshop.exe'){if(Test-Path $k){$x=gp $k -ea 0;A $x.Path;A $x.'(default)'}};`,
    String.raw`foreach($k in 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*','HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*','HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*'){gp $k -ea 0|?{$_.DisplayName -like '*Adobe Photoshop*'}|%{A $_.InstallLocation;A $_.DisplayIcon}};`,
    String.raw`gps Photoshop -ea 0|%{A $_.Path};`,
    String.raw`try{$w=New-Object -Com WScript.Shell;foreach($m in "$env:ProgramData\Microsoft\Windows\Start Menu\Programs","$env:APPDATA\Microsoft\Windows\Start Menu\Programs"){if(Test-Path $m){gci $m -Filter *Photoshop*.lnk -Recurse -ea 0|%{A $w.CreateShortcut($_.FullName).TargetPath}}}}catch{};`,
    String.raw`foreach($d in [IO.DriveInfo]::GetDrives()){if($d.DriveType -eq 'Fixed' -and $d.IsReady){foreach($u in 'Program Files\Adobe','Program Files (x86)\Adobe','Adobe'){$b=Join-Path $d.RootDirectory.FullName $u;if(Test-Path $b){gci $b -Dir -Filter *Photoshop* -ea 0|%{A $_.FullName}}}}};`,
    String.raw`foreach($d in @($f)){$p=Split-Path $d;if($p -and (Test-Path $p)){gci $p -Dir -Filter *Photoshop* -ea 0|%{A $_.FullName}}};`,
    String.raw`$f|sort -Desc|%{"PSFOUND|$(Split-Path $_ -Leaf)|$(Join-Path $_ Plug-ins)"}`,
  ].join('');
  const psEncoded = Buffer.from(psDetectCmd, 'utf16le').toString('base64');

  return [
    '@echo off',
    'chcp 65001 >nul',
    'setlocal EnableDelayedExpansion',
    'title TUYANG - Photoshop 2025+ 一键绿色安装',
    'echo ============================================================',
    'echo   TUYANG (Photoshop 2025+ UXP) 免安装绿色目录部署脚本',
    'echo   作者: 三千繁华 ^| QQ: 3083713610 ^| CC BY-NC-SA 4.0 (禁止商用)',
    'echo   GitHub: https://github.com/TTF04M200/TUYANG',
    'echo ============================================================',
    'echo.',
    'set "SRC_DIR=%~dp0' + PLUGIN_FOLDER_NAME + '"',
    'if not exist "!SRC_DIR!\\manifest.json" (',
    '  echo [错误] 找不到插件目录 "!SRC_DIR!"',
    '  echo 请完整解压缩包后再运行本脚本。',
    '  pause',
    '  exit /b 1',
    ')',
    'echo 正在自动识别本机 Photoshop 安装位置，请稍候...',
    'set "CAND_COUNT=0"',
    `for /f "usebackq tokens=1,2,3 delims=|" %%A in (\`powershell -NoProfile -ExecutionPolicy Bypass -EncodedCommand "${psEncoded}" 2^>nul\`) do (`,
    '  if "%%A"=="PSFOUND" (',
    '    set "CAND_NAME=%%B"',
    '    set "CAND_PATH=%%C"',
    '    call :add_candidate',
    '  )',
    ')',
    'if !CAND_COUNT! equ 0 (',
    '  for /f "tokens=2,*" %%A in (\'reg query "HKLM\\SOFTWARE\\Adobe\\Photoshop" /s /v ApplicationPath 2^>nul ^| findstr /c:"REG_SZ"\') do (',
    '    set "CAND_NAME=Adobe Photoshop"',
    '    set "CAND_PATH=%%B"',
    '    call :add_candidate',
    '  )',
    ')',
    'echo.',
    'set "SEL_COUNT=0"',
    'if !CAND_COUNT! equ 1 (',
    '  echo 已自动识别到 Photoshop:',
    '  echo   !CAND_NAME_1!',
    '  echo   Plug-ins 目录: !CAND_1!',
    '  echo.',
    '  set "USE_DETECTED="',
    '  set /p "USE_DETECTED=直接安装到此目录? [Y/n] (回车默认 Y): "',
    '  if /i not "!USE_DETECTED!"=="n" (',
    '    set "SEL_COUNT=1"',
    '    set "SEL_1=!CAND_1!"',
    '  )',
    ')',
    'if !CAND_COUNT! gtr 1 call :choose_ps',
    'if !CAND_COUNT! equ 0 echo 未自动识别到 Photoshop 安装目录。',
    'if !SEL_COUNT! equ 0 (',
    '  echo 请粘贴或拖入 Photoshop 文件夹、Plug-ins 文件夹或 Photoshop.exe，然后按回车。',
    '  set "INPUT_PATH="',
    '  set /p "INPUT_PATH=路径: "',
    '  call :resolve_manual',
    ')',
    'if !SEL_COUNT! equ 0 goto :invalid_target',
    'set "OK_COUNT=0"',
    'for /l %%I in (1,1,!SEL_COUNT!) do (',
    '  call :install_to "!SEL_%%I!"',
    ')',
    'echo.',
    'if !OK_COUNT! equ !SEL_COUNT! (',
    '  echo [成功] TUYANG 已安装完成（共 !OK_COUNT! 个 Photoshop）！',
    '  echo 请重启 Photoshop 2025+，在「增效工具」菜单中打开 TUYANG。',
    '  pause',
    '  exit /b 0',
    ')',
    'echo [完成] 成功 !OK_COUNT!/!SEL_COUNT! 个。若有失败项，请关闭 Photoshop 并以管理员身份重试。',
    'pause',
    'exit /b 1',
    '',
    ':choose_ps',
    'echo 检测到多个 Photoshop 安装位置:',
    'for /l %%I in (1,1,!CAND_COUNT!) do echo   [%%I] !CAND_NAME_%%I!  -^>  !CAND_%%I!',
    'echo   [A] 全部安装',
    'echo   [0] 手动输入或拖入其他路径',
    'echo.',
    ':choose_ps_prompt',
    'set "CHOICE="',
    'set /p "CHOICE=请选择要安装的编号 (回车默认 1): "',
    'if not defined CHOICE set "CHOICE=1"',
    'if /i "!CHOICE!"=="a" (',
    '  set "SEL_COUNT=!CAND_COUNT!"',
    '  for /l %%I in (1,1,!CAND_COUNT!) do set "SEL_%%I=!CAND_%%I!"',
    '  exit /b 0',
    ')',
    'if "!CHOICE!"=="0" (',
    '  set "SEL_COUNT=0"',
    '  exit /b 0',
    ')',
    'for /l %%I in (1,1,!CAND_COUNT!) do if "!CHOICE!"=="%%I" (',
    '  set "SEL_COUNT=1"',
    '  set "SEL_1=!CAND_%%I!"',
    '  exit /b 0',
    ')',
    'echo [提示] 编号无效，请重新输入。',
    'goto :choose_ps_prompt',
    '',
    ':install_to',
    'set "TARGET_PLUGINS=%~1"',
    'if not defined TARGET_PLUGINS exit /b 1',
    'if not exist "!TARGET_PLUGINS!\\." mkdir "!TARGET_PLUGINS!" >nul 2>&1',
    'if not exist "!TARGET_PLUGINS!\\." (',
    '  echo [失败] 无法创建或访问目录: "!TARGET_PLUGINS!"',
    '  exit /b 1',
    ')',
    `set "DEST_DIR=!TARGET_PLUGINS!\\${PLUGIN_FOLDER_NAME}"`,
    'echo.',
    'echo 正在清理旧版本并拷贝文件到 "!DEST_DIR!"',
    'if exist "!TARGET_PLUGINS!\\TuYang-Next\\." rmdir /s /q "!TARGET_PLUGINS!\\TuYang-Next" >nul 2>&1',
    'if exist "!DEST_DIR!\\." rmdir /s /q "!DEST_DIR!"',
    'if exist "!DEST_DIR!" (',
    '  echo [失败] 无法清理旧版本。请关闭 Photoshop，并检查目录权限后重试。',
    '  exit /b 1',
    ')',
    'xcopy /e /i /y /q "!SRC_DIR!" "!DEST_DIR!" >nul',
    'if errorlevel 1 (',
    '  echo [失败] 拷贝失败，请关闭 Photoshop，并尝试以管理员身份运行本脚本。',
    '  exit /b 1',
    ')',
    'set /a OK_COUNT+=1',
    'echo [已安装] !DEST_DIR!',
    'exit /b 0',
    '',
    ':invalid_target',
    'echo [错误] 目标目录无效或不存在。',
    'echo 请重新运行脚本，并指定 Photoshop 文件夹、Plug-ins 文件夹或 Photoshop.exe。',
    'pause',
    'exit /b 1',
    '',
    ':add_candidate',
    'if not defined CAND_PATH exit /b 0',
    'set "CAND_PATH=!CAND_PATH:"=!"',
    ':trim_candidate',
    'if not defined CAND_PATH exit /b 0',
    'if "!CAND_PATH:~-1!"=="\\" (',
    '  set "CAND_PATH=!CAND_PATH:~0,-1!"',
    '  goto :trim_candidate',
    ')',
    'if /i not "!CAND_PATH:~-9!"=="\\Plug-ins" set "CAND_PATH=!CAND_PATH!\\Plug-ins"',
    'for /l %%I in (1,1,!CAND_COUNT!) do if /i "!CAND_PATH!"=="!CAND_%%I!" exit /b 0',
    'set /a CAND_COUNT+=1',
    'set "CAND_!CAND_COUNT!=!CAND_PATH!"',
    'set "CAND_NAME_!CAND_COUNT!=!CAND_NAME!"',
    'exit /b 0',
    '',
    ':resolve_manual',
    'if not defined INPUT_PATH exit /b 0',
    'set "INPUT_PATH=!INPUT_PATH:"=!"',
    ':trim_manual',
    'if not defined INPUT_PATH exit /b 0',
    'if "!INPUT_PATH:~-1!"=="\\" (',
    '  set "INPUT_PATH=!INPUT_PATH:~0,-1!"',
    '  goto :trim_manual',
    ')',
    'if /i "!INPUT_PATH:~-4!"==".exe" (',
    '  for %%I in ("!INPUT_PATH!") do set "INPUT_PATH=%%~dpI"',
    '  if "!INPUT_PATH:~-1!"=="\\" set "INPUT_PATH=!INPUT_PATH:~0,-1!"',
    ')',
    'set "MANUAL_TARGET=!INPUT_PATH!"',
    'if exist "!INPUT_PATH!\\Plug-ins\\." set "MANUAL_TARGET=!INPUT_PATH!\\Plug-ins"',
    'if not exist "!MANUAL_TARGET!\\." exit /b 0',
    'set "SEL_COUNT=1"',
    'set "SEL_1=!MANUAL_TARGET!"',
    'exit /b 0',
    '',
  ].join('\r\n');
}

function buildMacInstallCommand(): string {
  return [
    '#!/bin/bash',
    'set -e',
    'SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"',
    `SRC_DIR="$SCRIPT_DIR/${PLUGIN_FOLDER_NAME}"`,
    'echo "============================================================"',
    'echo "  TUYANG (Photoshop 2025+ UXP) macOS 一键安装脚本"',
    'echo "============================================================"',
    'if [ ! -f "$SRC_DIR/manifest.json" ]; then',
    '  echo "[错误] 未找到插件目录: $SRC_DIR"',
    '  exit 1',
    'fi',
    'TARGET_PLUGINS=""',
    'for VER in 2027 2026 2025; do',
    '  CANDIDATE="/Applications/Adobe Photoshop $VER/Plug-ins"',
    '  if [ -d "$CANDIDATE" ]; then',
    '    TARGET_PLUGINS="$CANDIDATE"',
    '    break',
    '  fi',
    'done',
    'if [ -n "$TARGET_PLUGINS" ]; then',
    '  echo "检测到 Photoshop Plug-ins 目录: $TARGET_PLUGINS"',
    '  read -r -p "直接安装到此目录? [Y/n]: " CONFIRM',
    '  if [[ "$CONFIRM" == "n" || "$CONFIRM" == "N" ]]; then',
    '    TARGET_PLUGINS=""',
    '  fi',
    'fi',
    'if [ -z "$TARGET_PLUGINS" ]; then',
    '  read -r -p "请输入 Photoshop Plug-ins 完整路径: " TARGET_PLUGINS',
    'fi',
    'if [ ! -d "$TARGET_PLUGINS" ]; then',
    '  echo "[错误] 目录不存在: $TARGET_PLUGINS"',
    '  exit 1',
    'fi',
    `DEST_DIR="$TARGET_PLUGINS/${PLUGIN_FOLDER_NAME}"`,
    'rm -rf "$TARGET_PLUGINS/TuYang-Next" "$DEST_DIR"',
    'cp -R "$SRC_DIR" "$DEST_DIR"',
    'echo "[成功] TUYANG 已安装至: $DEST_DIR"',
    'echo "请重启 Photoshop 2025+，在「增效工具」菜单中打开 TUYANG。"',
    '',
  ].join('\n');
}

function buildReadmeTxt(version: string): string {
  return [
    `TUYANG v${version} — Photoshop 2025+ 免安装绿色版`,
    '作者：三千繁华 | QQ：3083713610 | GitHub：https://github.com/TTF04M200/TUYANG',
    '许可协议：CC BY-NC-SA 4.0（允许学习与修改，保留署名，严禁商用）',
    '',
    '【安装方法】',
    '1. 请先保存工作并关闭 Photoshop。',
    '2. Windows 用户：双击运行「一键安装到PS.bat」（若提示权限不足请右键以管理员身份运行）。',
    '3. macOS 用户：双击运行「一键安装到PS.command」（或在终端执行 chmod +x 后运行）。',
    `4. 手动安装：直接将 ${PLUGIN_FOLDER_NAME} 文件夹完整拷贝到 Photoshop 2025+ 的 Plug-ins 目录中。`,
    '5. 重启 Photoshop，在顶部菜单「增效工具」→「TUYANG」打开面板。',
    '',
    '【正版 Creative Cloud 用户】',
    `也可以直接双击同目录分发的 ${PLUGIN_FOLDER_NAME}.ccx 文件自动安装。`,
    '',
  ].join('\r\n');
}

function collectFilesForZip(baseDir: string, currentDir: string, out: Zippable): void {
  const entries = readdirSync(currentDir);
  for (const name of entries) {
    const fullPath = join(currentDir, name);
    const st = statSync(fullPath);
    if (st.isDirectory()) {
      collectFilesForZip(baseDir, fullPath, out);
    } else {
      const rel = relative(baseDir, fullPath).replace(/\\/g, '/');
      out[rel] = new Uint8Array(readFileSync(fullPath));
    }
  }
}

function main(): void {
  if (!existsSync(join(DIST_DIR, 'manifest.json'))) {
    throw new Error('缺少 dist/manifest.json，请先运行 npm run build。');
  }
  if (!existsSync(join(DIST_DIR, 'host.js')) || !existsSync(join(DIST_DIR, 'webview', 'index.html'))) {
    throw new Error('dist 产物不完整（缺少 host.js 或 webview/index.html）。');
  }

  const manifestRaw = readFileSync(join(DIST_DIR, 'manifest.json'), 'utf8');
  const manifest = JSON.parse(manifestRaw) as { version?: string };
  const version = manifest.version ?? '1.0.0';

  rmSync(RELEASE_DIR, { recursive: true, force: true });
  mkdirSync(RELEASE_DIR, { recursive: true });

  // 1. Build standard .ccx package (ZIP root = dist/)
  const ccxEntries: Zippable = {};
  collectFilesForZip(DIST_DIR, DIST_DIR, ccxEntries);
  const ccxBytes = zipSync(ccxEntries, { level: 6 });
  const ccxPath = join(RELEASE_DIR, `${PLUGIN_FOLDER_NAME}.ccx`);
  writeFileSync(ccxPath, ccxBytes);

  // 2. Build portable green folder with Win .bat and Mac .command scripts
  const portablePluginDir = join(PORTABLE_DIR, PLUGIN_FOLDER_NAME);
  mkdirSync(portablePluginDir, { recursive: true });
  cpSync(DIST_DIR, portablePluginDir, { recursive: true });
  writeFileSync(join(PORTABLE_DIR, '一键安装到PS.bat'), buildWinInstallBat(), 'utf8');
  writeFileSync(join(PORTABLE_DIR, '一键安装到PS.command'), buildMacInstallCommand(), {
    encoding: 'utf8',
    mode: 0o755,
  });
  writeFileSync(join(PORTABLE_DIR, '安装说明.txt'), buildReadmeTxt(version), 'utf8');

  // 3. Zip portable folder
  const portableEntries: Zippable = {};
  collectFilesForZip(PORTABLE_DIR, PORTABLE_DIR, portableEntries);
  const portableZipBytes = zipSync(portableEntries, { level: 6 });
  const portableZipPath = join(RELEASE_DIR, `${PLUGIN_FOLDER_NAME}-Portable.zip`);
  writeFileSync(portableZipPath, portableZipBytes);

  console.log(`[build-release] CCX:          ${ccxPath} (${(ccxBytes.byteLength / 1024).toFixed(1)} KB)`);
  console.log(`[build-release] Portable Dir: ${PORTABLE_DIR}`);
  console.log(`[build-release] Portable ZIP: ${portableZipPath} (${(portableZipBytes.byteLength / 1024).toFixed(1)} KB)`);
}

main();
