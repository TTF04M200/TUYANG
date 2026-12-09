// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64_PAIR = new Array<string>(4096);
for (let i = 0; i < B64_PAIR.length; i += 1) {
  B64_PAIR[i] = B64_CHARS.charAt(i >>> 6) + B64_CHARS.charAt(i & 63);
}

const B64_LUT = new Int8Array(128).fill(-1);
for (let i = 0; i < B64_CHARS.length; i += 1) {
  B64_LUT[B64_CHARS.charCodeAt(i)] = i;
}

/**
 * Strip optional `data:<media-type>;base64,` prefix and whitespace in linear O(N) time
 * without backtracking or quantified-group regular expressions.
 */
export function stripBase64DataUrlPrefix(input: string): string {
  let raw = input;
  if (raw.length >= 5 && raw.slice(0, 5).toLowerCase() === 'data:') {
    const comma = raw.indexOf(',');
    if (comma >= 0 && comma <= 128) {
      raw = raw.slice(comma + 1);
    }
  }
  // Fast path: most encoded images contain zero whitespace characters.
  let hasWhitespace = false;
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code <= 32) {
      hasWhitespace = true;
      break;
    }
  }
  if (!hasWhitespace) return raw;

  const chunks: string[] = [];
  let segmentStart = 0;
  for (let i = 0; i < raw.length; i += 1) {
    if (raw.charCodeAt(i) <= 32) {
      if (i > segmentStart) chunks.push(raw.slice(segmentStart, i));
      segmentStart = i + 1;
    }
  }
  if (segmentStart < raw.length) chunks.push(raw.slice(segmentStart));
  return chunks.join('');
}

/**
 * Encode binary data to Base64 in fixed-size blocks with zero call-stack spread
 * and bounded temporary array allocation (safe for 20MB+ images).
 */
export function arrayBufferToBase64(input: ArrayBuffer | Uint8Array): string {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const len = bytes.length;
  if (len === 0) return '';

  const chunks: string[] = [];
  const blockSize = 12288;
  const fullLength = len - len % 3;
  const out = new Array<string>(Math.min(blockSize, fullLength) / 3 * 2);
  for (let start = 0; start < fullLength; start += blockSize) {
    const end = Math.min(start + blockSize, fullLength);
    let pos = 0;
    for (let i = start; i < end; i += 3) {
      const tri = ((bytes[i] ?? 0) << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
      out[pos++] = B64_PAIR[tri >>> 12] ?? '';
      out[pos++] = B64_PAIR[tri & 4095] ?? '';
    }
    out.length = pos;
    chunks.push(out.join(''));
  }
  if (fullLength < len) {
    const a = bytes[fullLength] ?? 0;
    const b = bytes[fullLength + 1] ?? 0;
    const head = B64_PAIR[(a << 4) | (b >>> 4)] ?? '';
    const tail = len - fullLength === 2 ? B64_CHARS.charAt((b & 15) << 2) + '=' : '==';
    chunks.push(head + tail);
  }
  return chunks.join('');
}

/**
 * Decode Base64 (with optional data URL prefix) into Uint8Array in linear O(N) time
 * with lookup-table validation and zero RegExp backtracking.
 */
export function base64ToUint8Array(base64: string): Uint8Array {
  const clean = stripBase64DataUrlPrefix(base64);
  if (clean.length === 0) return new Uint8Array(0);
  if (clean.length % 4 === 1) throw new Error('无效的 Base64 数据。');

  const len = clean.length;
  let dataLength = len;
  if (len % 4 === 0 && clean.charCodeAt(len - 1) === 61) {
    dataLength -= clean.charCodeAt(len - 2) === 61 ? 2 : 1;
  }
  const output = new Uint8Array(Math.floor(dataLength * 3 / 4));
  const remainder = dataLength % 4;
  const fullLength = dataLength - remainder;
  let outPos = 0;

  for (let i = 0; i < fullLength; i += 4) {
    const v0 = B64_LUT[clean.charCodeAt(i)] ?? -1;
    const v1 = B64_LUT[clean.charCodeAt(i + 1)] ?? -1;
    const v2 = B64_LUT[clean.charCodeAt(i + 2)] ?? -1;
    const v3 = B64_LUT[clean.charCodeAt(i + 3)] ?? -1;
    if ((v0 | v1 | v2 | v3) < 0) throw new Error('无效的 Base64 数据。');
    output[outPos++] = (v0 << 2) | (v1 >>> 4);
    output[outPos++] = (v1 << 4) | (v2 >>> 2);
    output[outPos++] = (v2 << 6) | v3;
  }
  if (remainder > 0) {
    const v0 = B64_LUT[clean.charCodeAt(fullLength)] ?? -1;
    const v1 = B64_LUT[clean.charCodeAt(fullLength + 1)] ?? -1;
    const v2 = remainder === 3 ? (B64_LUT[clean.charCodeAt(fullLength + 2)] ?? -1) : 0;
    if ((v0 | v1 | v2) < 0) throw new Error('无效的 Base64 数据。');
    output[outPos++] = (v0 << 2) | (v1 >>> 4);
    if (remainder === 3) output[outPos] = (v1 << 4) | (v2 >>> 2);
  }
  return output;
}

export const bytesToBase64 = arrayBufferToBase64;
export const base64ToBytes = base64ToUint8Array;
