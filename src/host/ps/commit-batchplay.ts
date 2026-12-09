// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import photoshop from 'photoshop';
import type { BatchPlayDescriptor, PsDocument, PsLayer } from 'photoshop';
import type { RectBounds } from '../../core/types';
import { checkedBatchPlay } from './bridge';
import { normalizeRectBounds } from './pixels';

function targetLayer(): BatchPlayDescriptor {
  return { _ref: 'layer', _enum: 'ordinal', _value: 'targetEnum' };
}

function pixels(value: number): BatchPlayDescriptor {
  return { _unit: 'pixelsUnit', _value: value };
}

async function layerBounds(): Promise<RectBounds> {
  for (const property of ['boundsNoEffects', 'bounds']) {
    try {
      const results = await checkedBatchPlay([{
        _obj: 'get',
        _target: [{ _property: property }, targetLayer()],
      }]);
      const bounds = normalizeRectBounds(results[0]?.[property]) ?? normalizeRectBounds(results[0]);
      if (bounds) return bounds;
    } catch {
      // Some Photoshop versions do not expose boundsNoEffects.
    }
  }
  throw new Error('无法读取置入图层的有效边界。');
}

async function placedCanvasBounds(): Promise<RectBounds> {
  const [descriptor] = await checkedBatchPlay([{
    _obj: 'get',
    _target: [{ _property: 'smartObjectMore' }, targetLayer()],
  }]);
  const smartObject = descriptor?.smartObjectMore as { transform?: unknown } | undefined;
  const quad = smartObject?.transform;
  if (!Array.isArray(quad) || quad.length !== 8 ||
      !quad.every((value: unknown) => typeof value === 'number' && Number.isFinite(value))) {
    throw new Error('无法读取透明图层的完整画布边界。');
  }
  const xs = [quad[0], quad[2], quad[4], quad[6]] as number[];
  const ys = [quad[1], quad[3], quad[5], quad[7]] as number[];
  return { left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) };
}

async function readLayerId(): Promise<number> {
  try {
    const results = await checkedBatchPlay([{
      _obj: 'get',
      _target: [{ _property: 'layerID' }, targetLayer()],
    }]);
    const id = results[0]?.layerID;
    if (typeof id === 'number' && Number.isFinite(id)) return id;
  } catch {
    // Use the active-layer API below.
  }
  return photoshop.app.activeDocument?.activeLayers[0]?.id ?? 0;
}

function findLayerGroup(layers: PsLayer[], name: string): PsLayer | undefined {
  for (const layer of layers) {
    const children = layer.layers;
    if (layer.name === name && (layer.kind === 'group' || children)) return layer;
    const match = children && findLayerGroup(children, name);
    if (match) return match;
  }
}

async function groupPlacedLayer(doc: PsDocument, layerId: number, groupName: string): Promise<void> {
  const layer = { _ref: 'layer', _id: layerId };
  const existingGroup = findLayerGroup(doc.layers, groupName);
  if (!existingGroup) {
    await checkedBatchPlay([{
      _obj: 'make',
      _target: [{ _ref: 'layerSection' }],
      from: layer,
      using: { _obj: 'layerSection', name: groupName },
    }]);
    return;
  }
  if (existingGroup.layers?.some((item) => item.id === layerId)) return;

  const placedLayer = doc.activeLayers.find((item) => item.id === layerId);
  const placement = photoshop.constants?.ElementPlacement?.PLACEINSIDE;
  if (typeof placedLayer?.move === 'function' && placement !== undefined) {
    await placedLayer.move(existingGroup, placement);
    return;
  }

  const [group] = await checkedBatchPlay([{
    _obj: 'get',
    _target: [{ _property: 'itemIndex' }, { _ref: 'layer', _id: existingGroup.id }],
  }]);
  const index = group?.itemIndex;
  if (typeof index !== 'number' || !Number.isInteger(index)) throw new Error('无法读取回贴图层组的位置。');
  await checkedBatchPlay([{
    _obj: 'move',
    _target: [layer],
    to: { _ref: 'layer', _index: index - 1 },
    adjustment: false,
    version: 5,
  }]);
  if (!existingGroup.layers?.some((item) => item.id === layerId)) {
    throw new Error('无法将回贴图层移入目标组。');
  }
}

export async function placeResultLayer(
  doc: PsDocument,
  token: string,
  bounds: RectBounds,
  finalName: string,
  selection: RectBounds | undefined,
  featherPx: number,
  groupName: string | undefined,
  preserveAlpha = false,
): Promise<number> {
  await checkedBatchPlay([{
    _obj: 'select',
    _target: [{ _ref: 'document', _id: doc.id }],
  }]);
  if (doc.layers.length > 0) {
    await checkedBatchPlay([{
      _obj: 'select',
      _target: [{ _ref: 'layer', _enum: 'ordinal', _value: 'front' }],
      makeVisible: false,
    }]);
  }
  await checkedBatchPlay([{
    _obj: 'placeEvent',
    null: { _path: token, _kind: 'local' },
    freeTransformCenterState: { _enum: 'quadCenterState', _value: 'QCSAverage' },
    offset: { _obj: 'offset', horizontal: pixels(0), vertical: pixels(0) },
  }]);

  const getBounds = preserveAlpha ? placedCanvasBounds : layerBounds;
  let placed = await getBounds();
  const placedWidth = placed.right - placed.left;
  const placedHeight = placed.bottom - placed.top;
  if (!(placedWidth > 0 && placedHeight > 0)) throw new Error('置入图层的宽高必须大于零。');
  const scaleX = (bounds.right - bounds.left) / placedWidth * 100;
  const scaleY = (bounds.bottom - bounds.top) / placedHeight * 100;
  if (!Number.isFinite(scaleX) || !Number.isFinite(scaleY)) throw new Error('置入图层的缩放比例无效。');
  if (Math.abs(scaleX - 100) > 0.01 || Math.abs(scaleY - 100) > 0.01) {
    await checkedBatchPlay([{
      _obj: 'transform',
      _target: [targetLayer()],
      freeTransformCenterState: { _enum: 'quadCenterState', _value: 'QCSCorner0' },
      width: { _unit: 'percentUnit', _value: scaleX },
      height: { _unit: 'percentUnit', _value: scaleY },
      interfaceIconFrameDimmed: { _enum: 'interpolationType', _value: 'bicubicAutomatic' },
    }]);
    placed = await getBounds();
  }
  const dx = Math.round(bounds.left - placed.left);
  const dy = Math.round(bounds.top - placed.top);
  if (dx !== 0 || dy !== 0) {
    await checkedBatchPlay([{
      _obj: 'move',
      _target: [targetLayer()],
      to: { _obj: 'offset', horizontal: pixels(dx), vertical: pixels(dy) },
    }]);
  }

  if (selection) {
    const selectLayer = { _obj: 'select', _target: [targetLayer()], makeVisible: false };
    const feather: BatchPlayDescriptor[] = Number.isFinite(featherPx) && featherPx > 0 ? [{
      _obj: 'select',
      _target: [{ _ref: 'channel', _enum: 'channel', _value: 'mask' }],
      makeVisible: false,
    }, {
      _obj: 'gaussianBlur',
      radius: pixels(featherPx),
    }] : [];
    await checkedBatchPlay([{
      _obj: 'set',
      _target: [{ _ref: 'channel', _property: 'selection' }],
      to: {
        _obj: 'rectangle',
        top: pixels(selection.top),
        left: pixels(selection.left),
        bottom: pixels(selection.bottom),
        right: pixels(selection.right),
      },
    }, {
      _obj: 'make',
      new: { _class: 'channel' },
      at: { _ref: 'channel', _enum: 'channel', _value: 'mask' },
      using: { _enum: 'userMaskEnabled', _value: 'revealSelection' },
    }, {
      _obj: 'set',
      _target: [{ _ref: 'channel', _property: 'selection' }],
      to: { _enum: 'ordinal', _value: 'none' },
    }, ...feather]);
    try {
      await checkedBatchPlay([{
        _obj: 'select',
        _target: [{ _ref: 'channel', _enum: 'channel', _value: 'RGB' }],
        makeVisible: false,
      }, selectLayer]);
    } catch {
      // Non-RGB documents do not have an RGB composite channel.
      await checkedBatchPlay([selectLayer]);
    }
  }
  await checkedBatchPlay([{
    _obj: 'set',
    _target: [targetLayer()],
    to: { _obj: 'layer', name: finalName },
  }]);
  const placedLayerId = await readLayerId();
  if (groupName) {
    if (!placedLayerId) throw new Error('无法读取回贴图层的 ID。');
    await groupPlacedLayer(doc, placedLayerId, groupName);
  }
  return placedLayerId;
}
