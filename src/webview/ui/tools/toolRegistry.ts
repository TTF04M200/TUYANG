// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import type { ComponentType } from 'react';
import type { ToolsSubTabId } from '@core/lighting/types';
import { LightingStudioTool } from '../components/lighting/LightingStudioTool';
import { CloudFlows } from '../tabs/CloudFlows';

export const toolRegistry = [
  { id: 'lighting-studio', label: '重打光', Component: LightingStudioTool },
  { id: 'cloud-flows', label: '云工作流', Component: CloudFlows },
] satisfies ReadonlyArray<{ id: ToolsSubTabId; label: string; Component: ComponentType }>;
