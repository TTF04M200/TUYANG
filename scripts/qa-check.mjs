// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const failures = [];

function relative(file) { return path.relative(root, file).split(path.sep).join('/'); }
function read(file) { return fs.readFileSync(file, 'utf8'); }
function lineAt(source, index) { return source.slice(0, index).split('\n').length; }

function walk(directory, extensions) {
  if (!fs.existsSync(directory)) return [];
  const entries = fs.readdirSync(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...walk(full, extensions));
    else if (entry.isFile() && extensions.some((extension) => entry.name.endsWith(extension))) {
      files.push(full);
    }
  }
  return files.sort();
}

// Preserve character offsets and line breaks so reports point to the original file.
function stripComments(source) {
  let output = '';
  let state = 'code';
  let quote = '';
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    const next = source[index + 1];
    if (state === 'line') {
      if (char === '\n' || char === '\r') {
        output += char;
        state = 'code';
      } else output += ' ';
    } else if (state === 'block') {
      if (char === '*' && next === '/') {
        output += '  ';
        index += 1;
        state = 'code';
      } else output += char === '\n' || char === '\r' ? char : ' ';
    } else if (state === 'string') {
      output += char;
      if (char === '\\' && index + 1 < source.length) {
        output += source[++index];
      } else if (char === quote) state = 'code';
    } else if (char === '/' && next === '/') {
      output += '  ';
      index += 1;
      state = 'line';
    } else if (char === '/' && next === '*') {
      output += '  ';
      index += 1;
      state = 'block';
    } else if (char === "'" || char === '"' || char === '`') {
      output += char;
      quote = char;
      state = 'string';
    } else {
      output += char;
    }
  }
  return output;
}

function scan(file, source, pattern, label, issues) {
  pattern.lastIndex = 0;
  for (const match of source.matchAll(pattern)) {
    issues.push(`${relative(file)}:${lineAt(source, match.index)}: ${label}: ${match[0]}`);
  }
}

function report(name, issues) {
  if (issues.length === 0) console.log(`PASS ${name}`);
  else {
    console.error(`FAIL ${name}`);
    for (const issue of issues) console.error(`  ${issue}`);
    failures.push(name);
  }
}

function requiredFile(relativePath, issues) {
  const file = path.join(root, ...relativePath.split('/'));
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
    issues.push(`${relativePath}: required file is missing`);
    return null;
  }
  return file;
}

function versionAtLeast(value, minimum) {
  if (typeof value !== 'string' || !/^\d+\.\d+\.\d+$/.test(value)) return false;
  const actual = value.split('.').map(Number);
  if (actual.some((part) => !Number.isSafeInteger(part))) return false;
  for (let index = 0; index < minimum.length; index += 1) {
    if (actual[index] > minimum[index]) return true;
    if (actual[index] < minimum[index]) return false;
  }
  return true;
}

function findProperty(value, key, location = '$') {
  if (value === null || typeof value !== 'object') return [];
  const found = [];
  for (const [name, child] of Object.entries(value)) {
    const childLocation = `${location}.${name}`;
    if (name === key) found.push(childLocation);
    found.push(...findProperty(child, key, childLocation));
  }
  return found;
}

// Mask strings while retaining offsets; this keeps punctuation inside strings from
// affecting the lightweight balanced-delimiter scans below.
function maskStrings(source) {
  let output = '';
  let quote = '';
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (quote) {
      if (char === '\\' && index + 1 < source.length) {
        output += '  ';
        index += 1;
      } else {
        output += char === '\n' || char === '\r' ? char : ' ';
        if (char === quote) quote = '';
      }
    } else if (char === "'" || char === '"' || char === '`') {
      quote = char;
      output += ' ';
    } else {
      output += char;
    }
  }
  return output;
}

function closingDelimiter(source, start, open, close) {
  let depth = 0;
  for (let index = start; index < source.length; index += 1) {
    if (source[index] === open) depth += 1;
    else if (source[index] === close) {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  return -1;
}

function checkApiKeyLogging(file, content, issues) {
  const masked = maskStrings(content);
  const calls = /\bconsole\s*\.\s*(?:log|error|warn|info|debug)\s*\(/g;
  for (const match of masked.matchAll(calls)) {
    const open = match.index + match[0].lastIndexOf('(');
    const close = closingDelimiter(masked, open, '(', ')');
    if (close !== -1 && /\bapiKey\b/i.test(masked.slice(open + 1, close))) {
      issues.push(`${relative(file)}:${lineAt(content, match.index)}: console call prints apiKey`);
    }
  }
}

function checkPresetArrays(file, content, issues) {
  const prompts = content.match(/(?:\bprompt\b|["']prompt["'])\s*:/g) ?? [];
  const categories = content.match(/(?:\b(?:category|tags)\b|["'](?:category|tags)["'])\s*:/g) ?? [];
  if (prompts.length >= 10 && categories.length > 0) {
    issues.push(`${relative(file)}: contains ${prompts.length} hardcoded prompt entries with preset metadata`);
  }

  const masked = maskStrings(content);
  const arrayStart = /\b(?:const|let|var)\s+\w*(?:preset|presets)\w*(?:\s*:\s*[^=]+)?\s*=\s*\[/gi;
  for (const match of masked.matchAll(arrayStart)) {
    const open = match.index + match[0].lastIndexOf('[');
    const close = closingDelimiter(masked, open, '[', ']');
    if (close !== -1 && close - open + 1 > 10000) {
      issues.push(`${relative(file)}:${lineAt(content, match.index)}: hardcoded preset array exceeds 10000 characters`);
    }
  }
}

try {
  const sourceFiles = walk(path.join(root, 'src'), ['.ts', '.tsx']);
  const testFiles = walk(path.join(root, 'tests'), ['.ts', '.tsx']);
  const typedFiles = [...sourceFiles, ...testFiles];
  const runtimeExtensions = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs'];
  const sourceRuntimeFiles = walk(path.join(root, 'src'), runtimeExtensions);

  {
    const issues = [];
    for (const file of typedFiles) {
      const content = read(file);
      const lines = content.length === 0 ? 0 : content.split('\n').length - (content.endsWith('\n') ? 1 : 0);
      if (lines > 350) issues.push(`${relative(file)}:${lines}: ${lines} lines exceeds 350`);
    }
    report('Rule 1: TypeScript file length', issues);
  }

  {
    const issues = [];
    const restricted = [
      ...walk(path.join(root, 'src', 'core'), runtimeExtensions),
      ...walk(path.join(root, 'src', 'host'), runtimeExtensions),
    ];
    const providers = walk(path.join(root, 'src', 'webview', 'core', 'providers'), runtimeExtensions);
    const dependency = /(?:\b(?:import|export)\s+(?:type\s+)?(?:[^;'"]*?\s+from\s*)?|\b(?:import|require)\s*\(\s*)['"]((?:react(?:-dom)?|zustand)(?:\/[^'"]*)?|@webview(?:\/[^'"]*)?)['"]/g;
    const providerDependency = /(?:\b(?:import|export)\s+(?:type\s+)?(?:[^;'"]*?\s+from\s*)?|\b(?:import|require)\s*\(\s*)['"]((?:react(?:-dom)?|zustand)(?:\/[^'"]*)?)['"]/g;
    for (const file of restricted) scan(file, stripComments(read(file)), dependency, 'forbidden dependency', issues);
    for (const file of providers) scan(file, stripComments(read(file)), providerDependency, 'forbidden dependency', issues);
    report('Rule 2: unidirectional dependencies', issues);
  }

  {
    const issues = [];
    for (const file of typedFiles) {
      const content = stripComments(read(file));
      scan(file, content, /:\s*any\b|\bas\s+any\b|<\s*any\s*>/g, 'forbidden type', issues);
    }
    report('Rule 3: no explicit any', issues);
  }

  {
    const issues = [];
    const providerDirectory = path.join(root, 'src', 'webview', 'core', 'providers');
    const providerFiles = walk(providerDirectory, runtimeExtensions);
    const adapters = providerFiles.filter((file) => !/^index\.[^.]+$/.test(path.basename(file)));
    const allowedFetchFiles = new Set([
      'src/host/http-proxy.ts',
      'src/webview/core/preset-loader.ts',
      'src/webview/core/browser-mock-host.ts',
    ]);

    for (const file of sourceRuntimeFiles) {
      const content = stripComments(read(file));
      const name = relative(file);
      scan(file, content, /ximilu|zzlye|comfyui/gi, 'forbidden commercial or local reference', issues);
      if (!allowedFetchFiles.has(name) && !name.startsWith('src/webview/core/providers/')) {
        scan(file, content, /\bfetch\s*\(/g, 'forbidden fetch call', issues);
      }
      checkApiKeyLogging(file, content, issues);
    }

    const requestProviders = adapters.filter((file) => {
      const content = stripComments(read(file));
      return /\b(?:fetch|editImage)\s*\(|\.\s*request\s*\(/.test(content);
    });
    if (!fs.existsSync(providerDirectory) || !fs.statSync(providerDirectory).isDirectory()) {
      issues.push('src/webview/core/providers/: required directory is missing');
    } else if (requestProviders.length === 0) {
      issues.push('src/webview/core/providers/: no provider or adapter request files found');
    }
    for (const file of requestProviders) {
      if (!/\b(?:signal|AbortSignal)\b/.test(stripComments(read(file)))) {
        issues.push(`${relative(file)}: missing signal or AbortSignal reference`);
      }
    }

    const presetIndex = requiredFile('public/presets/index.json', issues);
    if (presetIndex) {
      try {
        JSON.parse(read(presetIndex));
      } catch (error) {
        issues.push(`public/presets/index.json: invalid JSON: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    const runninghubTemplates = requiredFile('public/runninghub-templates.json', issues);
    if (runninghubTemplates) {
      const raw = read(runninghubTemplates);
      if (/\bsk-[A-Za-z0-9_-]+|\bAIza[A-Za-z0-9_-]+/.test(raw)) {
        issues.push('public/runninghub-templates.json: contains hardcoded secret');
      }
      if (/ximilu|zzlye|comfyui/i.test(raw)) {
        issues.push('public/runninghub-templates.json: contains forbidden commercial or local reference');
      }
      try {
        const data = JSON.parse(raw);
        if (!Array.isArray(data?.templates) || data.templates.length < 1 || data.templates.length > 4) {
          issues.push('public/runninghub-templates.json: templates must be an array with 1 to 4 entries');
        } else if (!data.templates.every((tpl) => tpl && typeof tpl === 'object'
          && ['id', 'name', 'imageNodeId'].every((key) => typeof tpl[key] === 'string' && tpl[key].trim().length > 0)
          && Array.isArray(tpl.params))) {
          issues.push('public/runninghub-templates.json: each template must define non-empty id, name, imageNodeId, and params array');
        }
      } catch (error) {
        issues.push(`public/runninghub-templates.json: invalid JSON: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    for (const file of sourceFiles) checkPresetArrays(file, stripComments(read(file)), issues);
    report('Rule 4: Phase 2 governance and privacy', issues);
  }

  {
    const issues = [];
    const bridge = requiredFile('src/host/ps/bridge.ts', issues);
    const commit = requiredFile('src/host/ps/commit.ts', issues);
    if (bridge) {
      const content = stripComments(read(bridge));
      for (const name of ['executeAsModal', 'suspendHistory']) {
        if (!new RegExp(`\\b${name}\\b`).test(content)) {
          issues.push(`${relative(bridge)}: missing ${name} reference`);
        }
      }
    }
    if (commit) {
      const content = stripComments(read(commit));
      if (!/\brunHistoryTransaction\s*\(/.test(content)) {
        issues.push(`${relative(commit)}: missing runHistoryTransaction invocation`);
      }
      scan(commit, content, /\bexecuteAsModal\s*\(/g, 'direct modal invocation', issues);
    }
    report('Rule 5: modal history transaction', issues);
  }

  {
    const issues = [];
    const tokens = requiredFile('src/webview/styles/tokens.css', issues);
    if (tokens) {
      const content = stripComments(read(tokens));
      if (!/pure-dark/.test(content)) issues.push(`${relative(tokens)}: missing pure-dark override`);
      if (!/\bcolor-scheme\s*:/.test(content)) issues.push(`${relative(tokens)}: missing color-scheme declaration`);
    }
    report('Rule 6: theme tokens', issues);
  }

  {
    const issues = [];
    const manifest = requiredFile('manifest.json', issues);
    if (manifest) {
      try {
        const data = JSON.parse(read(manifest));
        if (data.manifestVersion !== 5) issues.push('manifest.json: manifestVersion must be 5');
        if (data.host?.app !== 'PS') issues.push('manifest.json: host.app must be PS');
        if (!versionAtLeast(data.host?.minVersion, [26, 0, 0])) {
          issues.push('manifest.json: host.minVersion must be a numeric version >= 26.0.0');
        }
        for (const location of findProperty(data, 'launchProcess')) {
          issues.push(`manifest.json: forbidden launchProcess at ${location}`);
        }
      } catch (error) {
        issues.push(`manifest.json: invalid JSON: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    report('Rule 7: manifest v5 and Photoshop 2025+', issues);
  }

  {
    const issues = [];
    for (const file of sourceRuntimeFiles) {
      const name = relative(file);
      const content = stripComments(read(file));
      if (name !== 'src/core/base64.ts' && content.includes('ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/')) {
        issues.push(`${name}: duplicate Base64 codec table (must import from src/core/base64.ts)`);
      }
      scan(file, content, /\(\?:[^/\n]*\{[0-9,]+\}\)[*+]/g, 'catastrophic/stack-overflow quantified-group regex', issues);
      if (name.startsWith('src/core/') || name.startsWith('src/host/')) {
        scan(file, content, /\b(?:TextDecoder|TextEncoder)\b/g, 'text codec global unavailable in Photoshop UXP', issues);
      }
    }
    const hostBundle = path.join(root, 'dist', 'host.js');
    if (fs.existsSync(hostBundle)) {
      const content = read(hostBundle);
      if (/getOwnPropertyDescriptor/.test(content)) {
        issues.push('dist/host.js: contains namespace interop getOwnPropertyDescriptor (crashes UXP native modules)');
      }
      scan(hostBundle, content, /\b(?:TextDecoder|TextEncoder)\b/g, 'text codec global unavailable in Photoshop UXP', issues);
    }
    report('Rule 8: UXP host bundle and large-payload runtime safety', issues);
  }
} catch (error) {
  console.error(`FAIL QA check could not complete: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}

if (failures.length > 0) {
  console.error(`Quality gate failed: ${failures.length} rule(s).`);
  process.exitCode = 1;
} else if (process.exitCode !== 1) {
  console.log('Quality gate passed.');
}
