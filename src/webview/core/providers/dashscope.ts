// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { normalizeBaseUrl } from './base';

export function isDashScopeHost(baseUrl: string): boolean {
  try {
    return /(?:^|\.)aliyuncs\.com$/i.test(new URL(baseUrl.trim()).hostname);
  } catch {
    return false;
  }
}

export function openAiChatUrl(baseUrl: string): string {
  const url = new URL(baseUrl);
  if (/^dashscope[^.]*\.aliyuncs\.com$/i.test(url.hostname) && !/\/compatible-mode(?:\/|$)/i.test(url.pathname)) {
    return `${url.origin}/compatible-mode/v1/chat/completions`;
  }
  return `${normalizeBaseUrl(baseUrl)}/v1/chat/completions`;
}
