// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
// One-shot read-only extractor converting legacy_ref preset-catalog.js into clean public/presets/*.json
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import vm from 'node:vm';

const root = resolve(process.cwd());
const legacyCatalogPath = resolve(root, 'legacy_ref/TuYang/shared/preset-catalog.js');
const outDir = resolve(root, 'public/presets');

const sandbox = { module: { exports: {} }, exports: {} };
sandbox.globalThis = sandbox;
vm.runInNewContext(readFileSync(legacyCatalogPath, 'utf8'), sandbox);
const catalog = sandbox.module.exports?.presets ? sandbox.module.exports : sandbox.BBPresetCatalog;
if (!catalog || !Array.isArray(catalog.presets)) {
  throw new Error('无法从 legacy_ref/TuYang/shared/preset-catalog.js 读取预设数组');
}

const CATEGORY_MAP = {
  面部: 'portrait',
  头发: 'portrait',
  全身: 'portrait',
  服装: 'costume_props',
  道具: 'costume_props',
  参考: 'costume_props',
  光影: 'lighting',
  合成: 'lighting',
  特效: 'lighting',
  画面处理: 'lighting',
};

const FILE_META = [
  { id: 'portrait', label: '人像 · 面部与假发', file: 'portrait-hair.json' },
  { id: 'costume_props', label: '服装 · 道具与穿帮', file: 'costume-props.json' },
  { id: 'lighting', label: '光影 · 氛围与画面', file: 'lighting-atmosphere.json' },
];

const buckets = {
  portrait: [],
  costume_props: [],
  lighting: [],
};

const seenIds = new Set();
const seenTitles = new Set();

for (const raw of catalog.presets) {
  if (!raw || typeof raw !== 'object') continue;
  const id = String(raw.id || '').trim();
  const title = String(raw.n || raw.title || '').trim();
  const subCategory = String(raw.c || raw.category || '').trim();
  const prompt = String(raw.t || raw.prompt || '').trim();
  if (!id || !title || !prompt) continue;
  if (seenIds.has(id) || seenTitles.has(title)) continue;
  seenIds.add(id);
  seenTitles.add(title);

  const category = CATEGORY_MAP[subCategory] || 'lighting';
  const tags = [subCategory];
  const paramNames = Array.isArray(raw.definition?.parameters)
    ? raw.definition.parameters.map((p) => String(p.name || '').trim()).filter(Boolean).slice(0, 4)
    : [];
  for (const name of paramNames) {
    if (!tags.includes(name)) tags.push(name);
  }

  buckets[category].push({
    id,
    category,
    subCategory,
    title,
    tags,
    prompt,
    recommendedModel: category === 'lighting' ? 'seedream' : 'gemini-image',
  });
}

mkdirSync(outDir, { recursive: true });

let totalCount = 0;
const manifestCategories = [];
for (const meta of FILE_META) {
  const items = buckets[meta.id];
  totalCount += items.length;
  manifestCategories.push({
    id: meta.id,
    label: meta.label,
    file: meta.file,
    count: items.length,
  });
  writeFileSync(resolve(outDir, meta.file), `${JSON.stringify(items, null, 2)}\n`, 'utf8');
}

const indexManifest = {
  version: String(catalog.id || 'tuyang-next-presets-v2'),
  generatedAt: new Date().toISOString(),
  totalCount,
  categories: manifestCategories,
};

writeFileSync(resolve(outDir, 'index.json'), `${JSON.stringify(indexManifest, null, 2)}\n`, 'utf8');
console.log(`[extract-presets] Extracted ${totalCount} presets into ${outDir}:`, manifestCategories);
