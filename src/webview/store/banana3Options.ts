// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import type {
  BananaTaskMode,
  GeminiThinkingLevel,
  ImageEditRequest,
  ModelCapability,
  PerceptionMapKind,
} from '@core/types';

export type Banana3RequestOptions = Pick<
  ImageEditRequest,
  | 'bananaTaskMode'
  | 'thinkingLevel'
  | 'transparentBackground'
  | 'useNativeMask'
  | 'enableSearchGrounding'
  | 'perceptionMapKind'
  | 'promptExtend'
  | 'negativePrompt'
>;

export interface Banana3State {
  bananaTaskMode: BananaTaskMode;
  thinkingLevel: GeminiThinkingLevel | '';
  transparentBackground: boolean;
  useNativeMask: boolean;
  enableSearchGrounding: boolean;
  perceptionMapKind: PerceptionMapKind;
  qwenPromptExtend: boolean;
  qwenNegativePrompt: string;
}

export interface Banana3ControlsState extends Banana3State {
  setBananaTaskMode(value: BananaTaskMode): void;
  setThinkingLevel(value: Banana3State['thinkingLevel']): void;
  setTransparentBackground(value: boolean): void;
  setUseNativeMask(value: boolean): void;
  setEnableSearchGrounding(value: boolean): void;
  setPerceptionMapKind(value: PerceptionMapKind): void;
  setQwenPromptExtend(value: boolean): void;
  setQwenNegativePrompt(value: string): void;
}

export function createBanana3Controls(set: (patch: Partial<Banana3State>) => void): Banana3ControlsState {
  return {
    bananaTaskMode: 'edit',
    thinkingLevel: '',
    transparentBackground: false,
    useNativeMask: false,
    enableSearchGrounding: false,
    perceptionMapKind: 'depth',
    qwenPromptExtend: false,
    qwenNegativePrompt: '',
    setBananaTaskMode: (bananaTaskMode) => set({ bananaTaskMode }),
    setThinkingLevel: (thinkingLevel) => set({ thinkingLevel }),
    setTransparentBackground: (transparentBackground) => set({ transparentBackground }),
    setUseNativeMask: (useNativeMask) => set({ useNativeMask }),
    setEnableSearchGrounding: (enableSearchGrounding) => set({ enableSearchGrounding }),
    setPerceptionMapKind: (perceptionMapKind) => set({ perceptionMapKind }),
    setQwenPromptExtend: (qwenPromptExtend) => set({ qwenPromptExtend }),
    setQwenNegativePrompt: (qwenNegativePrompt) => set({ qwenNegativePrompt }),
  };
}

export function resolveBanana3Mode(mode: BananaTaskMode, capability?: ModelCapability): BananaTaskMode {
  if (mode === 'upscale' && capability?.supportsUpscaleTask) return mode;
  if (mode === 'perception_map' && capability?.supportsPerceptionMaps) return mode;
  return 'edit';
}

export const BANANA3_DEFAULT_PROMPTS = {
  edit: '',
  upscale: '保真放大原图，保持构图、色彩和纹理，不添加或修改内容。',
  perception_map: '生成与原图严格像素对齐的视觉感知通道图，不改变原图构图、视角或物体位置。',
} satisfies Record<BananaTaskMode, string>;

const PERCEPTION_MAP_DIRECTIVES: Readonly<Record<PerceptionMapKind, string>> = {
  depth: '生成与原图严格像素对齐的单眼深度图（Depth Map）：采用平滑灰度/色阶编码深度，近处物体更亮（接近纯白）、远处背景更暗（接近纯黑），不添加额外元素，保持完全一致的构图与视角。',
  normal: '生成与原图严格像素对齐的相机空间 3D 表面法线贴图（Surface Normal Map RGB）：以标准 RGB 通道编码三维表面法线朝向（X→R、Y→G、Z→B），准确呈现几何起伏与朝向，不改变原图构图与物体位置。',
  segmentation: '生成与原图严格像素对齐的高区分度纯色实例分割图（Instance Segmentation Map）：为每个独立物体填充互不相同的纯色色块，无渐变、无纹理、无光影阴影，边缘锐利清晰且与原图轮廓严格像素对齐。',
};

export function resolveBanana3Options(state: Banana3State, capability?: ModelCapability): Banana3RequestOptions {
  if (!capability) return {};
  const supportsAnyTaskMode = Boolean(capability.supportsUpscaleTask || capability.supportsPerceptionMaps);
  const bananaTaskMode = supportsAnyTaskMode ? resolveBanana3Mode(state.bananaTaskMode, capability) : undefined;
  const negativePrompt = (state.qwenNegativePrompt ?? '').trim();
  const allowTransparent = bananaTaskMode !== 'perception_map';
  return {
    ...(bananaTaskMode ? { bananaTaskMode } : {}),
    ...(bananaTaskMode === 'perception_map' && capability.supportsPerceptionMaps
      ? { perceptionMapKind: state.perceptionMapKind }
      : {}),
    ...(capability.supportsThinkingLevel && state.thinkingLevel ? { thinkingLevel: state.thinkingLevel } : {}),
    ...(capability.supportsTransparentBackground && allowTransparent && state.transparentBackground
      ? { transparentBackground: true }
      : {}),
    ...(capability.supportsNativeMask && state.useNativeMask ? { useNativeMask: true } : {}),
    ...(capability.supportsSearchGrounding && state.enableSearchGrounding ? { enableSearchGrounding: true } : {}),
    ...(capability.supportsPromptExtend ? { promptExtend: state.qwenPromptExtend } : {}),
    ...(capability.supportsNegativePrompt && negativePrompt ? { negativePrompt } : {}),
  };
}

function appendUserDetail(directive: string, trimmed: string, defaultPrompt: string): string {
  if (!trimmed || trimmed === defaultPrompt) return directive;
  return `${directive}\n补充要求：${trimmed}`;
}

export function applyBanana3PromptModifiers(prompt: string, options?: Banana3RequestOptions): string {
  const trimmed = prompt.trim();
  if (options?.bananaTaskMode === 'perception_map') {
    const kind: PerceptionMapKind = options.perceptionMapKind ?? 'depth';
    return appendUserDetail(PERCEPTION_MAP_DIRECTIVES[kind], trimmed, BANANA3_DEFAULT_PROMPTS.perception_map);
  }
  return prompt;
}
