import { describe, expect, it, vi } from 'vitest';
import type { EndpointProfile, HttpProxyResponse, RunningHubRunRequest } from '../src/core/types';
import type { HttpTransport } from '../src/webview/core/providers/base';
import { runRunningHubFlow, validateSafeOutputUrl } from '../src/webview/core/providers/runninghub';

const apiKey = 'test-runninghub-api-key';
const taskId = '1928374655647382917';
const webappId = '1928374655647382999';
const outputUrl = 'https://cdn.example/output.png';
const imageBase64 = 'iVBORw0KGgo=';

const endpoint: EndpointProfile = {
  id: 'runninghub-test',
  name: 'RunningHub 测试线路',
  protocol: 'runninghub',
  baseUrl: 'https://www.runninghub.cn',
  apiKey,
  modelId: 'ai-app',
};

const template: RunningHubRunRequest['template'] = {
  id: 'test-workflow',
  name: '测试生图工作流',
  tag: '测试',
  description: '上传主图并返回处理后的图片',
  webappId,
  imageNodeId: '12',
  imageFieldName: 'image',
  params: [],
};

function runRequest(signal?: AbortSignal): RunningHubRunRequest {
  return {
    endpoint,
    template,
    sourceImageBase64: imageBase64,
    sourceMimeType: 'image/png',
    paramValues: {},
    pollIntervalMs: 1,
    ...(signal ? { signal } : {}),
  };
}

function jsonText(bodyText: string): HttpProxyResponse {
  return { ok: true, status: 200, contentType: 'application/json', bodyText };
}

function json(body: unknown): HttpProxyResponse {
  return jsonText(JSON.stringify(body));
}

const uploaded = json({
  code: 0,
  msg: 'success',
  data: { fileName: 'api/main.png', fileType: 'image' },
});
const submitted = jsonText(
  `{"code":0,"msg":"success","data":{"taskId":${taskId},"webappId":${webappId}}}`,
);
const downloaded: HttpProxyResponse = {
  ok: true,
  status: 200,
  contentType: 'image/png',
  bodyBase64: imageBase64,
};

describe('RunningHub 云端任务', () => {
  it('上传、提交、轮询并下载结果，完整保留 19 位标识', async () => {
    const ready = json({ code: 0, data: [{ fileUrl: outputUrl, fileType: 'png' }] });
    const outputs = [
      json({ code: 813, msg: 'queued' }),
      json({ code: 804, msg: 'running' }),
      ready,
    ];
    const request = vi.fn<HttpTransport['request']>().mockImplementation(async (req) => {
      if (req.url === outputUrl && req.method === 'GET') return downloaded;

      switch (new URL(req.url).pathname) {
        case '/task/openapi/upload':
          expect(req.method).toBe('POST');
          return uploaded;
        case '/task/openapi/ai-app/run':
          expect(req.method).toBe('POST');
          expect(req.bodyText).toMatch(new RegExp(`\\b${webappId}\\b`));
          return submitted;
        case '/task/openapi/outputs':
          expect(req.method).toBe('POST');
          expect(req.bodyText).toMatch(new RegExp(`\\b${taskId}\\b`));
          return outputs.shift() ?? ready;
        default:
          throw new Error(`未预期的 RunningHub 请求 ${req.method} ${req.url}`);
      }
    });

    await expect(runRunningHubFlow(runRequest(), { request })).resolves.toMatchObject({
      taskId, imageBase64, mimeType: 'image/png', outputUrl,
    });

    const paths = request.mock.calls.map(([req]) => new URL(req.url).pathname);
    expect(paths).toEqual(expect.arrayContaining([
      '/task/openapi/upload',
      '/task/openapi/ai-app/run',
      '/task/openapi/outputs',
    ]));
    expect(request.mock.calls.some(([req]) => req.url === outputUrl && req.method === 'GET'))
      .toBe(true);
  });

  it('提交自动节点模板时先发现实际图片输入，再使用该节点处理图片', async () => {
    const responses = new Map([
      ['/api/webapp/apiCallDemo', json({
        code: 0,
        data: { nodeInfoList: [
          { nodeId: '8', fieldName: 'strength', fieldType: 'FLOAT' },
          { nodeId: 47, fieldName: 'source', fieldType: 'IMAGE' },
        ] },
      })],
      ['/task/openapi/upload', uploaded],
      ['/task/openapi/ai-app/run', submitted],
      ['/task/openapi/outputs', json({ code: 0, data: [{ fileUrl: outputUrl, fileType: 'png' }] })],
      ['/output.png', downloaded],
    ]);
    const request = vi.fn<HttpTransport['request']>().mockImplementation(async ({ url }) => {
      const response = responses.get(new URL(url).pathname);
      if (!response) throw new Error('未预期的 RunningHub 请求。');
      return response;
    });

    await expect(runRunningHubFlow({
      ...runRequest(),
      endpoint: { ...endpoint, customHeaders: { 'X-Workspace': 'retouching' } },
      template: { ...template, imageNodeId: 'auto' },
    }, { request })).resolves.toMatchObject({ outputUrl });

    const calls = request.mock.calls.map(([req]) => req);
    const discoveryIndex = calls.findIndex(({ url }) => new URL(url).pathname === '/api/webapp/apiCallDemo');
    const runIndex = calls.findIndex(({ url }) => new URL(url).pathname === '/task/openapi/ai-app/run');
    expect(discoveryIndex).toBeGreaterThanOrEqual(0);
    expect(runIndex).toBeGreaterThan(discoveryIndex);
    const discovery = calls[discoveryIndex];
    if (!discovery) throw new Error('未请求 RunningHub 应用输入节点。');
    expect([...new URL(discovery.url).searchParams]).toEqual([['webappId', webappId]]);
    expect(discovery).toMatchObject({
      method: 'GET',
      headers: { Authorization: 'Bearer ' + apiKey, 'X-Workspace': 'retouching' },
    });
    expect(JSON.parse(calls[runIndex]?.bodyText ?? '')).toMatchObject({
      nodeInfoList: [{ nodeId: '47', fieldName: 'source', fieldValue: 'api/main.png' }],
    });
  });

  it('云端任务失败时展示可读原因并隐藏 Key，缺少应用 ID 时不联网', async () => {
    const reason = '工作流缺少输入节点';
    const request = vi.fn<HttpTransport['request']>().mockImplementation(async (req) => {
      switch (new URL(req.url).pathname) {
        case '/task/openapi/upload':
          return uploaded;
        case '/task/openapi/ai-app/run':
          return submitted;
        case '/task/openapi/outputs':
          return json({
            code: 805,
            data: { failedReason: { exception_message: `${reason}，凭据 ${apiKey}` } },
          });
        default:
          throw new Error(`未预期的 RunningHub 请求 ${req.url}`);
      }
    });

    await expect(runRunningHubFlow({
      ...runRequest(),
      template: { ...template, webappId: '' },
    }, { request })).rejects.toThrow(/[\u4e00-\u9fff]/u);
    expect(request).not.toHaveBeenCalled();

    const result = runRunningHubFlow(runRequest(), { request });
    await expect(result).rejects.toThrow(reason);
    await expect(result).rejects.not.toThrow(apiKey);
  });

  it('轮询中取消会抛出 AbortError，并尝试取消同一云端任务', async () => {
    const controller = new AbortController();
    const request = vi.fn<HttpTransport['request']>().mockImplementation(async (req, signal) => {
      switch (new URL(req.url).pathname) {
        case '/task/openapi/upload':
          return uploaded;
        case '/task/openapi/ai-app/run':
          return submitted;
        case '/task/openapi/outputs':
          return new Promise<HttpProxyResponse>((_resolve, reject) => {
            signal?.addEventListener('abort', () => reject(signal.reason), { once: true });
          });
        case '/task/openapi/cancel':
          return json({ code: 0, msg: 'success' });
        default:
          throw new Error(`未预期的 RunningHub 请求 ${req.url}`);
      }
    });

    const result = runRunningHubFlow(runRequest(controller.signal), { request });
    const aborted = expect(result).rejects.toMatchObject({ name: 'AbortError' });

    await vi.waitFor(() => expect(request.mock.calls.some(
      ([req]) => new URL(req.url).pathname === '/task/openapi/outputs',
    )).toBe(true));
    controller.abort();
    await aborted;

    await vi.waitFor(() => {
      const cancel = request.mock.calls.find(
        ([req]) => new URL(req.url).pathname === '/task/openapi/cancel',
      )?.[0];
      expect(cancel).toMatchObject({ method: 'POST' });
      expect(cancel?.bodyText).toMatch(new RegExp(`\\b${taskId}\\b`));
    });
  });

  it('允许 HTTPS CDN 图片并拦截不安全的输出地址', () => {
    expect(validateSafeOutputUrl(outputUrl)).toBe(outputUrl);

    for (const unsafe of [
      'http://cdn.example/output.png',
      'https://localhost/output.png',
      'https://127.0.0.1/output.png',
      'https://render.local/output.png',
      'https://render.internal/output.png',
      'https://user:password@cdn.example/output.png',
    ]) {
      expect(() => validateSafeOutputUrl(unsafe), unsafe).toThrow();
    }
  });
});
