// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { base64ToBytes, stripBase64DataUrlPrefix } from '@core/base64';
import type {
  EndpointProfile, RunningHubRunRequest, RunningHubRunResult,
  RunningHubTemplate,
} from '@core/types';
import {
  defaultHttpTransport, downloadImageAsBase64, parseHttpError, redactApiKey,
  type HttpTransport,
} from './base';
import { buildMultipartBody, mergeHeaders, nextRequestId, validateEndpoint } from './gateway';
import { hostRpc, isUxpHostConnected } from '../rpc-client';
import {
  buildRunningHubNodeInfoList, isObj, nonEmpty, parseRunningHubJson, parseRunningHubTemplates,
} from './runninghub-json';
export { buildRunningHubNodeInfoList, isValidRunningHubTemplate, parseRunningHubJson } from './runninghub-json';

type Obj = Record<string, unknown>;
type ActiveStage = 'uploading' | 'submitting' | 'queued' | 'running' | 'downloading';

const imageInputs = new Map<string, Pick<RunningHubTemplate, 'imageNodeId' | 'imageFieldName'>>();

export async function loadRunningHubTemplates(
  path = './runninghub-templates.json',
  signal?: AbortSignal,
): Promise<RunningHubTemplate[]> {
  let data: unknown;
  let loaded = false;
  if (isUxpHostConnected()) {
    try { data = parseRunningHubJson(await hostRpc.readPluginJson(path)); loaded = true; } catch { /* fallback */ }
  }
  if (!loaded) {
    const response = await fetch(path, { signal });
    if (!response.ok) throw new Error(`加载 RunningHub 模板失败：HTTP ${response.status}`);
    data = parseRunningHubJson(await response.text());
  }
  return parseRunningHubTemplates(data);
}

export function validateSafeOutputUrl(url: string): string {
  try {
    const trimmed = url.trim();
    const authority = /^https:\/\/([^/?#]*)/i.exec(trimmed)?.[1];
    if (!authority || authority.includes('@') || /[\u0000-\u0020\\]/.test(authority)) throw new Error();
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase().replace(/\.$/, '');
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password || !host ||
      host === 'localhost' || host.endsWith('.localhost') || host === 'local' ||
      host.endsWith('.local') || host === 'internal' || host.endsWith('.internal') ||
      host.includes(':') || host.startsWith('[') ||
      /^\d+(?:\.\d+)*$/.test(host) || /^0x[0-9a-f]+$/i.test(host)) {
      throw new Error();
    }
    return parsed.href;
  } catch {
    throw new Error('输出图片地址不安全：必须使用无凭据的公共 HTTPS 域名。');
  }
}

const abortError = (): Error => Object.assign(new Error('请求已取消。'), { name: 'AbortError' });

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(abortError()); return; }
    const onAbort = () => { clearTimeout(timer); reject(abortError()); };
    const timer = setTimeout(() => { signal?.removeEventListener('abort', onAbort); resolve(); }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
    if (signal?.aborted) onAbort();
  });
}

async function postApi(
  endpoint: EndpointProfile, path: string,
  body: { bodyText?: string; bodyBase64?: string; contentType: string },
  transport: HttpTransport, signal?: AbortSignal, timeoutMs?: number,
): Promise<Obj> {
  const response = await transport.request({
    requestId: nextRequestId('runninghub'),
    url: `${endpoint.baseUrl.trim().replace(/\/+$/, '')}${path}`,
    method: 'POST',
    headers: mergeHeaders(
      { Authorization: `Bearer ${endpoint.apiKey}`, 'Content-Type': body.contentType },
      endpoint.customHeaders,
    ),
    ...(body.bodyText !== undefined ? { bodyText: body.bodyText } : {}),
    ...(body.bodyBase64 !== undefined ? { bodyBase64: body.bodyBase64 } : {}),
    responseType: 'text',
    ...(timeoutMs !== undefined ? { timeoutMs } : {}),
  }, signal);
  if (!response.ok) throw parseHttpError(response.status, response.bodyText ?? '', endpoint.apiKey);
  const parsed = parseRunningHubJson(response.bodyText ?? '');
  if (!isObj(parsed) || typeof parsed.code !== 'number') throw new Error('RunningHub 响应格式无效。');
  return parsed;
}

const postJson = (
  endpoint: EndpointProfile, path: string, payload: Obj,
  transport: HttpTransport, signal?: AbortSignal, timeoutMs?: number,
): Promise<Obj> => postApi(
  endpoint, path, { contentType: 'application/json', bodyText: JSON.stringify(payload) },
  transport, signal, timeoutMs,
);

function apiError(response: Obj, apiKey: string): Error {
  const reason = isObj(response.data) && isObj(response.data.failedReason)
    ? response.data.failedReason.exception_message : undefined;
  const detail = nonEmpty(reason) ? reason : nonEmpty(response.msg) ? response.msg : '未知错误';
  return new Error(`RunningHub 任务失败：${redactApiKey(detail, apiKey)}`);
}

function pickOutputUrl(data: unknown, outputNodeId?: string): string {
  const outputs = Array.isArray(data) ? data.filter(isObj) : [];
  const images = outputs.filter((item) => {
    if (!nonEmpty(item.fileUrl)) return false;
    const type = typeof item.fileType === 'string' ? item.fileType.toLowerCase() : '';
    return type.startsWith('image/') || /^(png|jpe?g|webp)$/.test(type) ||
      /\.(png|jpe?g|webp)(?:[?#]|$)/i.test(item.fileUrl);
  });
  const list = images.length > 0
    ? images : outputs.filter((item) => nonEmpty(item.fileUrl) && !nonEmpty(item.fileType));
  const picked = list.find((item) => outputNodeId && String(item.nodeId) === outputNodeId) ?? list[0];
  if (!picked || typeof picked.fileUrl !== 'string') throw new Error('RunningHub 任务未返回图片。');
  return validateSafeOutputUrl(picked.fileUrl);
}

export async function cancelRunningHubTask(
  endpoint: EndpointProfile, taskId: string, transport: HttpTransport = defaultHttpTransport,
): Promise<void> {
  try {
    const res = await postJson(endpoint, '/task/openapi/cancel', { apiKey: endpoint.apiKey, taskId }, transport);
    if (res.code !== 0) throw apiError(res, endpoint.apiKey);
  } catch (error) {
    throw new Error(redactApiKey(error instanceof Error ? error.message : String(error), endpoint.apiKey));
  }
}

async function resolveImageInput(
  endpoint: EndpointProfile, template: RunningHubTemplate, webappId: string,
  transport: HttpTransport, signal?: AbortSignal,
): Promise<RunningHubTemplate> {
  if (template.imageNodeId !== 'auto') return template;
  const baseUrl = endpoint.baseUrl.trim().replace(/\/+$/, '');
  const cacheKey = `${baseUrl}|${webappId}`;
  const cached = imageInputs.get(cacheKey);
  if (cached) return { ...template, ...cached };

  const query = new URLSearchParams({ webappId });
  let parsed: unknown;
  try {
    const response = await transport.request({
      requestId: nextRequestId('runninghub'),
      url: `${baseUrl}/api/webapp/apiCallDemo?${query}`,
      method: 'GET',
      headers: mergeHeaders({ Authorization: `Bearer ${endpoint.apiKey}` }, endpoint.customHeaders),
      responseType: 'text',
    }, signal);
    if (response.ok) parsed = parseRunningHubJson(response.bodyText ?? '');
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') throw abortError();
    throw new Error('RunningHub 图片输入节点解析失败，请检查网络和应用配置。');
  }
  if (!isObj(parsed) || parsed.code !== 0) {
    throw new Error('RunningHub 无法获取应用输入节点，请检查 API Key 和应用权限。');
  }
  const nodes = isObj(parsed.data) ? parsed.data.nodeInfoList : parsed.data;
  const image = Array.isArray(nodes) ? nodes.filter(isObj).find((node) =>
    node.fieldType === 'IMAGE' || node.fieldName === template.imageFieldName ||
    node.fieldName === 'image' || node.nodeName === 'LoadImage',
  ) : undefined;
  if (!image || !nonEmpty(image.fieldName) ||
    !(nonEmpty(image.nodeId) || (typeof image.nodeId === 'number' && Number.isSafeInteger(image.nodeId)))) {
    throw new Error('RunningHub 应用未返回有效的图片输入节点。');
  }
  const input = { imageNodeId: String(image.nodeId), imageFieldName: image.fieldName };
  imageInputs.set(cacheKey, input);
  return { ...template, ...input };
}

export async function runRunningHubFlow(
  req: RunningHubRunRequest,
  transport: HttpTransport = defaultHttpTransport,
): Promise<RunningHubRunResult> {
  const { endpoint, template, signal } = req;
  const started = Date.now();
  let taskId = '';
  let cancelSent = false;
  const cancel = () => {
    if (taskId && !cancelSent) {
      cancelSent = true;
      void cancelRunningHubTask(endpoint, taskId, transport).catch(() => undefined);
    }
  };
  const checkAbort = () => { if (signal?.aborted) { cancel(); throw abortError(); } };
  try {
    validateEndpoint(endpoint);
    if (endpoint.protocol !== 'runninghub') throw new Error('服务端点不是 RunningHub 协议。');
    const webappId = (req.webappIdOverride ?? template.webappId).trim();
    if (!webappId) throw new Error('请先填写该模板对应的 RunningHub WebApp ID。');
    checkAbort();
    const resolvedTemplate = await resolveImageInput(endpoint, template, webappId, transport, signal);
    checkAbort();

    const progress = (stage: ActiveStage, message: string, pollCount?: number) => req.onProgress?.({
      stage, message, ...(taskId ? { taskId } : {}),
      ...(pollCount !== undefined ? { pollCount } : {}), elapsedMs: Date.now() - started,
    });
    const upload = async (base64: string, mimeType: string, name: string): Promise<string> => {
      const body = buildMultipartBody(
        [{ name: 'apiKey', value: endpoint.apiKey }, { name: 'fileType', value: 'input' }],
        [{ name: 'file', filename: name, mimeType, bytes: base64ToBytes(stripBase64DataUrlPrefix(base64)) }],
      );
      const res = await postApi(endpoint, '/task/openapi/upload', body, transport, signal);
      if (res.code !== 0) throw apiError(res, endpoint.apiKey);
      if (!isObj(res.data) || !nonEmpty(res.data.fileName)) throw new Error('RunningHub 上传响应缺少文件名。');
      return res.data.fileName;
    };

    progress('uploading', '正在上传图片。');
    const ext = (mime: string) => (mime === 'image/jpeg' ? 'jpg' : mime.split('/')[1] ?? 'png');
    const main = await upload(req.sourceImageBase64, req.sourceMimeType, `source.${ext(req.sourceMimeType)}`);
    const refMime = req.referenceMimeType ?? req.sourceMimeType;
    const ref = template.refImageNodeId && req.referenceImageBase64
      ? await upload(req.referenceImageBase64, refMime, `reference.${ext(refMime)}`) : undefined;
    checkAbort();

    progress('submitting', '正在提交任务。');
    const submitted = await postJson(endpoint, '/task/openapi/ai-app/run', {
      apiKey: endpoint.apiKey, webappId,
      nodeInfoList: buildRunningHubNodeInfoList(resolvedTemplate, main, req.paramValues, ref),
      instanceType: template.instanceType ?? 'default',
    }, transport, signal);
    if (submitted.code !== 0) throw apiError(submitted, endpoint.apiKey);
    const id = isObj(submitted.data) ? submitted.data.taskId : undefined;
    if (!(nonEmpty(id) || (typeof id === 'number' && Number.isSafeInteger(id) && id >= 0))) {
      throw new Error('RunningHub 提交响应缺少有效任务标识。');
    }
    taskId = String(id);
    checkAbort();

    const timeout = req.timeoutMs ?? 180_000;
    const interval = req.pollIntervalMs ?? 2000;
    if (!Number.isFinite(timeout) || timeout <= 0 || !Number.isFinite(interval) || interval < 0) {
      throw new Error('轮询超时或间隔设置无效。');
    }
    const deadline = Date.now() + timeout;
    let outputUrl = '';
    let polls = 0;
    while (Date.now() < deadline) {
      checkAbort();
      const res = await postJson(
        endpoint, '/task/openapi/outputs', { apiKey: endpoint.apiKey, taskId },
        transport, signal, Math.max(1, deadline - Date.now()),
      );
      checkAbort();
      polls++;
      if (res.code === 813) progress('queued', '任务正在排队。', polls);
      else if (res.code === 804) progress('running', '任务正在运行。', polls);
      else if (res.code === 0) { outputUrl = pickOutputUrl(res.data, template.outputNodeId); break; }
      else throw apiError(res, endpoint.apiKey);
      const remaining = deadline - Date.now();
      if (remaining > 0) await sleep(Math.min(interval, remaining), signal);
    }
    checkAbort();
    if (!outputUrl) throw new Error('RunningHub 任务等待超时。');

    progress('downloading', '正在下载图片。', polls);
    const image = await downloadImageAsBase64(outputUrl, transport, signal);
    checkAbort();
    return { taskId, ...image, durationMs: Date.now() - started, outputUrl };
  } catch (error) {
    if (signal?.aborted) { cancel(); throw abortError(); }
    const safe = new Error(redactApiKey(error instanceof Error ? error.message : String(error), endpoint.apiKey));
    if (error instanceof Error && error.name === 'AbortError') safe.name = 'AbortError';
    throw safe;
  }
}
