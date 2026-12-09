// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
// UXP local persistent config storage and JSON import/export helper.
// Pure TypeScript: zero React/DOM/Zustand imports.

import uxp, { type UxpFolder } from 'uxp';

const CONFIG_FILE_NAME = 'tuyang-next-config.json';
const HISTORY_FILE_NAME = 'tuyang-next-history.json';

type JsonRead =
  | { status: 'ok'; content: string }
  | { status: 'missing' }
  | { status: 'damaged' };

const pendingWrites = new Map<string, Promise<void>>();

async function readDataJson(folder: UxpFolder, fileName: string, backup = false): Promise<JsonRead> {
  let entry;
  try {
    entry = await folder.getEntry(fileName);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    if (/ENOENT|not found|does not exist|could not find|cannot find|no such file/i.test(message)) {
      return { status: 'missing' };
    }
    return { status: 'damaged' };
  }
  if (backup && entry.name !== fileName) return { status: 'missing' };
  try {
    if ('read' in entry) {
      const content = await entry.read({ format: uxp.storage.formats.utf8 });
      if (typeof content === 'string') {
        JSON.parse(content);
        return { status: 'ok', content };
      }
    }
  } catch {
    return { status: 'damaged' };
  }
  return { status: 'damaged' };
}

async function loadDataJson(fileName: string): Promise<string | null> {
  await pendingWrites.get(fileName)?.catch(() => undefined);
  const folder = await uxp.storage.localFileSystem.getDataFolder();
  const primary = await readDataJson(folder, fileName);
  if (primary.status === 'ok') return primary.content;
  const backup = await readDataJson(folder, `${fileName}.bak`, true);
  if (backup.status === 'ok') return backup.content;
  if (primary.status === 'missing' && backup.status === 'missing') return null;
  throw new Error('本地 JSON 文件无法读取，备份不可用。');
}

async function writeDataJson(fileName: string, json: string): Promise<void> {
  JSON.parse(json);
  const folder = await uxp.storage.localFileSystem.getDataFolder();
  const backupName = `${fileName}.bak`;
  try {
    const primary = await readDataJson(folder, fileName);
    const backupContent = primary.status === 'ok' ? primary.content
      : primary.status === 'missing' && (await readDataJson(folder, backupName, true)).status === 'missing'
        ? json : null;
    if (backupContent !== null) {
      const backup = await folder.createFile(backupName, { overwrite: true });
      if (backup.name === backupName) await backup.write(backupContent, { format: uxp.storage.formats.utf8 });
    }
  } catch {
    // A failed backup must leave the main save available.
  }
  const file = await folder.createFile(fileName, { overwrite: true });
  await file.write(json, { format: uxp.storage.formats.utf8 });
}

async function saveDataJson(fileName: string, json: string): Promise<void> {
  const prior = pendingWrites.get(fileName) ?? Promise.resolve();
  const write = prior.catch(() => undefined).then(() => writeDataJson(fileName, json));
  pendingWrites.set(fileName, write);
  try {
    await write;
  } finally {
    if (pendingWrites.get(fileName) === write) pendingWrites.delete(fileName);
  }
}

export const loadConfigJson = (): Promise<string | null> => loadDataJson(CONFIG_FILE_NAME);
export const saveConfigJson = (json: string): Promise<void> => saveDataJson(CONFIG_FILE_NAME, json);
export const loadHistoryJson = (): Promise<string | null> => loadDataJson(HISTORY_FILE_NAME);
export const saveHistoryJson = (json: string): Promise<void> => saveDataJson(HISTORY_FILE_NAME, json);

export async function exportConfigJsonFile(json: string): Promise<boolean> {
  const file = await uxp.storage.localFileSystem.getFileForSaving('tuyang-next-config.json', {
    types: ['json'],
  });
  if (!file) {
    return false;
  }
  await file.write(json, { format: uxp.storage.formats.utf8 });
  return true;
}

export async function readPluginJsonFile(relativePath: string): Promise<string> {
  const normalized = relativePath.replace(/\\/g, '/').replace(/^\.?\//, '');
  const isPreset = /^presets\/[a-z0-9_-]+\.json$/i.test(normalized);
  const isTemplates = normalized === 'runninghub-templates.json';
  if (!isPreset && !isTemplates) {
    throw new Error('不支持读取该插件路径。');
  }
  const pluginFolder = await uxp.storage.localFileSystem.getPluginFolder();
  const webviewFolder = await pluginFolder.getEntry('webview');
  if ('read' in webviewFolder) throw new Error('插件 webview 目录无效。');
  let entry;
  if (isPreset) {
    const presetsFolder = await webviewFolder.getEntry('presets');
    if ('read' in presetsFolder) throw new Error('插件 presets 目录无效。');
    const fileName = normalized.slice('presets/'.length);
    entry = await presetsFolder.getEntry(fileName);
  } else {
    entry = await webviewFolder.getEntry(normalized);
  }
  if (!('read' in entry)) throw new Error(`插件数据文件不存在：${normalized}`);
  const content = await entry.read({ format: uxp.storage.formats.utf8 });
  if (typeof content !== 'string') throw new Error(`插件数据文件读取失败：${normalized}`);
  return content;
}

export async function importConfigJsonFile(): Promise<string | null> {
  const file = await uxp.storage.localFileSystem.getFileForOpening({
    types: ['json'],
  });
  if (!file) {
    return null;
  }
  const content = await file.read({ format: uxp.storage.formats.utf8 });
  return typeof content === 'string' ? content : null;
}
