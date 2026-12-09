// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
// Phase 3 — AI Copilot (Multimodal Vision Chat & Structured Retouching Plan) Contracts
// Pure TypeScript only: zero React, DOM, Zustand, or UXP runtime imports.

import type {
  CaptureMode,
  CapturePayload,
  EndpointProfile,
  ImageProviderProtocol,
} from './types';

export type ChatProviderProtocol = 'openai-chat' | 'gemini-chat' | 'anthropic-chat';

export interface CopilotAttachment {
  id: string;
  kind: 'canvas' | 'reference';
  label: string;
  imageBase64: string;
  previewBase64: string;
  mimeType: 'image/png' | 'image/jpeg';
  width: number;
  height: number;
  /** Original PS capture context when attached via canvas/selection grab */
  capture?: CapturePayload;
}

export interface CopilotPlanCard {
  id: string;
  title: string;
  summary: string;
  prompt: string;
  keepItems: string[];
  recommendedMode?: CaptureMode;
  recommendedProtocol?: ImageProviderProtocol;
  enableColorFix?: boolean;
  preserveHighFreqTexture?: boolean;
}

export interface CopilotMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  attachments?: CopilotAttachment[];
  planCard?: CopilotPlanCard;
  createdAt: number;
  durationMs?: number;
  modelLabel?: string;
  error?: string;
}

export interface ChatCopilotRequest {
  systemPrompt?: string;
  endpoint: EndpointProfile;
  history: ReadonlyArray<CopilotMessage>;
  userText: string;
  attachments: ReadonlyArray<CopilotAttachment>;
  signal?: AbortSignal;
}

export interface ChatCopilotResult {
  text: string;
  planCard: CopilotPlanCard | null;
  durationMs: number;
  rawText: string;
}
