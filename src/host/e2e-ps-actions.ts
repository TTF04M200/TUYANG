// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import type { BatchPlayDescriptor, PsDocument, PsImageData } from 'photoshop';
import type { RectBounds } from '@core/types';
import photoshop from 'photoshop';
import { checkedBatchPlay, runHistoryTransaction, runModal } from './ps/bridge';

type UnknownRecord = Record<string, unknown>;

export function listActiveLayers(): Array<{ id: number; name: string; visible: boolean; opacity: number }> {
  const doc = photoshop.app.activeDocument as unknown as {
    layers?: Array<{ id?: unknown; name?: unknown; visible?: unknown; opacity?: unknown }>;
  } | null;
  if (!doc || !Array.isArray(doc.layers)) return [];
  return doc.layers.map((layer) => ({
    id: typeof layer.id === 'number' ? layer.id : -1,
    name: typeof layer.name === 'string' ? layer.name : '',
    visible: Boolean(layer.visible),
    opacity: typeof layer.opacity === 'number' ? layer.opacity : 100,
  }));
}

function rectangleSelection(bounds: RectBounds): BatchPlayDescriptor {
  const px = (_value: number) => ({ _unit: 'pixelsUnit', _value });
  return {
    _obj: 'set',
    _target: [{ _ref: 'channel', _property: 'selection' }],
    to: { _obj: 'rectangle', left: px(bounds.left), top: px(bounds.top),
      right: px(bounds.right), bottom: px(bounds.bottom) },
  };
}

function fillColor(red: number, grain: number, blue: number): BatchPlayDescriptor {
  return {
    _obj: 'fill',
    using: { _enum: 'fillContents', _value: 'color' },
    color: { _obj: 'RGBColor', red, grain, blue },
    opacity: { _unit: 'percentUnit', _value: 100 },
    mode: { _enum: 'blendMode', _value: 'normal' },
  };
}

export async function setTestSelection(payload: UnknownRecord): Promise<UnknownRecord> {
  const { left, top, right, bottom } = payload;
  if (typeof left !== 'number' || typeof top !== 'number' ||
      typeof right !== 'number' || typeof bottom !== 'number' ||
      ![left, top, right, bottom].every(Number.isFinite) || right <= left || bottom <= top) {
    throw new Error('Expected finite left, top, right and bottom coordinates with positive area');
  }
  const bounds = { left, top, right, bottom };
  const doc = photoshop.app.activeDocument;
  if (!doc) throw new Error('No active document');
  await runHistoryTransaction(doc.id, 'TuYang E2E 设置选区', () => checkedBatchPlay([rectangleSelection(bounds)]));
  return { selectionBounds: bounds };
}

async function probeImaging(): Promise<UnknownRecord> {
  const imaging = photoshop.imaging;
  if (typeof imaging.encodeImageData !== 'function') return { available: false, ok: false };
  try {
    return await runModal('TuYang E2E 编码探测', async () => {
      const doc = photoshop.app.activeDocument;
      if (!doc) throw new Error('Open or create a test document to probe image encoding');
      const { imageData } = await imaging.getPixels({
        documentID: doc.id, sourceBounds: { left: 0, top: 0, right: 1, bottom: 1 },
        colorSpace: 'RGB', componentSize: 8, applyAlpha: true,
      });
      try {
        const options = { imageData, format: 'jpeg' as const, base64: true };
        const result = await imaging.encodeImageData?.(options);
        const data = result && typeof result === 'object' &&
          !(result instanceof ArrayBuffer) && !ArrayBuffer.isView(result)
          ? result.data ?? result.base64 : result;
        const length = typeof data === 'string' ? data.length : data?.byteLength ?? 0;
        return { available: true, ok: length > 0, length };
      } finally {
        imageData.dispose?.();
      }
    });
  } catch (error: unknown) {
    return { available: true, ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

async function observeFocus(task: () => void | Promise<void>): Promise<UnknownRecord> {
  try {
    await task();
    return { ok: true };
  } catch (error: unknown) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

export async function probePhotoshop(): Promise<UnknownRecord> {
  const encodeImageData = await probeImaging();
  const app = photoshop.app;
  const bringToFront = typeof app.bringToFront === 'function' ? app.bringToFront.bind(app) : null;
  const focus = bringToFront ? {
    available: true,
    nonModal: await observeFocus(bringToFront),
    modal: await observeFocus(() => photoshop.core.executeAsModal(async () => bringToFront(), {
      commandName: 'TuYang E2E 前台探测',
    })),
  } : { available: false };
  return { ...encodeImageData, encodeImageData, bringToFront: focus };
}

type ProfiledDocument = PsDocument & { colorProfileName: string };

async function writeShadowGradient(doc: ProfiledDocument, start: number, end: number): Promise<void> {
  const { width, height, colorProfileName } = doc;
  const imaging = photoshop.imaging as unknown as {
    createImageDataFromBuffer(buffer: Uint16Array, options: {
      width: number; height: number; components: number; colorSpace: 'RGB'; colorProfile: string;
    }): Promise<PsImageData>;
    putPixels(options: { documentID: number; layerID: number; imageData: PsImageData }): Promise<void>;
  };
  if (typeof imaging.createImageDataFromBuffer !== 'function' || typeof imaging.putPixels !== 'function') {
    throw new Error('Photoshop Imaging pixel writes are unavailable');
  }
  await checkedBatchPlay([{ _obj: 'make', _target: [{ _ref: 'layer' }] }]);
  const layer = doc.activeLayers[0];
  if (!layer) throw new Error('Could not create a gradient layer');
  const row = new Uint16Array(width * 3);
  for (let x = 0; x < width; x++) {
    row.fill(Math.round(start + (end - start) * x / (width - 1)), x * 3, x * 3 + 3);
  }
  const pixels = new Uint16Array(row.length * height);
  for (let y = 0; y < height; y++) pixels.set(row, y * row.length);
  const imageData = await imaging.createImageDataFromBuffer(pixels, {
    width, height, components: 3, colorSpace: 'RGB', colorProfile: colorProfileName,
  });
  try {
    await imaging.putPixels({ documentID: doc.id, layerID: layer.id, imageData });
  } finally {
    imageData.dispose?.();
  }
}

export async function createSyntheticDocument(payload: UnknownRecord): Promise<UnknownRecord> {
  const width = typeof payload.width === 'number' ? payload.width : 512;
  const height = typeof payload.height === 'number' ? payload.height : 512;
  const name = typeof payload.name === 'string' ? payload.name : 'TuYang_E2E_Test';
  const pattern = payload.pattern === true;
  const gradient = payload.shadowGradient === true;
  const depth = gradient || payload.depth === 16 ? 16 : 8;
  const profile = typeof payload.colorProfile === 'string' ? payload.colorProfile.trim() : '';
  const start = payload.shadowStart ?? 0;
  const end = payload.shadowEnd ?? 2048;
  if (gradient && (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) ||
    width < 2 || height < 1 || width * height > 16_777_216 ||
    typeof start !== 'number' || typeof end !== 'number' ||
    !Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end > 32768 || start >= end)) {
    throw new Error('Expected a valid gradient size and increasing shadow values in Photoshop’s 0–32768 range');
  }
  const doc = await runModal('TuYang E2E 创建测试文档', async ({ hostControl }) => {
    await checkedBatchPlay([
      {
        _obj: 'make',
        new: {
          _obj: 'document',
          artboard: false,
          autoPromoteBackgroundLayer: false,
          depth,
          fill: { _enum: 'fill', _value: 'white' },
          height: { _unit: 'distanceUnit', _value: height },
          mode: { _class: 'RGBColorMode' },
          name,
          pixelScaleFactor: 1,
          resolution: { _unit: 'densityUnit', _value: 72 },
          width: { _unit: 'distanceUnit', _value: width },
        },
      },
    ]);
    const created = photoshop.app.activeDocument as ProfiledDocument | null;
    if (!created) throw new Error('Photoshop did not create a test document');
    const id = created.id;
    try {
      const suspension = await hostControl.suspendHistory({ documentID: id, name: 'TuYang E2E 初始化测试文档' });
      let commit = false;
      try {
        if (profile) {
          created.colorProfileName = profile;
          if (created.colorProfileName !== profile) throw new Error(`Could not assign color profile: ${profile}`);
        }
        if (gradient && typeof start === 'number' && typeof end === 'number') {
          await writeShadowGradient(created, start, end);
        } else {
          await fillTestPattern(width, height, pattern);
        }
        commit = true;
      } finally {
        await hostControl.resumeHistory(suspension, commit);
      }
    } catch (error: unknown) {
      await checkedBatchPlay([{ _obj: 'close', _target: [{ _ref: 'document', _id: id }],
        saving: { _enum: 'yesNo', _value: 'no' } }]);
      throw error;
    }
    return created;
  });
  return {
    documentId: doc.id, name: doc.name, width: doc.width, height: doc.height,
    depth, colorProfile: doc.colorProfileName, layers: listActiveLayers(),
  };
}

async function fillTestPattern(width: number, height: number, pattern: boolean): Promise<void> {
  await checkedBatchPlay([fillColor(96, 148, 196)]);
  if (pattern && width >= 2 && height >= 2) {
    const midX = Math.floor(width / 2);
    const midY = Math.floor(height / 2);
    await checkedBatchPlay([
      rectangleSelection({ left: 0, top: 0, right: midX, bottom: height }),
      fillColor(172, 118, 86),
      rectangleSelection({ left: midX, top: midY, right: width, bottom: height }),
      fillColor(74, 164, 125),
      { _obj: 'set', _target: [{ _ref: 'channel', _property: 'selection' }],
        to: { _enum: 'ordinal', _value: 'none' } },
    ]);
  }
}

export async function undoActiveDocument(): Promise<UnknownRecord> {
  await runModal('TuYang E2E 单步撤销', async () => {
    await checkedBatchPlay([
      {
        _obj: 'select',
        _target: [{ _ref: 'historyState', _enum: 'ordinal', _value: 'previous' }],
      },
    ]);
  });
  return { layers: listActiveLayers() };
}

export async function closeActiveDocumentNoSave(): Promise<UnknownRecord> {
  await runModal('TuYang E2E 关闭测试文档', async () => {
    await checkedBatchPlay([
      {
        _obj: 'close',
        saving: { _enum: 'yesNo', _value: 'no' },
      },
    ]);
  });
  return { closed: true };
}
