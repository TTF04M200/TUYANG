// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { unzlibSync } from 'fflate';
import type { RawImageBuffer } from '../../core/types';

const PNG_SIG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

function readU32(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] ?? 0) * 0x1000000) +
    ((bytes[offset + 1] ?? 0) << 16) +
    ((bytes[offset + 2] ?? 0) << 8) +
    (bytes[offset + 3] ?? 0)
  ) >>> 0;
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  return pb <= pc ? b : c;
}

function unfilterScanlines(
  inflated: Uint8Array,
  height: number,
  bpp: number,
  rowBytes: number,
): Uint8Array {
  const out = new Uint8Array(height * rowBytes);
  const stride = rowBytes + 1;
  let previous: Uint8Array = new Uint8Array(rowBytes);
  for (let y = 0; y < height; y++) {
    const srcBase = y * stride + 1;
    const raw = inflated.subarray(srcBase, srcBase + rowBytes);
    const row = out.subarray(y * rowBytes, (y + 1) * rowBytes);
    const filter = inflated[srcBase - 1];
    switch (filter) {
      case 0:
        row.set(raw);
        break;
      case 1:
        row.set(raw.subarray(0, bpp));
        for (let x = bpp; x < rowBytes; x++) row[x] = (raw[x] ?? 0) + (row[x - bpp] ?? 0);
        break;
      case 2:
        for (let x = 0; x < rowBytes; x++) row[x] = (raw[x] ?? 0) + (previous[x] ?? 0);
        break;
      case 3:
        for (let x = 0; x < bpp; x++) row[x] = (raw[x] ?? 0) + ((previous[x] ?? 0) >>> 1);
        for (let x = bpp; x < rowBytes; x++) {
          row[x] = (raw[x] ?? 0) + (((row[x - bpp] ?? 0) + (previous[x] ?? 0)) >>> 1);
        }
        break;
      case 4:
        for (let x = 0; x < bpp; x++) row[x] = (raw[x] ?? 0) + (previous[x] ?? 0);
        for (let x = bpp; x < rowBytes; x++) {
          row[x] = (raw[x] ?? 0) + paeth(row[x - bpp] ?? 0, previous[x] ?? 0, previous[x - bpp] ?? 0);
        }
        break;
      default:
        throw new Error(`不支持的 PNG 滤镜类型：${filter}`);
    }
    previous = row;
  }
  return out;
}

export function decodePngPure(bytes: Uint8Array): RawImageBuffer {
  if (bytes.length < 33 || !PNG_SIG.every((v, i) => bytes[i] === v)) {
    throw new Error('无效的 PNG 文件头');
  }

  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = -1;
  let interlace = 0;
  const idatParts: Uint8Array[] = [];
  let palette: Uint8Array | null = null;
  let trns: Uint8Array | null = null;

  let offset = 8;
  while (offset + 12 <= bytes.length) {
    const length = readU32(bytes, offset);
    const type = String.fromCharCode(
      bytes[offset + 4] ?? 0,
      bytes[offset + 5] ?? 0,
      bytes[offset + 6] ?? 0,
      bytes[offset + 7] ?? 0,
    );
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > bytes.length) break;

    if (type === 'IHDR') {
      if (length < 13) throw new Error('PNG IHDR 块损坏');
      width = readU32(bytes, dataStart);
      height = readU32(bytes, dataStart + 4);
      bitDepth = bytes[dataStart + 8] ?? 0;
      colorType = bytes[dataStart + 9] ?? -1;
      interlace = bytes[dataStart + 12] ?? 0;
    } else if (type === 'PLTE') {
      palette = bytes.subarray(dataStart, dataEnd);
    } else if (type === 'tRNS') {
      trns = bytes.subarray(dataStart, dataEnd);
    } else if (type === 'IDAT') {
      idatParts.push(bytes.subarray(dataStart, dataEnd));
    } else if (type === 'IEND') {
      break;
    }
    offset = dataEnd + 4;
  }

  if (width <= 0 || height <= 0 || !idatParts.length) {
    throw new Error('PNG 缺少有效图像数据');
  }
  if (interlace !== 0) {
    throw new Error('暂不支持隔行扫描 (Adam7) PNG');
  }
  if (colorType === 3 && bitDepth !== 8) {
    throw new Error(`索引色 PNG 仅支持 8 位色深（收到 ${bitDepth} 位）。`);
  }
  if (bitDepth !== 8 && bitDepth !== 16) {
    throw new Error(`暂不支持 ${bitDepth}-bit PNG`);
  }

  const srcChannels =
    colorType === 0 ? 1 : colorType === 2 ? 3 : colorType === 3 ? 1 : colorType === 4 ? 2 : colorType === 6 ? 4 : 0;
  if (srcChannels === 0) throw new Error(`不支持的 PNG 色彩类型：${colorType}`);

  const bytesPerSample = bitDepth === 16 ? 2 : 1;
  const bpp = srcChannels * bytesPerSample;
  const rowBytes = width * bpp;
  const count = width * height;
  const expectedBytes = (rowBytes + 1) * height;
  if (width > 32768 || height > 32768 || count > 100_000_000 || expectedBytes > 450_000_000) {
    throw new Error('PNG 图像尺寸超出解码上限');
  }

  let compressed = idatParts[0]!;
  if (idatParts.length > 1) {
    compressed = new Uint8Array(idatParts.reduce((sum, part) => sum + part.length, 0));
    let position = 0;
    for (const part of idatParts) {
      compressed.set(part, position);
      position += part.length;
    }
  }
  // One extra byte lets us detect excess output even when fflate truncates it to the buffer.
  const inflated = unzlibSync(compressed, { out: new Uint8Array(expectedBytes + 1) });
  if (inflated.length !== expectedBytes) throw new Error('PNG 压缩数据长度与尺寸不符');
  const raw = unfilterScanlines(inflated, height, bpp, rowBytes);

  const outChannels: 3 | 4 =
    colorType === 4 || colorType === 6 || (colorType === 3 && trns !== null) ? 4 : 3;
  const out = new Uint8Array(count * outChannels);

  const readSample8 = (byteOffset: number): number => {
    if (bitDepth === 8) return raw[byteOffset] ?? 0;
    const u16 = ((raw[byteOffset] ?? 0) << 8) | (raw[byteOffset + 1] ?? 0);
    return Math.min(255, (u16 + 128) >> 8);
  };

  for (let i = 0; i < count; i++) {
    const src = i * bpp;
    const dst = i * outChannels;
    if (colorType === 3) {
      if (!palette) throw new Error('索引色 PNG 缺少 PLTE 调色板');
      const idx = raw[src] ?? 0;
      out[dst] = palette[idx * 3] ?? 0;
      out[dst + 1] = palette[idx * 3 + 1] ?? 0;
      out[dst + 2] = palette[idx * 3 + 2] ?? 0;
      if (outChannels === 4) out[dst + 3] = trns && idx < trns.length ? (trns[idx] ?? 255) : 255;
    } else if (colorType === 0 || colorType === 4) {
      const gray = readSample8(src);
      out[dst] = gray;
      out[dst + 1] = gray;
      out[dst + 2] = gray;
      if (outChannels === 4) out[dst + 3] = readSample8(src + bytesPerSample);
    } else {
      out[dst] = readSample8(src);
      out[dst + 1] = readSample8(src + bytesPerSample);
      out[dst + 2] = readSample8(src + bytesPerSample * 2);
      if (outChannels === 4) out[dst + 3] = readSample8(src + bytesPerSample * 3);
    }
  }

  return { width, height, channels: outChannels, data: out };
}
