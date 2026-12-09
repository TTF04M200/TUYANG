// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { zlibSync } from 'fflate';
import { decode as decodeJpeg } from 'jpeg-js';
import { arrayBufferToBase64, base64ToUint8Array } from '../../core/base64';
import type { PaddedSelectionResult, RawImageBuffer, RectBounds } from '../../core/types';
import { decodePngPure } from './png-decode';

export { arrayBufferToBase64, base64ToUint8Array };

const clamp = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));

export function parseCoordinate(value: unknown): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : NaN;
  if (typeof value === 'string') {
    const n = value.trim() ? Number(value) : NaN;
    return Number.isFinite(n) ? n : NaN;
  }
  if (typeof value === 'object' && value !== null) {
    const record = value as Record<string, unknown>;
    if (typeof record.as === 'function') {
      try {
        const result = parseCoordinate((record.as as (unit: string) => unknown).call(value, 'px'));
        if (Number.isFinite(result)) return result;
      } catch {
        // Fall back to serialized values.
      }
    }
    for (const key of ['_value', 'value']) {
      const item = record[key];
      if (typeof item === 'number' || typeof item === 'string') {
        const result = parseCoordinate(item);
        if (Number.isFinite(result)) return result;
      }
    }
  }
  return NaN;
}

export function normalizeRectBounds(bounds: unknown): RectBounds | null {
  if (typeof bounds !== 'object' || bounds === null) return null;
  const record = bounds as Record<string, unknown>;
  const left = parseCoordinate(record.left), top = parseCoordinate(record.top);
  let right = parseCoordinate(record.right), bottom = parseCoordinate(record.bottom);
  if (!Number.isFinite(right)) right = left + parseCoordinate(record.width);
  if (!Number.isFinite(bottom)) bottom = top + parseCoordinate(record.height);
  return [left, top, right, bottom].every(Number.isFinite) && right > left && bottom > top
    ? { left, top, right, bottom } : null;
}

export function computePaddedBounds(
  selection: RectBounds, docWidth: number, docHeight: number, paddingRatio = 0.2,
): PaddedSelectionResult {
  const width = Number.isFinite(docWidth) ? Math.max(0, docWidth) : 0;
  const height = Number.isFinite(docHeight) ? Math.max(0, docHeight) : 0;
  const ratio = Number.isFinite(paddingRatio) ? clamp(paddingRatio, 0, 0.5) : 0.2;
  const coord = (n: number, max: number): number => Number.isFinite(n) ? clamp(n, 0, max) : 0;
  const selectionBounds = {
    left: coord(Math.floor(selection.left), width), top: coord(Math.floor(selection.top), height),
    right: coord(Math.ceil(selection.right), width), bottom: coord(Math.ceil(selection.bottom), height),
  };
  selectionBounds.right = Math.max(selectionBounds.left, selectionBounds.right);
  selectionBounds.bottom = Math.max(selectionBounds.top, selectionBounds.bottom);
  const x = Math.round((selectionBounds.right - selectionBounds.left) * ratio);
  const y = Math.round((selectionBounds.bottom - selectionBounds.top) * ratio);
  const paddedBounds = {
    left: Math.max(0, selectionBounds.left - x), top: Math.max(0, selectionBounds.top - y),
    right: Math.min(width, selectionBounds.right + x), bottom: Math.min(height, selectionBounds.bottom + y),
  };
  const insetOffsets = {
    left: selectionBounds.left - paddedBounds.left, top: selectionBounds.top - paddedBounds.top,
    right: paddedBounds.right - selectionBounds.right, bottom: paddedBounds.bottom - selectionBounds.bottom,
  };
  return {
    selectionBounds, paddedBounds, paddingRatio: ratio, insetOffsets,
    hasOverlapRing: Object.values(insetOffsets).some((n) => n > 0),
  };
}

export function mapDocRectToImageRect(
  inner: RectBounds, padded: RectBounds, imgWidth: number, imgHeight: number,
): RectBounds {
  const width = Number.isFinite(imgWidth) ? Math.max(0, imgWidth) : 0;
  const height = Number.isFinite(imgHeight) ? Math.max(0, imgHeight) : 0;
  const pw = padded.right - padded.left, ph = padded.bottom - padded.top;
  if (!(pw > 0) || !(ph > 0) || !Number.isFinite(pw) || !Number.isFinite(ph)) {
    return { left: 0, top: 0, right: 0, bottom: 0 };
  }
  const map = (n: number, origin: number, span: number, max: number): number =>
    Number.isFinite(n) && Number.isFinite(origin) ? clamp((n - origin) * max / span, 0, max) : 0;
  const left = map(inner.left, padded.left, pw, width), top = map(inner.top, padded.top, ph, height);
  return {
    left, top, right: Math.max(left, map(inner.right, padded.left, pw, width)),
    bottom: Math.max(top, map(inner.bottom, padded.top, ph, height)),
  };
}

function scale16(values: Uint16Array, length: number): Uint8Array {
  let max = 0;
  for (let i = 0; i < Math.min(values.length, length); i++) max = Math.max(max, values[i] ?? 0);
  const scale = 255 / (max <= 32768 ? 32768 : 65535), output = new Uint8Array(length);
  for (let i = 0; i < length; i++) output[i] = Math.round((values[i] ?? 0) * scale);
  return output;
}

export function convertRawPixelsToUint8(
  rawBuf: Uint8Array | Uint16Array | Float32Array | ArrayBuffer,
  expectedLength: number, is32BitLinear = true,
): Uint8Array {
  const length = Number.isFinite(expectedLength) ? Math.max(0, Math.floor(expectedLength)) : 0;
  let input: Uint8Array | Uint16Array | Float32Array = rawBuf instanceof ArrayBuffer
    ? new Uint8Array(rawBuf) : rawBuf;
  if (rawBuf instanceof ArrayBuffer && length > 0) {
    if (rawBuf.byteLength === length * 4) input = new Float32Array(rawBuf);
    else if (rawBuf.byteLength === length * 2) input = new Uint16Array(rawBuf);
  }
  if (input instanceof Float32Array) {
    const output = new Uint8Array(length);
    for (let i = 0; i < length; i++) {
      const sample = input[i] ?? 0, value = Number.isFinite(sample) ? clamp(sample, 0, 1) : 0;
      const encoded = is32BitLinear
        ? value <= 0.0031308 ? 12.92 * value : 1.055 * Math.pow(value, 1 / 2.4) - 0.055 : value;
      output[i] = Math.round(clamp(encoded, 0, 1) * 255);
    }
    return output;
  }
  if (input instanceof Uint16Array) return scale16(input, length);
  if (length > 0 && input.length === length * 2) {
    let evenMax = 0, oddMax = 0, evenDiff = 0, oddDiff = 0;
    for (let i = 0; i < length; i++) {
      const even = input[i * 2] ?? 0, odd = input[i * 2 + 1] ?? 0;
      evenMax = Math.max(evenMax, even); oddMax = Math.max(oddMax, odd);
      if (i > 0) {
        evenDiff += Math.abs(even - (input[i * 2 - 2] ?? 0));
        oddDiff += Math.abs(odd - (input[i * 2 - 1] ?? 0));
      }
    }
    let bigEndian: boolean;
    if (evenMax > 128 && oddMax <= 128) bigEndian = false;
    else if (oddMax > 128 && evenMax <= 128) bigEndian = true;
    else if (evenMax === 0 && oddMax > 0) bigEndian = false;
    else if (oddMax === 0 && evenMax > 0) bigEndian = true;
    else bigEndian = evenDiff !== oddDiff ? evenDiff < oddDiff : false;
    const values = new Uint16Array(length);
    for (let i = 0; i < length; i++) {
      const first = input[i * 2] ?? 0, second = input[i * 2 + 1] ?? 0;
      values[i] = bigEndian ? first * 256 + second : second * 256 + first;
    }
    return scale16(values, length);
  }
  const output = new Uint8Array(length);
  output.set(input.subarray(0, length));
  return output;
}

const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let bit = 0; bit < 8; bit++) c = (c & 1) !== 0 ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  CRC_TABLE[n] = c >>> 0;
}

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc = (CRC_TABLE[(crc ^ (data[i] ?? 0)) & 255] ?? 0) ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function write32(target: Uint8Array, offset: number, value: number): void {
  target[offset] = value >>> 24; target[offset + 1] = value >>> 16;
  target[offset + 2] = value >>> 8; target[offset + 3] = value;
}
function read32(data: Uint8Array, offset: number): number {
  return (((data[offset] ?? 0) * 0x1000000) + ((data[offset + 1] ?? 0) << 16) +
    ((data[offset + 2] ?? 0) << 8) + (data[offset + 3] ?? 0)) >>> 0;
}
function pngChunk(name: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(data.length + 12);
  write32(chunk, 0, data.length);
  for (let i = 0; i < 4; i++) chunk[i + 4] = name.charCodeAt(i);
  chunk.set(data, 8); write32(chunk, data.length + 8, crc32(chunk.subarray(4, data.length + 8)));
  return chunk;
}
function concat(parts: Uint8Array[]): Uint8Array {
  const result = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) { result.set(part, offset); offset += part.length; }
  return result;
}
const signature = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

export function encodePngFromRgb(
  width: number, height: number, data: Uint8Array, channels: 3 | 4, includeSRGB = true,
): Uint8Array {
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width <= 0 || height <= 0 ||
      width > 0x7fffffff || height > 0x7fffffff || data.length !== width * height * channels) {
    throw new Error('图像尺寸或像素数据无效。');
  }
  const rowSize = width * channels, raw = new Uint8Array((rowSize + 1) * height);
  for (let y = 0; y < height; y++) raw.set(data.subarray(y * rowSize, (y + 1) * rowSize), y * (rowSize + 1) + 1);
  const zlib = zlibSync(raw, { level: 1 });
  const header = new Uint8Array(13);
  write32(header, 0, width); write32(header, 4, height); header[8] = 8; header[9] = channels === 3 ? 2 : 6;
  const parts = [signature, pngChunk('IHDR', header)];
  if (includeSRGB) parts.push(pngChunk('sRGB', new Uint8Array([0])));
  parts.push(pngChunk('IDAT', zlib), pngChunk('IEND', new Uint8Array(0)));
  return concat(parts);
}

export function injectSRGBChunkIntoPng(png: Uint8Array): Uint8Array {
  if (png.length < 33 || !signature.every((value, index) => png[index] === value) ||
      read32(png, 8) !== 13 || String.fromCharCode(...png.subarray(12, 16)) !== 'IHDR') return png;
  let offset = 8, sawEnd = false;
  while (offset + 12 <= png.length) {
    const length = read32(png, offset);
    if (length > png.length - offset - 12) return png;
    const name = String.fromCharCode(...png.subarray(offset + 4, offset + 8));
    if (name === 'sRGB' || name === 'iCCP') return png;
    offset += length + 12;
    if (name === 'IEND') { sawEnd = true; break; }
  }
  return sawEnd ? concat([png.subarray(0, 33), pngChunk('sRGB', new Uint8Array([0])), png.subarray(33)]) : png;
}

export function decodeImageBytesToRgb(bytes: Uint8Array): RawImageBuffer {
  try {
    if (signature.every((value, index) => bytes[index] === value)) {
      return decodePngPure(bytes);
    }
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
      const decoded = decodeJpeg(bytes, { useTArray: true, formatAsRGBA: true });
      if (decoded.width <= 0 || decoded.height <= 0 || decoded.data.length !== decoded.width * decoded.height * 4) {
        throw new Error('JPEG 像素数据不完整');
      }
      return { width: decoded.width, height: decoded.height, channels: 4, data: decoded.data };
    }
    throw new Error('不支持的图像格式');
  } catch (error: unknown) {
    throw new Error(`无法解码图像：${error instanceof Error ? error.message : '未知错误'}`);
  }
}

export function createThumbnailPngBase64(raw: RawImageBuffer, maxEdge = 384): string {
  if (!Number.isInteger(raw.width) || !Number.isInteger(raw.height) || raw.width <= 0 || raw.height <= 0 ||
      raw.data.length !== raw.width * raw.height * raw.channels) throw new Error('缩略图源图像数据无效。');
  const edge = Number.isFinite(maxEdge) ? Math.max(1, Math.floor(maxEdge)) : 384;
  const scale = Math.min(1, edge / Math.max(raw.width, raw.height));
  const width = Math.max(1, Math.round(raw.width * scale)), height = Math.max(1, Math.round(raw.height * scale));
  if (scale === 1) return arrayBufferToBase64(encodePngFromRgb(width, height, raw.data, raw.channels));
  const output = new Uint8Array(width * height * raw.channels);
  for (let y = 0; y < height; y++) {
    const sy = clamp((y + 0.5) * raw.height / height - 0.5, 0, raw.height - 1);
    const y0 = Math.floor(sy), y1 = Math.min(y0 + 1, raw.height - 1), fy = sy - y0;
    for (let x = 0; x < width; x++) {
      const sx = clamp((x + 0.5) * raw.width / width - 0.5, 0, raw.width - 1);
      const x0 = Math.floor(sx), x1 = Math.min(x0 + 1, raw.width - 1), fx = sx - x0;
      const target = (y * width + x) * raw.channels;
      for (let c = 0; c < raw.channels; c++) {
        const a = raw.data[(y0 * raw.width + x0) * raw.channels + c] ?? 0;
        const b = raw.data[(y0 * raw.width + x1) * raw.channels + c] ?? 0;
        const d = raw.data[(y1 * raw.width + x0) * raw.channels + c] ?? 0;
        const e = raw.data[(y1 * raw.width + x1) * raw.channels + c] ?? 0;
        output[target + c] = Math.round((a + (b - a) * fx) * (1 - fy) + (d + (e - d) * fx) * fy);
      }
    }
  }
  return arrayBufferToBase64(encodePngFromRgb(width, height, output, raw.channels));
}
