// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { create } from 'zustand';
import type { CopilotAttachment, CopilotMessage, CopilotPlanCard, EndpointProfile } from '@core/types';
import { isChatProviderProtocol } from '@core/model-registry';
import { runHostOp } from '@webview/core/host-op-queue';
import { sendCopilotChat } from '@webview/core/providers';
import { hostRpc } from '@webview/core/rpc-client';
import { useConfigStore } from './useConfigStore';
import { useWorkbenchStore } from './useWorkbenchStore';
import { appendImageToken, moveReference } from './referenceEditing';
import { createClientId, decodeReferenceFile, sanitizeErrorMessage } from './workbenchHelpers';

interface CopilotState {
  messages: CopilotMessage[];
  draftAttachments: CopilotAttachment[];
  inputText: string;
  sending: boolean;
  busyAttachment: boolean;
  setInputText(text: string): void;
  appendInputToken(token: string): void;
  reorderReferenceAttachments(fromIndex: number, toIndex: number): void;
  captureCanvasToCopilot(): Promise<void>;
  captureLayerAsRef(): Promise<void>;
  uploadFileAsRef(file: File): Promise<void>;
  removeAttachment(id: string): void;
  sendMessage(): Promise<void>;
  restoreMessageToInput(messageId: string): void;
  resendMessage(messageId: string): Promise<void>;
  abortRequest(): void;
  clearConversation(): void;
  handoffPromptFromWorkbench(promptText: string): void;
  applyPlanToWorkbench(
    planCard: CopilotPlanCard,
    messageAttachments?: ReadonlyArray<CopilotAttachment>,
    autoGenerate?: boolean,
  ): Promise<void>;
}

const DEFAULT_IMAGE_ONLY_PROMPT = '请分析当前画面与参考图，给出结构化修图建议。';
const MAX_COPILOT_TURNS = 40;
export const MAX_COPILOT_ATTACHMENTS = 10;
const sameBase64 = (a: string, b: string): boolean =>
  a.length === b.length && a.slice(0, 32) === b.slice(0, 32) && a.slice(-32) === b.slice(-32) && a === b;
let activeController: AbortController | null = null;

function activeChatEndpoint(): EndpointProfile | undefined {
  const { config } = useConfigStore.getState();
  return (
    config.endpoints.find(
      (endpoint) =>
        endpoint.id === config.activeChatEndpointId &&
        isChatProviderProtocol(endpoint.protocol),
    ) ?? config.endpoints.find((endpoint) => isChatProviderProtocol(endpoint.protocol))
  );
}

function trimConversation(messages: CopilotMessage[]): CopilotMessage[] {
  let turns = 0;
  let start = 0;
  for (let index = messages.length - 1; index >= 0; index--) {
    if (messages[index]?.role !== 'user') continue;
    if (++turns > MAX_COPILOT_TURNS) return messages.slice(start);
    start = index;
  }
  return messages;
}

function reuseAttachmentImage(state: CopilotState, attachment: CopilotAttachment): CopilotAttachment {
  const existing = [...state.draftAttachments, ...state.messages.flatMap((message) => message.attachments ?? [])];
  const capture = attachment.capture;
  const matchingCapture = capture && existing.find(({ capture: previous }) =>
    previous && previous.documentId === capture.documentId && previous.capturedAt === capture.capturedAt &&
    previous.capturedWidth === capture.capturedWidth && previous.capturedHeight === capture.capturedHeight &&
    sameBase64(previous.imageBase64, capture.imageBase64),
  )?.capture;
  const base64 = attachment.imageBase64;
  const matchingImage = existing.find(({ imageBase64 }) => sameBase64(imageBase64, base64));
  const sharedImage = matchingCapture?.imageBase64 ?? matchingImage?.imageBase64;
  if (!sharedImage) return attachment;
  return {
    ...attachment, imageBase64: sharedImage, capture: matchingCapture ?? capture,
    previewBase64: attachment.previewBase64 === base64 ? sharedImage : attachment.previewBase64,
  };
}

export const useCopilotStore = create<CopilotState>((set, get) => {
  const log = (level: 'info' | 'success' | 'warn' | 'error', message: string): void => {
    useWorkbenchStore.getState().addLog(level, message);
  };

  const canAddReference = (): boolean => {
    if (get().draftAttachments.length < MAX_COPILOT_ATTACHMENTS) return true;
    log('warn', `AI 副驾驶最多添加 ${MAX_COPILOT_ATTACHMENTS} 张图片（含主图）。`);
    return false;
  };

  const runAttachment = async (work: () => Promise<void>): Promise<void> => {
    if (get().busyAttachment) {
      log('warn', '请等待当前附件操作完成。');
      return;
    }
    set({ busyAttachment: true });
    try {
      await work();
    } catch (error: unknown) {
      log('error', `添加附件失败：${sanitizeErrorMessage(error)}`);
    } finally {
      set({ busyAttachment: false });
    }
  };

  const validatedChatEndpoint = (): EndpointProfile | undefined => {
    const endpoint = activeChatEndpoint();
    if (!endpoint) {
      log('warn', '请先在设置中配置 AI 副驾驶对话线路。');
      return undefined;
    }
    if (!endpoint.apiKey.trim()) {
      useWorkbenchStore.getState().setSettingsOpen(true);
      log('warn', '当前对话线路尚未配置 API Key，已打开设置抽屉。');
      return undefined;
    }
    return endpoint;
  };

  const dispatchChat = async (
    endpoint: EndpointProfile,
    userMessage: CopilotMessage,
    priorMessages: CopilotMessage[],
    messages: CopilotMessage[],
    clearInput = false,
  ): Promise<void> => {
    const controller = new AbortController();
    activeController = controller;
    set({ messages: trimConversation(messages), sending: true, ...(clearInput ? { inputText: '' } : {}) });
    log('info', `[AI对话] 开始 · ${endpoint.name}/${endpoint.modelId}`);

    try {
      const result = await sendCopilotChat({
        endpoint,
        history: priorMessages,
        userText: userMessage.text,
        attachments: userMessage.attachments ?? [],
        signal: controller.signal,
      });
      if (activeController !== controller || controller.signal.aborted) return;
      const assistant: CopilotMessage = {
        id: createClientId(),
        role: 'assistant',
        text: result.text,
        planCard: result.planCard ?? undefined,
        durationMs: result.durationMs,
        modelLabel: endpoint.modelId,
        createdAt: Date.now(),
      };
      set((current) => ({ messages: [...current.messages, assistant] }));
      log('success', `[AI对话] 完成 · ${endpoint.name}/${endpoint.modelId} · 耗时 ${(result.durationMs / 1000).toFixed(1)}s`);
    } catch (error: unknown) {
      if (controller.signal.aborted) {
        log('warn', `[AI对话] 已取消 · ${endpoint.name}/${endpoint.modelId}`);
      } else if (activeController === controller) {
        const safeMessage = sanitizeErrorMessage(error, endpoint.apiKey);
        const errorReply: CopilotMessage = {
          id: createClientId(),
          role: 'assistant',
          text: '本次请求未完成，请检查对话线路配置或网络后重试。',
          error: safeMessage,
          modelLabel: endpoint.modelId,
          createdAt: Date.now(),
        };
        set((current) => ({ messages: [...current.messages, errorReply] }));
        log('error', `[AI对话] 失败 · ${endpoint.name}/${endpoint.modelId} · ${safeMessage}`);
      }
    } finally {
      if (activeController === controller) {
        activeController = null;
        set({ sending: false });
      }
    }
  };

  return {
    messages: [], draftAttachments: [], inputText: '', sending: false, busyAttachment: false,

    setInputText: (inputText) => set({ inputText }),
    appendInputToken: (token) => set((state) => ({ inputText: appendImageToken(state.inputText, token) })),
    reorderReferenceAttachments: (from, to) => set((state) => {
      const references = state.draftAttachments.filter((item) => item.kind === 'reference');
      const reordered = moveReference(references, from, to);
      if (reordered === references) return state;
      return {
        draftAttachments: [
          ...state.draftAttachments.filter((item) => item.kind === 'canvas'),
          ...reordered,
        ],
      };
    }),
    async captureCanvasToCopilot() {
      await runAttachment(async () => {
        const { paddingRatio } = useConfigStore.getState().config;
        const capture = await runHostOp(async () => {
          const docSummary = await hostRpc.getDocumentSummary();
          return hostRpc.captureImage(docSummary?.hasSelection ? 'selection_padded' : 'full_canvas', paddingRatio);
        });
        const attachment: CopilotAttachment = {
          id: createClientId(),
          kind: 'canvas',
          label: capture.documentName,
          imageBase64: capture.imageBase64,
          previewBase64: capture.previewBase64 ?? capture.imageBase64,
          mimeType: capture.mimeType,
          width: capture.capturedWidth,
          height: capture.capturedHeight,
          capture,
        };
        set((state) => ({
          draftAttachments: [
            reuseAttachmentImage(state, attachment),
            ...state.draftAttachments.filter((item) => item.kind === 'reference').slice(0, MAX_COPILOT_ATTACHMENTS - 1),
          ],
        }));
        log('success', `副驾驶已抓取画布：${capture.capturedWidth}×${capture.capturedHeight} px。`);
      });
    },
    async captureLayerAsRef() {
      if (!canAddReference()) return;
      await runAttachment(async () => {
        const layer = await runHostOp(() => hostRpc.captureActiveLayerAsReference());
        if (!canAddReference()) return;
        const attachment: CopilotAttachment = {
          id: createClientId(),
          kind: 'reference',
          label: layer.layerName,
          imageBase64: layer.imageBase64,
          previewBase64: layer.previewBase64,
          mimeType: 'image/png',
          width: layer.width,
          height: layer.height,
        };
        set((state) => ({ draftAttachments: [...state.draftAttachments, reuseAttachmentImage(state, attachment)] }));
        log('success', `副驾驶已添加参考选区：${layer.layerName}。`);
      });
    },
    async uploadFileAsRef(file) {
      if (!canAddReference()) return;
      await runAttachment(async () => {
        const slot = await decodeReferenceFile(file);
        if (!canAddReference()) return;
        const attachment: CopilotAttachment = { ...slot, kind: 'reference' };
        set((state) => ({ draftAttachments: [...state.draftAttachments, reuseAttachmentImage(state, attachment)] }));
        log('success', `副驾驶已添加参考图：${slot.label}。`);
      });
    },
    removeAttachment: (id) => set((state) => ({
      draftAttachments: state.draftAttachments.filter((item) => item.id !== id),
    })),
    async sendMessage() {
      const state = get();
      const rawText = state.inputText.trim();
      if (state.sending || (!rawText && state.draftAttachments.length === 0)) return;

      const endpoint = validatedChatEndpoint();
      if (!endpoint) return;

      const userMessage: CopilotMessage = {
        id: createClientId(),
        role: 'user',
        text: rawText || DEFAULT_IMAGE_ONLY_PROMPT,
        attachments: state.draftAttachments.slice(),
        createdAt: Date.now(),
      };
      await dispatchChat(endpoint, userMessage, state.messages.slice(), [...state.messages, userMessage], true);
    },
    restoreMessageToInput(messageId) {
      const message = get().messages.find((item) => item.role === 'user' && item.id === messageId);
      if (!message) return;
      set({
        inputText: message.text,
        ...(message.attachments?.length ? { draftAttachments: message.attachments.slice() } : {}),
      });
    },
    async resendMessage(messageId) {
      const state = get();
      if (state.sending) return;

      const index = state.messages.findIndex((item) => item.role === 'user' && item.id === messageId);
      const message = state.messages[index];
      if (!message) return;

      const endpoint = validatedChatEndpoint();
      if (!endpoint) return;

      const following = state.messages[index + 1];
      if (index === state.messages.length - 2 && following?.role === 'assistant' && following.error) {
        await dispatchChat(endpoint, message, state.messages.slice(0, index), state.messages.slice(0, -1));
        return;
      }

      const userMessage: CopilotMessage = {
        ...message,
        id: createClientId(),
        attachments: message.attachments?.slice(),
        createdAt: Date.now(),
      };
      await dispatchChat(endpoint, userMessage, state.messages.slice(), [...state.messages, userMessage]);
    },
    abortRequest() {
      const controller = activeController;
      activeController = null;
      if (controller) {
        controller.abort();
        log('info', '已请求中断 AI 副驾驶对话。');
      }
      set({ sending: false });
    },

    clearConversation() {
      get().abortRequest();
      set({ messages: [], draftAttachments: [], inputText: '' });
    },

    handoffPromptFromWorkbench(promptText) {
      const trimmed = promptText.trim();
      if (!trimmed) return;
      set({ inputText: `请帮我优化修改以下修图提示词（保留核心意图并给出可直接用于生图的方案卡片）：\n${trimmed}` });
      useWorkbenchStore.getState().setActiveTab('copilot');
      log('info', '已将当前提示词送入对话输入框。');
    },

    async applyPlanToWorkbench(planCard, messageAttachments, autoGenerate) {
      const state = get();
      const sources: ReadonlyArray<ReadonlyArray<CopilotAttachment>> = [
        messageAttachments ?? [],
        state.draftAttachments,
        ...state.messages.slice().reverse().map((message) => message.attachments ?? []),
      ];
      const canvas = sources.flat().find((item) => item.kind === 'canvas' && item.capture);
      const referenceSource = sources.find((source) => source.some((item) => item.kind === 'reference'));
      await useWorkbenchStore.getState().applyFromCopilot({
        prompt: planCard.prompt,
        capture: canvas?.capture,
        referenceAttachments: referenceSource?.filter((item) => item.kind === 'reference'),
        recommendedMode: planCard.recommendedMode, recommendedProtocol: planCard.recommendedProtocol,
        enableColorFix: planCard.enableColorFix, preserveHighFreqTexture: planCard.preserveHighFreqTexture,
        autoGenerate,
      });
    },
  };
});
