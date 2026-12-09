// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
// Neutral official direct endpoint templates & default app configuration.
// Open-source neutral: zero hardcoded commercial relay URLs or API keys.

import type { AppPersistedConfig, EndpointProfile, Phase1MockConfig, ResolutionTier } from './types';

export const DEFAULT_ENDPOINTS: ReadonlyArray<EndpointProfile> = [];
export const DEFAULT_COLOR_FIX_RESOLUTIONS: readonly ResolutionTier[] = ['4K'];

export const DEFAULT_APP_CONFIG: AppPersistedConfig = {
  version: 2,
  theme: 'industrial',
  fontScale: 1,
  paddingRatio: 0.2,
  maskFeatherPx: 12,
  enableColorFix: true,
  colorFixResolutions: [...DEFAULT_COLOR_FIX_RESOLUTIONS],
  preserveHighFreqTexture: false,
  autoCommitOnGenerate: true,
  groupBatchCommits: true,
  maxConcurrency: 3,
  activeEndpointId: '',
  activeChatEndpointId: undefined,
  activeRunningHubEndpointId: undefined,
  endpoints: [],
  customPresets: [],
};

export const DEFAULT_MOCK_CONFIG: Phase1MockConfig = {
  yellowShift: 18,
  brightnessShift: 10,
  contrastScale: 1.05,
  innerTintStrength: 0.35,
  pixelOffsetX: 0,
  pixelOffsetY: 0,
};

export function createDefaultConfig(): AppPersistedConfig {
  return {
    ...DEFAULT_APP_CONFIG,
    colorFixResolutions: [...DEFAULT_COLOR_FIX_RESOLUTIONS],
    endpoints: DEFAULT_ENDPOINTS.map((item) => ({ ...item })),
    customPresets: [],
  };
}
