import { describe, expect, it, vi } from 'vitest';
import { Buffer } from 'node:buffer';
import { arrayBufferToBase64, base64ToUint8Array } from '../src/core/base64';
import type { CopilotAttachment } from '../src/core/copilot-types';
import type {
  CapturePayload,
  EndpointProfile,
  HttpProxyResponse,
  ImageEditRequest,
} from '../src/core/types';
import { executeImageEdit } from '../src/webview/core/providers';
import type { HttpTransport } from '../src/webview/core/providers/base';
import { sendCopilotChat } from '../src/webview/core/providers/chat-copilot';

const KiB = 1024;
const MiB = 1024 * KiB;
const resultImage = 'iVBORw0KGgo=';
const prompt = '保留主体，把背景改成浅蓝色';

function binary(size: number, middle = 131): ArrayBuffer {
  const buffer = new ArrayBuffer(size);
  const bytes = new Uint8Array(buffer);
  bytes[0] = 17;
  bytes[Math.floor(size / 2)] = middle;
  bytes[size - 1] = 253;
  return buffer;
}

function json(body: unknown): HttpProxyResponse {
  return {
    ok: true,
    status: 200,
    contentType: 'application/json',
    bodyText: JSON.stringify(body),
  };
}

function endpoint(protocol: EndpointProfile['protocol'], baseUrl: string): EndpointProfile {
  return {
    id: protocol,
    name: protocol,
    protocol,
    baseUrl,
    modelId: 'test-model',
    apiKey: 'test-key',
  };
}

const geminiImage = {
  candidates: [{
    content: { parts: [{ inlineData: { mimeType: 'image/png', data: resultImage } }] },
  }],
};
const base64Image = { data: [{ b64_json: resultImage }] };
const plan = `可以这样编辑。\n\n\`\`\`json\n${JSON.stringify({ prompt })}\n\`\`\``;

describe('大图编解码与 AI 请求', () => {
  it.each([0, 1, 2, 3, 12287, 12288, 12289, 12290, 24577])(
    '正确处理长度为 %i 的非对齐子视图和无填充数据',
    (length) => {
      const backing = Uint8Array.from({ length: length + 5 }, (_, index) => (index * 97) & 255);
      const input = backing.subarray(1, 1 + length);
      const encoded = Buffer.from(input).toString('base64');
      expect(arrayBufferToBase64(input)).toBe(encoded);
      expect(base64ToUint8Array(encoded)).toEqual(input);
      expect(base64ToUint8Array(encoded.replace(/=+$/, ''))).toEqual(input);
    },
  );

  it('接受带空白的数据 URL，并拒绝损坏的图像数据', () => {
    expect(base64ToUint8Array('data:image/png;base64, /w\r\n== ')).toEqual(Uint8Array.of(255));
    for (const invalid of ['A', 'AA=', 'A=AA', 'AA==AAAA', 'AA?=', 'AA你=']) {
      expect(() => base64ToUint8Array(invalid)).toThrow();
    }
  });

  it('往返编解码 4 MiB 并保留首、中、尾字节', () => {
    const buffer = binary(4 * MiB);
    const input = new Uint8Array(buffer);
    const output = base64ToUint8Array(arrayBufferToBase64(buffer));

    expect(output.byteLength).toBe(input.byteLength);
    for (const index of [0, input.length / 2, input.length - 1]) {
      expect(output[index]).toBe(input[index]);
    }
  });

  it.each([
    { profile: endpoint('openai-image', 'https://relay.example/v1'), body: base64Image },
    { profile: endpoint('gemini-image', 'https://relay.example/v1beta'), body: geminiImage },
    { profile: endpoint('seedream', 'https://relay.example/api/v3'), body: base64Image },
  ])('$profile.protocol 处理大尺寸主图、参考图和蒙版', async ({ profile, body }) => {
    const baseImage: CapturePayload = {
      documentId: 1,
      documentName: '大尺寸选区',
      documentWidth: 1536,
      documentHeight: 1536,
      bitsPerChannel: 8,
      colorProfileName: 'sRGB IEC61966-2.1',
      mode: 'selection_padded',
      paddedBounds: { left: 256, top: 256, right: 1280, bottom: 1280 },
      paddingRatio: 0.22,
      capturedWidth: 1024,
      capturedHeight: 1024,
      imageBase64: arrayBufferToBase64(binary(3 * MiB)),
      maskBase64: arrayBufferToBase64(binary(512 * KiB, 127)),
      mimeType: 'image/png',
      capturedAt: 1,
    };
    const edit: ImageEditRequest = {
      endpoint: profile,
      prompt,
      baseImage,
      referenceImages: [{
        base64: arrayBufferToBase64(binary(512 * KiB, 191)),
        mimeType: 'image/png',
      }],
      aspectRatio: '1:1',
      resolutionTier: '1K',
    };
    const request = vi.fn<HttpTransport['request']>().mockResolvedValue(json(body));

    await expect(executeImageEdit(edit, { request })).resolves.toMatchObject({
      imageBase64: resultImage,
    });
    expect(request).toHaveBeenCalled();
  });

  it.each([
    {
      profile: endpoint('openai-chat', 'https://relay.example/v1'),
      body: { choices: [{ message: { content: plan } }] },
    },
    {
      profile: endpoint('gemini-chat', 'https://relay.example/v1beta'),
      body: { candidates: [{ content: { parts: [{ text: plan }] } }] },
    },
  ])('$profile.protocol 发送 3 MiB 视觉附件并返回方案卡', async ({ profile, body }) => {
    const attachment: CopilotAttachment = {
      id: 'large-canvas',
      kind: 'canvas',
      label: '大尺寸画布',
      imageBase64: arrayBufferToBase64(binary(3 * MiB)),
      previewBase64: resultImage,
      mimeType: 'image/png',
      width: 1024,
      height: 1024,
    };
    const request = vi.fn<HttpTransport['request']>().mockResolvedValue(json(body));

    await expect(sendCopilotChat({
      endpoint: profile,
      history: [],
      userText: '给这张图写一个编辑方案',
      attachments: [attachment],
    }, { request })).resolves.toMatchObject({ planCard: { prompt } });

    const outbound = request.mock.calls.find(([req]) => req.method === 'POST')?.[0];
    expect(outbound?.bodyText?.includes(attachment.imageBase64)).toBe(true);
  });
});
