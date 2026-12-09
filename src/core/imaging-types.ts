// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
// Shared imaging and Photoshop document contracts.

export type CaptureMode = 'selection_padded' | 'full_canvas' | 'active_layer';
export type BitsPerChannel = 8 | 16 | 32;

export interface RectBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface RectSize {
  width: number;
  height: number;
}

export interface PaddedSelectionResult {
  selectionBounds: RectBounds;
  paddedBounds: RectBounds;
  paddingRatio: number;
  insetOffsets: { left: number; top: number; right: number; bottom: number };
  hasOverlapRing: boolean;
}

export interface DocumentSummary {
  id: number;
  name: string;
  width: number;
  height: number;
  hasSelection: boolean;
  selectionBounds?: RectBounds;
  bitsPerChannel: BitsPerChannel;
  colorProfileName: string;
  colorMode: string;
  activeLayerName?: string;
}

export interface CaptureOptions {
  mode: CaptureMode;
  paddingRatio?: number;
  maxEdge?: number;
  includePreview?: boolean;
}

export interface CapturePayload {
  documentId: number;
  documentName: string;
  documentWidth: number;
  documentHeight: number;
  bitsPerChannel: BitsPerChannel;
  colorProfileName: string;
  mode: CaptureMode;
  selectionBounds?: RectBounds;
  paddedBounds: RectBounds;
  paddingRatio: number;
  capturedWidth: number;
  capturedHeight: number;
  imageBase64: string;
  previewBase64?: string;
  maskBase64?: string;
  mimeType: 'image/png' | 'image/jpeg';
  capturedAt: number;
}

export interface RawImageBuffer {
  data: Uint8Array;
  width: number;
  height: number;
  channels: 3 | 4;
}

export interface LabStats {
  meanL: number;
  meanA: number;
  meanB: number;
  stdL: number;
  stdA: number;
  stdB: number;
  sampleCount: number;
}

export interface ColorFixDelta {
  dL: number;
  dA: number;
  dB: number;
  deltaE: number;
}

export interface ColorFixInput {
  source: RawImageBuffer;
  generated: RawImageBuffer;
  innerRect: RectBounds;
  minSampleCount?: number;
  maxGain?: number;
  minGain?: number;
}

export interface ColorFixResult {
  image: RawImageBuffer;
  applied: boolean;
  reason: string;
  ringSampleCount: number;
  deltaBefore: ColorFixDelta;
  deltaAfter: ColorFixDelta;
  sourceStats: LabStats | null;
  generatedStats: LabStats | null;
}

export interface FrequencyBlendInput {
  source: RawImageBuffer;
  generated: RawImageBuffer;
  radius?: number;
  strength?: number;
}

export interface FrequencyBlendResult {
  image: RawImageBuffer;
  applied: boolean;
  reason: string;
}

export interface CommitOptions {
  groupName?: string;
  extraLayers?: ReadonlyArray<{ resultBase64: string; layerName: string }>;
  preserveAlpha?: boolean;
  capture: CapturePayload;
  resultBase64: string;
  layerName: string;
  enableColorFix: boolean;
  includeColorFixPreview?: boolean;
  preserveHighFreqTexture: boolean;
  maskFeatherPx: number;
}

export interface CommitResult {
  layerId: number;
  layerName: string;
  colorFixApplied: boolean;
  colorFixPreviewBase64?: string;
  colorFixReason: string;
  colorFixDeltaBefore?: number;
  colorFixDeltaAfter?: number;
  highFreqBlendApplied?: boolean;
  maskApplied: boolean;
  historyName: string;
}

export interface ReferenceLayerCapture {
  imageBase64: string;
  previewBase64: string;
  width: number;
  height: number;
  layerName: string;
}

export interface ReferenceImageSlot {
  id: string;
  label: string;
  imageBase64: string;
  previewBase64: string;
  mimeType: 'image/png' | 'image/jpeg';
  width: number;
  height: number;
}

export interface ColorFixPreviewResult {
  correctedBase64: string;
  applied: boolean;
  reason: string;
  ringSampleCount: number;
  deltaBefore: number;
  deltaAfter: number;
}
