// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import type { HttpProxyRequest, HttpProxyResponse } from '../core/types';
import { arrayBufferToBase64, base64ToUint8Array } from './ps/pixels';

const DEFAULT_MAX_RESPONSE_BYTES = 64 * 1024 * 1024;
const ABORT_TTL_MS = 60_000;
const MAX_ABORTED_IDS = 1024;
const abortedIds = new Map<string, number>();
const activeControllers = new Map<string, AbortController>();

function pruneAbortedIds(now: number): void {
  for (const [id, expiresAt] of abortedIds) {
    if (expiresAt > now && abortedIds.size <= MAX_ABORTED_IDS) break;
    abortedIds.delete(id);
  }
}

function checkResponseSize(size: number, limit: number): void {
  if (size > limit) throw new Error(`HTTP 响应超过 ${limit} 字节上限。`);
}

function decodeUtf8(bytes: Uint8Array): string {
  const chunkSize = 4096;
  const chunks: string[] = [];
  const units: number[] = [];
  let offset = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? 3 : 0;

  while (offset < bytes.length) {
    while (offset < bytes.length && units.length < chunkSize) {
      const lead = bytes[offset++]!;
      if (lead < 0x80) {
        units.push(lead);
        continue;
      }
      if (lead < 0xc2 || lead > 0xf4) {
        units.push(0xfffd);
        continue;
      }

      const width = lead < 0xe0 ? 2 : lead < 0xf0 ? 3 : 4;
      let point = lead & (0x7f >> width);
      // The first continuation excludes overlong forms, surrogates and values above U+10FFFF.
      let min = lead === 0xe0 ? 0xa0 : lead === 0xf0 ? 0x90 : 0x80;
      let max = lead === 0xed ? 0x9f : lead === 0xf4 ? 0x8f : 0xbf;
      let remaining = width - 1;
      while (remaining > 0 && offset < bytes.length) {
        const next = bytes[offset]!;
        // Leave an invalid continuation for the next iteration to decode on its own.
        if (next < min || next > max) break;
        offset++;
        remaining--;
        point = (point << 6) | (next & 0x3f);
        min = 0x80;
        max = 0xbf;
      }
      if (remaining > 0) {
        units.push(0xfffd);
      } else if (point <= 0xffff) {
        units.push(point);
      } else {
        point -= 0x10000;
        units.push(0xd800 + (point >> 10), 0xdc00 + (point & 0x3ff));
      }
    }
    chunks.push(String.fromCharCode(...units));
    units.length = 0;
  }
  return chunks.join('');
}

function toUint8ArrayChunk(value: unknown): Uint8Array {
  if (value instanceof Uint8Array) return value;
  if (ArrayBuffer.isView(value)) {
    return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  }
  if (value instanceof ArrayBuffer || Object.prototype.toString.call(value) === '[object ArrayBuffer]') {
    return new Uint8Array(value as ArrayBuffer);
  }
  throw new TypeError('HTTP 响应流返回了无效的二进制数据块。');
}

async function readResponseBytes(response: Response, limit: number): Promise<Uint8Array> {
  const length = Number(response.headers.get('content-length'));
  const stream = response.body;
  if (length > limit) {
    void stream?.cancel().catch(() => undefined);
    checkResponseSize(length, limit);
  }
  if (!stream?.getReader) {
    const bytes = new Uint8Array(await response.arrayBuffer());
    checkResponseSize(bytes.byteLength, limit);
    return bytes;
  }

  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = toUint8ArrayChunk(value);
      size += chunk.byteLength;
      checkResponseSize(size, limit);
      chunks.push(chunk);
    }
  } catch (error: unknown) {
    void reader.cancel().catch(() => undefined);
    throw error;
  } finally {
    reader.releaseLock();
  }
  if (chunks.length === 0) return new Uint8Array(0);
  if (chunks.length === 1) return chunks[0]!;
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

function redact(message: string): string {
  return message
    .replace(/Bearer\s+[^\s,;"']+/gi, 'Bearer [REDACTED]')
    .replace(/\bsk-[A-Za-z0-9_-]+/gi, '[REDACTED]')
    .replace(/\bAIza[A-Za-z0-9_-]+/g, '[REDACTED]')
    .replace(/((?:api[_-]?key|access_?token|token|key)\s*[=:]\s*)[^\s&,;"']+/gi, '$1[REDACTED]');
}

export async function executeHttpProxy(req: HttpProxyRequest): Promise<HttpProxyResponse> {
  if (!/^https?:\/\//i.test(req.url)) throw new Error('请求地址必须使用 HTTP 或 HTTPS。');

  pruneAbortedIds(Date.now());
  if (abortedIds.delete(req.requestId)) throw new Error('HTTP 请求已取消。');
  const limit = req.maxResponseBytes ?? DEFAULT_MAX_RESPONSE_BYTES;
  if (!Number.isSafeInteger(limit) || limit < 0) throw new Error('HTTP 响应字节上限无效。');

  const previous = activeControllers.get(req.requestId);
  if (previous) previous.abort();
  const controller = new AbortController();
  activeControllers.set(req.requestId, controller);
  let timedOut = false;
  const timeoutMs = req.timeoutMs ?? 180000;
  const timer = timeoutMs > 0
    ? setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs)
    : undefined;

  try {
    let body: string | ArrayBuffer | undefined;
    if (req.method !== 'GET') {
      if (req.bodyBase64 !== undefined) {
        const bytes = base64ToUint8Array(req.bodyBase64);
        body = bytes.buffer instanceof ArrayBuffer &&
          bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
          ? bytes.buffer : new Uint8Array(bytes).buffer;
      } else if (req.bodyText !== undefined) {
        body = req.bodyText;
      }
    }
    const response = await fetch(req.url, {
      method: req.method,
      headers: req.headers,
      ...(body !== undefined ? { body } : {}),
      signal: controller.signal,
    });
    const contentType = response.headers.get('content-type') ?? '';
    const bytes = await readResponseBytes(response, limit);
    if (controller.signal.aborted) throw new Error('HTTP 请求已取消。');
    if (req.responseType === 'base64') {
      const bodyBase64 = arrayBufferToBase64(bytes);
      return { status: response.status, ok: response.ok, contentType, bodyBase64 };
    }
    const bodyText = decodeUtf8(bytes);
    return { status: response.status, ok: response.ok, contentType, bodyText };
  } catch (error: unknown) {
    if (timedOut) throw new Error('HTTP 请求超时。');
    if (controller.signal.aborted) throw new Error('HTTP 请求已取消。');
    const message = error instanceof Error ? error.message : '未知错误';
    throw new Error(`HTTP 请求失败：${redact(message)}`);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    if (activeControllers.get(req.requestId) === controller) {
      activeControllers.delete(req.requestId);
    }
  }
}

export async function abortHttpProxy(requestId: string): Promise<void> {
  const controller = activeControllers.get(requestId);
  if (controller) {
    controller.abort();
    return;
  }
  const now = Date.now();
  abortedIds.delete(requestId);
  abortedIds.set(requestId, now + ABORT_TTL_MS);
  pruneAbortedIds(now);
}
