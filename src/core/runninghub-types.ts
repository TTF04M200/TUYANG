// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
// TuYang Next — Phase 4 RunningHub Curated Cloud Flow Contracts
// Pure TypeScript only: zero React, DOM, Zustand, or UXP runtime imports.

import type { CapturePayload, EndpointProfile } from './types';

export type RunningHubParamType = 'number' | 'string' | 'select';

export interface RunningHubParamOption {
  label: string;
  value: string | number;
}

export interface RunningHubTemplateParam {
  key: string;
  label: string;
  nodeId: string;
  fieldName: string;
  type: RunningHubParamType;
  defaultValue: string | number;
  min?: number;
  max?: number;
  step?: number;
  placeholder?: string;
  options?: RunningHubParamOption[];
}

export interface RunningHubTemplate {
  id: string;
  name: string;
  tag: string;
  description: string;
  webappId: string;
  imageNodeId: string;
  imageFieldName: string;
  refImageNodeId?: string;
  refImageFieldName?: string;
  outputNodeId?: string;
  instanceType?: 'default' | 'plus';
  defaultEnableColorFix?: boolean;
  defaultPreserveHighFreq?: boolean;
  params: RunningHubTemplateParam[];
}

export interface RunningHubTemplatesManifest {
  version: string;
  templates: RunningHubTemplate[];
}

export type RunningHubJobStage =
  | 'uploading'
  | 'submitting'
  | 'queued'
  | 'running'
  | 'downloading'
  | 'succeeded'
  | 'failed'
  | 'cancelled';

export interface RunningHubProgress {
  stage: RunningHubJobStage;
  message: string;
  taskId?: string;
  pollCount?: number;
  elapsedMs?: number;
}

export interface RunningHubRunRequest {
  endpoint: EndpointProfile;
  template: RunningHubTemplate;
  webappIdOverride?: string;
  sourceImageBase64: string;
  sourceMimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  referenceImageBase64?: string;
  referenceMimeType?: 'image/png' | 'image/jpeg' | 'image/webp';
  paramValues: Readonly<Record<string, string | number>>;
  pollIntervalMs?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
  onProgress?: (progress: RunningHubProgress) => void;
}

export interface RunningHubRunResult {
  taskId: string;
  imageBase64: string;
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  durationMs: number;
  outputUrl?: string;
}

export interface CloudFlowJob {
  id: string;
  templateId: string;
  templateName: string;
  webappId: string;
  endpointName: string;
  capture: CapturePayload;
  sourceImageBase64: string;
  stage: RunningHubJobStage;
  statusText: string;
  taskId?: string;
  createdAt: number;
  startedAt: number;
  finishedAt?: number;
  result?: RunningHubRunResult;
  error?: string;
  enableColorFix: boolean;
  preserveHighFreqTexture: boolean;
  committedLayerId?: number;
  isDemo?: boolean;
}
