// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import type { ImageProviderProtocol } from './types';

// Phase 2 — Static & Custom Presets
export type BuiltInPresetCategory = 'portrait' | 'costume_props' | 'lighting';
export type PresetCategory = string;

export type PresetParamType = 'range' | 'number' | 'toggle' | 'select';
export type PresetParamBinding = 'token' | 'append';
export type PresetParamOutput = 'value' | 'instruction';
export type PresetRangeLevel = { value: number; text: string };
export type PresetSelectOption = { id: string; label: string; text: string };

export interface PresetParameter {
  id: string;
  name: string;
  type: PresetParamType;
  binding: PresetParamBinding;
  output?: PresetParamOutput;
  default: number | boolean | string;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  levels?: PresetRangeLevel[];
  onText?: string;
  offText?: string;
  options?: PresetSelectOption[];
  preserveOnRecipe?: boolean;
}

export type PresetRecipe = { name: string; values: Record<string, number | boolean | string> };

export interface PresetDefinition {
  version: 2;
  format: 'text' | 'json';
  template: string;
  parameters: PresetParameter[];
  recipes?: PresetRecipe[];
}

export interface PresetItem {
  id: string;
  category: PresetCategory;
  subCategory?: string;
  title: string;
  tags: string[];
  prompt: string;
  recommendedModel?: ImageProviderProtocol;
  isCustom?: boolean;
  definition?: PresetDefinition;
}

export interface PresetCategoryMeta {
  id: BuiltInPresetCategory;
  label: string;
  file: string;
  count: number;
}

export interface PresetIndexManifest {
  version: string;
  generatedAt: string;
  totalCount: number;
  categories: PresetCategoryMeta[];
}

export interface CustomPresetCategory {
  id: string;
  label: string;
}
