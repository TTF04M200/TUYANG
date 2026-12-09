// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { isImageProviderProtocol } from '@core/model-registry';
import type {
  ImageEditProvider,
  ImageEditRequest,
  ImageEditResult,
  ImageProviderProtocol,
} from '@core/types';
import type { HttpTransport } from './base';
import { createGeminiBananaProvider } from './gemini-banana';
import { createOpenAiImageProvider } from './openai-image';
import { createSeedreamProvider } from './seedream';
import { createQwenImageProvider } from './qwen-image';
import { createRunningHubImageProvider } from './runninghub-image';

export function getImageProvider(
  protocol: ImageProviderProtocol,
  transport?: HttpTransport,
): ImageEditProvider {
  switch (protocol) {
    case 'gemini-image':
      return createGeminiBananaProvider(transport);
    case 'openai-image':
      return createOpenAiImageProvider(transport);
    case 'seedream':
      return createSeedreamProvider(transport);
    case 'qwen-image':
      return createQwenImageProvider(transport);
    case 'runninghub-image':
      return createRunningHubImageProvider(transport);
    default:
      throw new Error('不支持的图片服务协议。');
  }
}

export function executeImageEdit(
  req: ImageEditRequest,
  transport?: HttpTransport,
): Promise<ImageEditResult> {
  if (!isImageProviderProtocol(req.endpoint.protocol)) {
    return Promise.reject(new Error('不支持的图片服务协议。'));
  }
  return getImageProvider(req.endpoint.protocol, transport).editImage(req);
}

export * from './base';
export * from './gateway';
export { createGeminiBananaProvider } from './gemini-banana';
export { createOpenAiImageProvider } from './openai-image';
export { createSeedreamProvider } from './seedream';
export { createQwenImageProvider } from './qwen-image';
export { createRunningHubImageProvider } from './runninghub-image';
export {
  sendCopilotChat,
  parseCopilotResponse,
  buildOfflineDemoCopilotResult,
  COPILOT_SYSTEM_PROMPT,
} from './chat-copilot';
export {
  isValidRunningHubTemplate,
  loadRunningHubTemplates,
  parseRunningHubJson,
  validateSafeOutputUrl,
  buildRunningHubNodeInfoList,
  cancelRunningHubTask,
  runRunningHubFlow,
} from './runninghub';
