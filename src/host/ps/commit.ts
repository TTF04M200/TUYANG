// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import photoshop from 'photoshop';
import type { PsDocument } from 'photoshop';
import uxp from 'uxp';
import type { UxpFolder } from 'uxp';
import type {
  CapturePayload,
  ColorFixPreviewResult,
  CommitOptions,
  CommitResult,
  RawImageBuffer,
} from '../../core/types';
import { runHistoryTransaction } from './bridge';
import { placeResultLayer } from './commit-batchplay';
import { applyOverlapRingLabColorFix } from './colorfix';
import { applyFrequencyTextureBlend } from './frequency-blend';
import {
  base64ToUint8Array,
  createThumbnailPngBase64,
  decodeImageBytesToRgb,
  encodePngFromRgb,
  injectSRGBChunkIntoPng,
  mapDocRectToImageRect,
} from './pixels';

export function formatDefaultLayerName(
  prefix: string,
  description: string,
  now = new Date(),
): string {
  const trimmed = prefix.trim();
  const tag = trimmed ? trimmed.startsWith('[') && trimmed.endsWith(']') ? trimmed : `[${trimmed}]` : '';
  const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  return [tag, description.trim(), time].filter(Boolean).join(' ');
}

function encodeImage(image: RawImageBuffer): Uint8Array {
  return encodePngFromRgb(image.width, image.height, image.data, image.channels, true);
}

function fixImage(capture: CapturePayload, source: RawImageBuffer, generated: RawImageBuffer) {
  if (!capture.selectionBounds) throw new Error('缺少局部选区，无法计算重叠环。');
  const innerRect = mapDocRectToImageRect(
    capture.selectionBounds,
    capture.paddedBounds,
    generated.width,
    generated.height,
  );
  return applyOverlapRingLabColorFix({ source, generated, innerRect });
}

export async function previewColorFix(
  capture: CapturePayload,
  resultBase64: string,
): Promise<ColorFixPreviewResult> {
  if (!capture.selectionBounds) {
    return {
      correctedBase64: resultBase64,
      applied: false,
      reason: '当前非局部选区模式，未启用重叠环校色。',
      ringSampleCount: 0,
      deltaBefore: 0,
      deltaAfter: 0,
    };
  }
  const generated = decodeImageBytesToRgb(base64ToUint8Array(resultBase64));
  const source = decodeImageBytesToRgb(base64ToUint8Array(capture.imageBase64));
  const result = fixImage(capture, source, generated);
  return {
    correctedBase64: createThumbnailPngBase64(result.image, 640),
    applied: result.applied,
    reason: result.reason,
    ringSampleCount: result.ringSampleCount,
    deltaBefore: result.deltaBefore.deltaE,
    deltaAfter: result.deltaAfter.deltaE,
  };
}

function isPng(bytes: Uint8Array): boolean {
  return bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71 &&
    bytes[4] === 13 && bytes[5] === 10 && bytes[6] === 26 && bytes[7] === 10;
}

async function writePngToken(folder: UxpFolder, bytes: Uint8Array, files: TemporaryEntry[]): Promise<string> {
  const file = await folder.createFile(
    'tuyang-commit-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '.png',
    { overwrite: false },
  );
  files.push(file);
  const buffer = bytes.buffer instanceof ArrayBuffer &&
    bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
    ? bytes.buffer : new Uint8Array(bytes).buffer;
  await file.write(buffer, { format: uxp.storage.formats.binary });
  return uxp.storage.localFileSystem.createSessionToken(file);
}

function normalizeCommitPng(bytes: Uint8Array): Uint8Array {
  return isPng(bytes) ? injectSRGBChunkIntoPng(bytes) : encodeImage(decodeImageBytesToRgb(bytes));
}

function requireCaptureDocument(capture: CapturePayload): PsDocument {
  const active = photoshop.app.activeDocument;
  const doc = photoshop.app.documents.find((item) => item.id === capture.documentId) ??
    (active?.id === capture.documentId ? active : null);
  if (!doc) throw new Error('原始文档已关闭或不可用，请重新采图。');
  if (doc.width !== capture.documentWidth || doc.height !== capture.documentHeight) {
    throw new Error('原始文档尺寸已改变，请重新采图后再回贴。');
  }
  return doc;
}

interface TemporaryEntry {
  name: string;
  isFile?: boolean;
  delete(): Promise<void>;
}

async function purgeStaleCommitFiles(folder: UxpFolder): Promise<void> {
  const directory = folder as UxpFolder & { getEntries?: () => Promise<TemporaryEntry[]> };
  try {
    const cutoff = Date.now() - 60 * 60 * 1000;
    for (const entry of await directory.getEntries?.() ?? []) {
      const stamp = /^tuyang-commit-(\d{13})-[a-z0-9]+\.png$/.exec(entry.name)?.[1];
      if (entry.isFile !== false && stamp && Number(stamp) < cutoff) {
        try { await entry.delete(); } catch { /* Ignore files already removed or in use. */ }
      }
    }
  } catch {
    // UXP may deny enumeration of its temporary directory.
  }
}

export async function commitResultLayer(options: CommitOptions): Promise<CommitResult> {
  const { capture } = options;
  requireCaptureDocument(capture);
  const bounds = capture.paddedBounds;
  if (![bounds.left, bounds.top, bounds.right, bounds.bottom].every(Number.isFinite) ||
      bounds.right <= bounds.left || bounds.bottom <= bounds.top) {
    throw new Error('采图区域无效，无法回贴。');
  }

  let bytes = base64ToUint8Array(options.resultBase64);
  let colorFixApplied = false;
  let highFreqBlendApplied = false;
  let colorFixReason = options.enableColorFix
    ? '当前非局部选区模式，未启用重叠环校色。'
    : '未启用重叠环校色。';
  let correctedForPreview: RawImageBuffer | undefined;
  let colorFixDeltaBefore: number | undefined;
  let colorFixDeltaAfter: number | undefined;
  const preserveAlpha = options.preserveAlpha || Boolean(options.extraLayers?.length);
  const needsColorFix = !preserveAlpha && options.enableColorFix && Boolean(capture.selectionBounds);
  const blendTexture = !preserveAlpha && options.preserveHighFreqTexture;
  if (needsColorFix || blendTexture) {
    const source = decodeImageBytesToRgb(base64ToUint8Array(capture.imageBase64));
    let generated = decodeImageBytesToRgb(bytes);
    let modified = false;
    if (needsColorFix) {
      const result = fixImage(capture, source, generated);
      colorFixApplied = result.applied;
      colorFixReason = result.reason;
      colorFixDeltaBefore = result.deltaBefore.deltaE;
      colorFixDeltaAfter = result.deltaAfter.deltaE;
      if (result.applied) {
        generated = result.image;
        if (options.includeColorFixPreview) correctedForPreview = result.image;
        modified = true;
      }
    }
    if (blendTexture) {
      const result = applyFrequencyTextureBlend({ source, generated });
      highFreqBlendApplied = result.applied;
      if (result.applied) {
        generated = result.image;
        modified = true;
      }
    }
    if (modified || !isPng(bytes)) bytes = encodeImage(generated);
  }
  bytes = normalizeCommitPng(bytes);

  const colorFixPreviewBase64 = correctedForPreview
    ? createThumbnailPngBase64(correctedForPreview, 640)
    : undefined;
  const finalName = options.layerName.trim() ||
    formatDefaultLayerName('[TuYang]', capture.selectionBounds ? '局部回贴' : '全图回贴');
  const historyName = 'TuYang 无损回贴';
  const folder = await uxp.storage.localFileSystem.getTemporaryFolder();
  await purgeStaleCommitFiles(folder);
  const files: TemporaryEntry[] = [];
  try {
    const token = await writePngToken(folder, bytes, files);
    const extras: Array<{ token: string; name: string }> = [];
    for (const layer of options.extraLayers ?? []) {
      const png = normalizeCommitPng(base64ToUint8Array(layer.resultBase64));
      extras.push({ token: await writePngToken(folder, png, files), name: layer.layerName });
    }
    const layerId = await runHistoryTransaction(capture.documentId, historyName, async () => {
      const doc = requireCaptureDocument(capture);
      const groupName = options.groupName?.trim();
      const primaryId = await placeResultLayer(doc, token, bounds, finalName, capture.selectionBounds,
        options.maskFeatherPx, groupName, preserveAlpha);
      for (const layer of extras) {
        await placeResultLayer(doc, layer.token, bounds, layer.name, capture.selectionBounds,
          options.maskFeatherPx, groupName, true);
      }
      return primaryId;
    });

    return {
      layerId,
      layerName: finalName,
      colorFixApplied,
      colorFixReason,
      ...(colorFixPreviewBase64 !== undefined ? { colorFixPreviewBase64 } : {}),
      ...(colorFixDeltaBefore !== undefined ? { colorFixDeltaBefore } : {}),
      ...(colorFixDeltaAfter !== undefined ? { colorFixDeltaAfter } : {}),
      highFreqBlendApplied,
      maskApplied: Boolean(capture.selectionBounds),
      historyName,
    };
  } finally {
    for (const file of files) {
      try { await file.delete(); } catch { /* Keep the operation result if cleanup fails. */ }
    }
  }
}
