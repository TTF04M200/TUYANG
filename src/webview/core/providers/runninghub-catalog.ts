// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
export const RUNNINGHUB_STANDARD_IMAGE_MODELS: ReadonlyArray<string> = [
  'rhart-image-n-g31-flash-official/image-to-image',
  'rhart-image-n-pro-official/edit',
  'nano-banana-pro/edit/stable',
  'nano-banana-2/image-to-image/economy',
  'seedream-v5.5/image-to-image',
  'seedream-v5-pro/image-to-image',
  'seedream-v5-lite/image-to-image',
  'seedream-v4.5/image-to-image',
  'alibaba/qwen-image-2.0-pro/image-edit',
  'alibaba/qwen-image-2.0/image-edit',
  'alibaba/qwen-image/edit-2511',
  'rhart-image-g-2-official/image-to-image',
  'rhart-image-g-2/image-to-image',
];

export function isRunningHubHost(baseUrl?: string): boolean {
  if (typeof baseUrl !== 'string') return false;
  try {
    return /(?:^|\.)runninghub\.(?:ai|cn)$/i.test(new URL(baseUrl.trim()).hostname);
  } catch {
    return false;
  }
}

export function runningHubChatModelsUrl(baseUrl: string): string | null {
  try {
    const { hostname } = new URL(baseUrl.trim());
    if (/\.cn$/i.test(hostname)) return 'https://llm.runninghub.cn/v1/models';
    if (/\.ai$/i.test(hostname)) return 'https://llm.runninghub.ai/v1/models';
    return null;
  } catch {
    return null;
  }
}
