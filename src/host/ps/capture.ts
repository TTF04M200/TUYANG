// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import photoshop from 'photoshop';
import type { BatchPlayDescriptor, GetPixelsOptions, GetPixelsResult, PsDocument, PsLayer } from 'photoshop';
import type {
  BitsPerChannel,
  CaptureMode,
  CapturePayload,
  DocumentSummary,
  RawImageBuffer,
  RectBounds,
  ReferenceLayerCapture,
} from '../../core/types';
import { captureSelectionMask } from './capture-mask';
import { checkedBatchPlay, runModal } from './bridge';
import {
  arrayBufferToBase64,
  computePaddedBounds,
  convertRawPixelsToUint8,
  createThumbnailPngBase64,
  encodePngFromRgb,
  normalizeRectBounds,
} from './pixels';

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null ? value as Record<string, unknown> : null;
}

function valueText(value: unknown): string {
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  const object = record(value);
  if (!object) return '';
  for (const key of ['_value', 'value', 'name']) {
    const item = object[key];
    if (typeof item === 'string' || typeof item === 'number') return String(item);
  }
  return '';
}

function documentPropertyCommand(documentId: number, property: string): BatchPlayDescriptor {
  return {
    _obj: 'get',
    _target: [{ _property: property }, { _ref: 'document', _id: documentId }],
  };
}

async function documentProperties(documentId: number): Promise<unknown[]> {
  const properties = ['colorProfileName', 'mode', 'depth'];
  try {
    const results = await checkedBatchPlay(properties.map((property) => documentPropertyCommand(documentId, property)));
    if (results.length === properties.length) {
      return properties.map((property, index) => results[index]?.[property] ?? results[index]);
    }
  } catch {
    // Older hosts may reject one property and fail the entire batch.
  }
  const results: unknown[] = [];
  for (const property of properties) results.push(await documentProperty(documentId, property));
  return results;
}

async function documentProperty(
  documentId: number,
  property: string,
): Promise<unknown> {
  try {
    const results = await checkedBatchPlay([documentPropertyCommand(documentId, property)]);
    const result = results[0];
    return result?.[property] ?? result;
  } catch {
    return undefined;
  }
}

function parseDepth(...values: unknown[]): BitsPerChannel {
  for (const value of values) {
    const text = valueText(value).toLowerCase();
    if (/(^|\D)32(\D|$)|thirtytwo/.test(text)) return 32;
    if (/(^|\D)16(\D|$)|sixteen/.test(text)) return 16;
    if (/(^|\D)8(\D|$)|eight/.test(text)) return 8;
  }
  return 8;
}

async function selectionBounds(doc: PsDocument): Promise<RectBounds | null> {
  try {
    const bounds = normalizeRectBounds(doc.selection?.bounds);
    if (bounds) return bounds;
  } catch {
    // The selection getter can throw when there is no selection.
  }
  const selection = await documentProperty(doc.id, 'selection');
  const direct = normalizeRectBounds(selection) ?? normalizeRectBounds(record(selection)?.bounds);
  if (direct) return direct;
  try {
    const results = await checkedBatchPlay([{
      _obj: 'get',
      _target: [
        { _property: 'bounds' },
        { _ref: 'channel', _property: 'selection' },
        { _ref: 'document', _id: doc.id },
      ],
    }]);
    return normalizeRectBounds(results[0]?.bounds) ?? normalizeRectBounds(results[0]);
  } catch {
    return null;
  }
}

export async function getDocumentSummary(): Promise<DocumentSummary | null> {
  const doc = photoshop.app.activeDocument;
  if (!doc) return null;
  const docProfile = (doc as unknown as { colorProfileName?: unknown }).colorProfileName;
  const [legacyProfile, mode, depth] = await documentProperties(doc.id);
  const profile = !valueText(docProfile) && !valueText(legacyProfile)
    ? await documentProperty(doc.id, 'profile')
    : legacyProfile;
  const selection = await selectionBounds(doc);
  const activeLayerName = doc.activeLayers[0]?.name;
  return {
    id: doc.id,
    name: doc.name,
    width: doc.width,
    height: doc.height,
    hasSelection: selection !== null,
    ...(selection ? { selectionBounds: selection } : {}),
    bitsPerChannel: parseDepth(depth, doc.bitsPerChannel),
    colorProfileName: valueText(docProfile) || valueText(profile) || '未知',
    colorMode: valueText(mode) || valueText(doc.mode) || '未知',
    ...(activeLayerName ? { activeLayerName } : {}),
  };
}

function clampLayerBounds(bounds: RectBounds, doc: PsDocument): RectBounds | null {
  const result = {
    left: Math.max(0, Math.min(doc.width, bounds.left)),
    top: Math.max(0, Math.min(doc.height, bounds.top)),
    right: Math.max(0, Math.min(doc.width, bounds.right)),
    bottom: Math.max(0, Math.min(doc.height, bounds.bottom)),
  };
  return result.right > result.left && result.bottom > result.top ? result : null;
}

function activeLayer(doc: PsDocument): { layer: PsLayer; bounds: RectBounds } {
  const layer = doc.activeLayers[0];
  if (!layer) throw new Error('请先选择一个包含图像的图层。');
  if (layer.visible === false) throw new Error('当前图层已隐藏，请显示图层后重试。');
  const bounds = normalizeRectBounds(layer.boundsNoEffects) ?? normalizeRectBounds(layer.bounds);
  const clipped = bounds ? clampLayerBounds(bounds, doc) : null;
  if (!clipped) throw new Error('当前图层为空或位于画布之外，请选择包含图像的图层。');
  return { layer, bounds: clipped };
}

async function capturePixels(
  doc: PsDocument,
  bounds: RectBounds,
  bits: BitsPerChannel,
  layerId?: number,
  maxEdge = 0,
): Promise<RawImageBuffer> {
  const boundWidth = bounds.right - bounds.left;
  const boundHeight = bounds.bottom - bounds.top;
  const scale = Number.isFinite(maxEdge) && maxEdge > 0
    ? Math.min(1, maxEdge / Math.max(boundWidth, boundHeight)) : 1;
  const targetSize = scale < 1
    ? { width: Math.max(1, Math.round(boundWidth * scale)), height: Math.max(1, Math.round(boundHeight * scale)) }
    : undefined;
  const base: GetPixelsOptions = {
    documentID: doc.id,
    ...(layerId !== undefined ? { layerID: layerId } : {}),
    sourceBounds: bounds,
    ...(targetSize ? { targetSize } : {}),
    colorSpace: 'RGB',
    applyAlpha: false,
  };
  let result: GetPixelsResult;
  try {
    result = await photoshop.imaging.getPixels({
      ...base,
      componentSize: 8,
      colorProfile: 'sRGB IEC61966-2.1',
    });
  } catch {
    result = await photoshop.imaging.getPixels(base);
  }
  const imageData = result.imageData;
  try {
    const width = imageData.width, height = imageData.height;
    const components = imageData.components ?? 3;
    if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width <= 0 || height <= 0 ||
        !Number.isInteger(components) || components < 1 || components > 4) {
      throw new Error('Photoshop 返回的图像尺寸或通道数无效。');
    }
    const raw = imageData.getData ? await imageData.getData({ chunky: true }) : imageData.data;
    if (!raw) throw new Error('Photoshop 没有返回像素数据。');
    const converted = convertRawPixelsToUint8(
      raw, width * height * components, (imageData.componentSize ?? bits) === 32,
    );
    if (components === 3 || components === 4) {
      return { width, height, channels: components, data: converted };
    }
    const channels: 3 | 4 = components === 2 ? 4 : 3;
    const data = new Uint8Array(width * height * channels);
    for (let i = 0; i < width * height; i++) {
      const gray = converted[i * components] ?? 0, target = i * channels;
      data[target] = gray;
      data[target + 1] = gray;
      data[target + 2] = gray;
      if (channels === 4) data[target + 3] = converted[i * components + 1] ?? 255;
    }
    return { width, height, channels, data };
  } finally {
    imageData.dispose?.();
  }
}

function encodedImage(raw: RawImageBuffer): { imageBase64: string; previewBase64: string } {
  return {
    imageBase64: arrayBufferToBase64(encodePngFromRgb(raw.width, raw.height, raw.data, raw.channels, true)),
    previewBase64: createThumbnailPngBase64(raw, 384),
  };
}

export async function captureImage(
  mode: CaptureMode,
  paddingRatio = 0.2,
  maxEdge = 2048,
  includeMask = false,
): Promise<CapturePayload> {
  const { raw, metadata } = await runModal('TuYang 采图', async () => {
    const doc = photoshop.app.activeDocument;
    if (!doc) throw new Error('请先在 Photoshop 中打开一个文档。');
    const summary = await getDocumentSummary();
    if (!summary || summary.id !== doc.id) throw new Error('活动文档已更改，请重新采图。');
    let paddedBounds: RectBounds;
    let selection: RectBounds | undefined;
    let actualRatio = 0;
    let layerId: number | undefined;
    if (mode === 'selection_padded') {
      if (!summary.selectionBounds) throw new Error('请先创建有效选区，再进行局部采图。');
      const padded = computePaddedBounds(summary.selectionBounds, doc.width, doc.height, paddingRatio);
      if (padded.selectionBounds.right <= padded.selectionBounds.left ||
          padded.selectionBounds.bottom <= padded.selectionBounds.top) {
        throw new Error('选区为空或位于画布之外，请重新创建选区。');
      }
      selection = padded.selectionBounds;
      paddedBounds = padded.paddedBounds;
      actualRatio = padded.paddingRatio;
    } else if (mode === 'active_layer') {
      const selected = activeLayer(doc);
      paddedBounds = selected.bounds;
      layerId = selected.layer.id;
    } else {
      paddedBounds = { left: 0, top: 0, right: doc.width, bottom: doc.height };
    }
    if (!(paddedBounds.right > paddedBounds.left) || !(paddedBounds.bottom > paddedBounds.top)) {
      throw new Error('采图区域无效或为空。');
    }
    const raw = await capturePixels(doc, paddedBounds, summary.bitsPerChannel, layerId, maxEdge);
    const maskBase64 = includeMask && selection ? await captureSelectionMask(doc.id, paddedBounds, raw) : undefined;
    const metadata = {
      ...(maskBase64 ? { maskBase64 } : {}),
      documentId: doc.id,
      documentName: doc.name,
      documentWidth: doc.width,
      documentHeight: doc.height,
      bitsPerChannel: summary.bitsPerChannel,
      colorProfileName: summary.colorProfileName,
      mode,
      ...(selection ? { selectionBounds: selection } : {}),
      paddedBounds,
      paddingRatio: actualRatio,
      capturedWidth: raw.width,
      capturedHeight: raw.height,
      mimeType: 'image/png' as const,
      capturedAt: Date.now(),
    };
    return { raw, metadata };
  });
  return { ...metadata, ...encodedImage(raw) };
}

export async function captureActiveLayerAsReference(): Promise<ReferenceLayerCapture> {
  const raw = await runModal('TuYang 采图', async () => {
    const doc = photoshop.app.activeDocument;
    if (!doc) throw new Error('请先在 Photoshop 中打开一个文档。');
    const sel = await selectionBounds(doc);
    const clipped = sel ? clampLayerBounds(sel, doc) : null;
    if (!clipped) throw new Error('请先在 Photoshop 中框选参考选区（如需整图请按 Ctrl+A）。');
    const depth = await documentProperty(doc.id, 'depth');
    return capturePixels(doc, clipped, parseDepth(depth, doc.bitsPerChannel), undefined, 2048);
  });
  return {
    ...encodedImage(raw),
    width: raw.width,
    height: raw.height,
    layerName: '选区参考',
  };
}
