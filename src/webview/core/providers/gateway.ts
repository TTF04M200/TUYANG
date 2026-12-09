// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import type { EndpointProfile } from '@core/types';
import { bytesToBase64, encodeUtf8 } from './base';

export function validateEndpoint(endpoint: EndpointProfile): void {
  const baseUrl = endpoint.baseUrl.trim();
  try {
    const parsed = new URL(baseUrl);
    if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || !parsed.hostname) {
      throw new Error();
    }
  } catch {
    throw new Error('请填写有效的 HTTP 或 HTTPS 服务地址。');
  }
  if (!endpoint.apiKey.trim()) throw new Error('请填写 API 密钥。');
  if (!endpoint.modelId.trim()) throw new Error('请填写模型名称。');
}

export function mergeHeaders(
  base: Record<string, string>,
  custom?: Record<string, string>,
): Record<string, string> {
  const merged: Record<string, string> = {};
  for (const [key, value] of [...Object.entries(base), ...Object.entries(custom ?? {})]) {
    const trimmedKey = key.trim();
    if (!trimmedKey) continue;
    const existing = Object.keys(merged).find((item) => item.toLowerCase() === trimmedKey.toLowerCase());
    if (existing) delete merged[existing];
    merged[trimmedKey] = value.trim();
  }
  return merged;
}

function quoteDisposition(value: string): string {
  return value.replace(/[\r\n]/g, '').replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

export function buildMultipartBody(
  fields: Array<{ name: string; value: string }>,
  files: Array<{ name: string; filename: string; mimeType: string; bytes: Uint8Array }>,
): { contentType: string; bodyBase64: string } {
  const boundary = `----tuyang-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  const chunks: Uint8Array[] = [];
  const add = (text: string) => chunks.push(encodeUtf8(text));
  for (const field of fields) {
    add(`--${boundary}\r\nContent-Disposition: form-data; name="${quoteDisposition(field.name)}"\r\n\r\n`);
    add(field.value);
    add('\r\n');
  }
  for (const file of files) {
    const mimeType = file.mimeType.replace(/[\r\n]/g, '');
    add(`--${boundary}\r\nContent-Disposition: form-data; name="${quoteDisposition(file.name)}"; filename="${quoteDisposition(file.filename)}"\r\n`);
    add(`Content-Type: ${mimeType}\r\n\r\n`);
    chunks.push(file.bytes);
    add('\r\n');
  }
  add(`--${boundary}--\r\n`);
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.length;
  }
  return { contentType: `multipart/form-data; boundary=${boundary}`, bodyBase64: bytesToBase64(body) };
}

let sequence = 0;

export function nextRequestId(prefix: string): string {
  sequence += 1;
  return `${prefix}-${Date.now().toString(36)}-${sequence.toString(36)}-${Math.random().toString(36).slice(2)}`;
}
