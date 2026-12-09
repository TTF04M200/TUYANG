import { describe, expect, it } from 'vitest';
import { applyPresetRecipe, compilePresetDefinition, normalizePresetDefinition } from '../src/core/preset-definition';
import type { PresetDefinition } from '../src/core/types';

const definition: PresetDefinition = {
  version: 2,
  format: 'text',
  template: '光线：{{p:light}}，发丝：{{p:strands}}',
  parameters: [
    {
      id: 'light', name: '光线', type: 'select', binding: 'token', default: 'soft', preserveOnRecipe: true,
      options: [
        { id: 'soft', label: '柔光', text: '柔和侧光' },
        { id: 'hard', label: '硬光', text: '高反差侧光' },
      ],
    },
    {
      id: 'strands', name: '发丝数', type: 'number', binding: 'token', output: 'value',
      default: 4, min: 1, max: 10, step: 1,
    },
    {
      id: 'strength', name: '修整力度', type: 'range', binding: 'append', output: 'instruction',
      default: 50, min: 0, max: 100, step: 5, unit: '%',
      levels: [{ value: 0, text: '轻微' }, { value: 50, text: '适中' }, { value: 100, text: '强烈' }],
    },
    {
      id: 'texture', name: '质感', type: 'toggle', binding: 'append',
      default: false, onText: '保留皮肤纹理', offText: '',
    },
  ],
  recipes: [{ name: '精细修整', values: { light: 'soft', strands: 8, strength: 75, texture: true } }],
};

describe('adjustable preset', () => {
  it('renders four control types into the prompt and omits an empty toggle instruction', () => {
    const { text, errors } = compilePresetDefinition(definition, { strands: 6, strength: 65 });
    expect(errors).toEqual([]);
    expect(text).toBe('光线：柔和侧光，发丝：6\n\n修整力度：65%。档位参考：0%=轻微，50%=适中，100%=强烈');
  });

  it('keeps numeric tokens as JSON numbers and puts appended instructions in the JSON object', () => {
    const json = normalizePresetDefinition({
      ...definition, format: 'json', template: '{"light":"光线：{{p:light}}","strands":{{p:strands}}}',
      parameters: definition.parameters.map((p) => p.type === 'range'
        ? { ...p, default: 63, step: 1 } : p),
    });
    const { text, errors } = compilePresetDefinition(json, { light: 'hard', texture: true });
    expect(errors).toEqual([]);
    expect(JSON.parse(text)).toEqual({
      light: '光线：高反差侧光',
      strands: 4,
      __preset_parameters: [
        { name: '修整力度', content: '修整力度：65%。档位参考：0%=轻微，50%=适中，100%=强烈' },
        { name: '质感', content: '保留皮肤纹理' },
      ],
    });
  });

  it('applies a complete recipe while preserving the current protected choice', () => {
    const values = applyPresetRecipe(definition, { light: 'hard', strands: 2, strength: 20, texture: false }, 0);
    const { text, errors } = compilePresetDefinition(definition, values);
    expect(errors).toEqual([]);
    expect(text).toBe('光线：高反差侧光，发丝：8\n\n修整力度：75%。档位参考：0%=轻微，50%=适中，100%=强烈\n保留皮肤纹理');
  });
});
