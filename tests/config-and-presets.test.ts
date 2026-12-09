import { describe, expect, it } from 'vitest';
import type { EndpointProfile, PresetItem } from '../src/core/types';
import { getModelDisplayName } from '../src/webview/core/providers/model-discovery';
import {
  filterPresets,
  mergeAndDeduplicatePresets,
  parseAndMigrateConfig,
} from '../src/webview/core/preset-loader';

const portrait: PresetItem = {
  id: 'portrait-light',
  title: '柔光人像 Soft Portrait',
  category: 'portrait',
  tags: ['自然光', 'portrait'],
  prompt: '人像使用柔和的自然光',
};
const lighting: PresetItem = {
  id: 'studio-light',
  title: '影棚柔光 Soft Studio',
  category: 'lighting',
  tags: ['棚拍', 'studio'],
  prompt: '使用柔光棚拍',
};
const customPortrait: PresetItem = {
  ...portrait,
  title: '我的电影人像 My Cinema Portrait',
  tags: ['电影光', 'cinema'],
  prompt: '用低照度电影光保留人物轮廓',
};

const openai: EndpointProfile = {
  id: 'my-openai',
  name: '工作室图像线路',
  protocol: 'openai-image',
  baseUrl: 'https://studio.example/v1',
  apiKey: 'test-studio-key',
  modelId: 'gpt-image-1',
};
const gemini: EndpointProfile = {
  id: 'my-gemini',
  name: '备用图像线路',
  protocol: 'gemini-image',
  baseUrl: 'https://backup.example/v1beta',
  apiKey: 'test-backup-key',
  modelId: 'gemini-2.5-flash-image',
};

describe('配置与预设', () => {
  it('按分类和中英文关键字筛选，自定义预设覆盖同 ID 项并去重', () => {
    const builtIn = [portrait, lighting];

    expect(filterPresets(builtIn, 'portrait', '柔光').map(({ id }) => id))
      .toEqual([portrait.id]);
    expect(filterPresets(builtIn, 'lighting', 'SOFT').map(({ id }) => id))
      .toEqual([lighting.id]);

    const merged = mergeAndDeduplicatePresets(builtIn, [customPortrait]);
    const overridden = merged.filter(({ id }) => id === portrait.id);

    expect(overridden).toHaveLength(1);
    expect(overridden[0]).toMatchObject({
      title: customPortrait.title,
      prompt: customPortrait.prompt,
      isCustom: true,
    });
    expect(merged).toContainEqual(expect.objectContaining({ id: lighting.id }));
  });

  it('Phase 1 无线路配置迁移后保留编辑设置且不塞入默认空实例', () => {
    const settings = {
      theme: 'pure-dark',
      paddingRatio: 0.22,
      maskFeatherPx: 16,
      enableColorFix: false,
      aspectRatio: '16:9',
      resolutionTier: '4K',
      candidateCount: 3,
    };
    const result = parseAndMigrateConfig(JSON.stringify(settings));
    if (!result.ok) throw new Error(result.error);

    expect(result.config).toMatchObject(settings);
    expect(result.config.endpoints).toEqual([]);
    expect(result.config.activeEndpointId).toBe('');
  });

  it('Phase 2 保留用户线路、Key 和预设，并自动清理未填 Key 的旧内置空模板', () => {
    const emptyLegacy: EndpointProfile = {
      ...gemini,
      id: 'preset-gemini-official',
      apiKey: '   ',
    };
    const keyedLegacy: EndpointProfile = {
      ...openai,
      id: 'preset-openai-official',
      apiKey: 'user-filled-legacy-key',
    };
    const result = parseAndMigrateConfig(JSON.stringify({
      version: 2,
      activeEndpointId: emptyLegacy.id,
      endpoints: [emptyLegacy, openai, keyedLegacy],
      customPresets: [customPortrait],
    }));
    if (!result.ok) throw new Error(result.error);

    expect(result.config.endpoints.some((item) => item.id === emptyLegacy.id)).toBe(false);
    expect(result.config.activeEndpointId).toBe(openai.id);
    expect(result.config.customPresets).toContainEqual(expect.objectContaining({
      id: customPortrait.id,
      title: customPortrait.title,
      tags: customPortrait.tags,
      prompt: customPortrait.prompt,
    }));
    expect(result.config.endpoints.find((item) => item.id === openai.id)).toMatchObject(openai);
    expect(result.config.endpoints.find((item) => item.id === keyedLegacy.id)).toMatchObject(keyedLegacy);
  });

  it('迁移时跳过损坏的线路和自定义预设，完整保留有效线路、Key 和预设', () => {
    const result = parseAndMigrateConfig(JSON.stringify({
      version: 2,
      activeEndpointId: gemini.id,
      endpoints: [openai, { id: 'broken-endpoint' }, gemini],
      customPresets: [customPortrait, { ...lighting, tags: [42] }, lighting],
    }));
    if (!result.ok) throw new Error(result.error);

    expect(result.config.endpoints).toEqual([openai, gemini]);
    expect(result.config.activeEndpointId).toBe(gemini.id);
    expect(result.config.customPresets).toEqual([customPortrait, lighting]);
  });

  it('迁移配置时保留收藏置顶顺序并过滤无效或重复的 ID', () => {
    const result = parseAndMigrateConfig(JSON.stringify({
      version: 1,
      favoritePresetIds: [lighting.id, '', portrait.id, lighting.id, ' ', 42],
    }));
    if (!result.ok) throw new Error(result.error);

    expect(result.config.favoritePresetIds).toEqual([lighting.id, portrait.id]);
  });

  it('retains preset management preferences when migrating config', () => {
    const category = { id: 'cat-portraits', label: 'Portrait studies' };
    const preset = { ...customPortrait, category: category.id };
    const result = parseAndMigrateConfig(JSON.stringify({
      version: 2,
      customPresets: [preset],
      customCategories: [category, category, { id: 'all', label: 'Everything' }],
      hiddenPresetIds: [portrait.id, portrait.id, ' '],
      hiddenCategoryIds: ['lighting', 'lighting', category.id],
    }));
    if (!result.ok) throw new Error(result.error);

    expect(result.config).toMatchObject({
      customPresets: [preset],
      customCategories: [category],
      hiddenPresetIds: [portrait.id],
      hiddenCategoryIds: ['lighting'],
    });
  });

  it('导入导出保留模型自定义显示名且不改变真实 API 模型 ID', () => {
    const aliased: EndpointProfile = {
      ...gemini,
      modelId: '[Mo]nano-banana3',
      enabledModels: ['[Mo]nano-banana3', 'seedream-5.5'],
      modelAliases: { '[Mo]nano-banana3': 'Banana 3 精修' },
    };
    const result = parseAndMigrateConfig(JSON.stringify({ version: 2, endpoints: [aliased] }));
    if (!result.ok) throw new Error(result.error);
    const saved = result.config.endpoints[0]!;
    expect(saved.modelId).toBe('[Mo]nano-banana3');
    expect(saved.modelAliases).toEqual({ '[Mo]nano-banana3': 'Banana 3 精修' });
    expect(getModelDisplayName(saved, '[Mo]nano-banana3')).toBe('Banana 3 精修');
    expect(getModelDisplayName(saved, 'seedream-5.5')).toBe('seedream-5.5');
  });

  it.each([
    ['语法错误', '{"version":'],
    ['不支持的版本', JSON.stringify({ version: 999, endpoints: [openai] })],
    ['缺少有效线路', JSON.stringify({ version: 2, endpoints: [{ id: 'broken' }] })],
  ])('导入%s时给出中文错误提示', (_label, raw) => {
    const result = parseAndMigrateConfig(raw);

    expect(result).toMatchObject({ ok: false, error: expect.stringMatching(/[\u4e00-\u9fff]/u) });
  });
});
