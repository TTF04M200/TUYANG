// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
// Host <-> WebView strongly-typed RPC & CORS-free HTTP proxy contracts.
// Pure TypeScript only: zero React, DOM, Zustand, or UXP runtime imports.

import type {
  CaptureMode,
  CapturePayload,
  ColorFixPreviewResult,
  CommitOptions,
  CommitResult,
  DocumentSummary,
  HostPingResult,
  ReferenceLayerCapture,
} from './types';

export interface HttpProxyRequest {
  requestId: string;
  url: string;
  method: 'GET' | 'POST';
  headers: Record<string, string>;
  bodyText?: string;
  bodyBase64?: string;
  responseType?: 'text' | 'base64';
  timeoutMs?: number;
  maxResponseBytes?: number;
}

export interface HttpProxyResponse {
  status: number;
  ok: boolean;
  contentType: string;
  bodyText?: string;
  bodyBase64?: string;
}

export interface HostFocusResult {
  focused: boolean;
  broughtToFront: boolean;
}

export interface HostRpcApi {
  ping(): Promise<HostPingResult>;
  focusHostWindow(): Promise<HostFocusResult>;
  getDocumentSummary(): Promise<DocumentSummary | null>;
  getForegroundColor(): Promise<string | null>;
  captureImage(mode: CaptureMode, paddingRatio?: number, maxEdge?: number, includeMask?: boolean): Promise<CapturePayload>;
  captureActiveLayerAsReference(): Promise<ReferenceLayerCapture>;
  previewColorFix(capture: CapturePayload, resultBase64: string): Promise<ColorFixPreviewResult>;
  commitResultLayer(options: CommitOptions): Promise<CommitResult>;
  httpRequest(req: HttpProxyRequest): Promise<HttpProxyResponse>;
  httpAbort(requestId: string): Promise<void>;
  readPluginJson(relativePath: string): Promise<string>;
  loadConfig(): Promise<string | null>;
  saveConfig(json: string): Promise<void>;
  loadHistory(): Promise<string | null>;
  saveHistory(json: string): Promise<void>;
  exportConfigFile(json: string): Promise<boolean>;
  importConfigFile(): Promise<string | null>;
}

export type RpcMethodName = keyof HostRpcApi;
export type RpcMethodParams<M extends RpcMethodName> = Parameters<HostRpcApi[M]>;
export type RpcMethodResult<M extends RpcMethodName> = Awaited<ReturnType<HostRpcApi[M]>>;

export interface RpcRequestEnvelope<M extends RpcMethodName = RpcMethodName> {
  channel: 'tuyang-rpc-v1';
  kind: 'request';
  id: string;
  method: M;
  params: RpcMethodParams<M>;
}

export interface RpcSuccessEnvelope<M extends RpcMethodName = RpcMethodName> {
  channel: 'tuyang-rpc-v1';
  kind: 'response';
  id: string;
  ok: true;
  data: RpcMethodResult<M>;
}

export interface RpcErrorEnvelope {
  channel: 'tuyang-rpc-v1';
  kind: 'response';
  id: string;
  ok: false;
  error: { code: string; message: string };
}

export type RpcResponseEnvelope<M extends RpcMethodName = RpcMethodName> =
  | RpcSuccessEnvelope<M>
  | RpcErrorEnvelope;
