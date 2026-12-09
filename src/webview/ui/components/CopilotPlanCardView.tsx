// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { getModelCapability } from '@core/model-registry';
import type { CaptureMode, CopilotPlanCard } from '@core/types';

export interface CopilotPlanCardViewProps {
  readonly planCard: CopilotPlanCard;
  readonly onApplyToWorkbench: () => void;
  readonly onDirectGenerate: () => void;
}

const modeLabels: Readonly<Record<CaptureMode, string>> = {
  selection_padded: '选区外扩',
  full_canvas: '整图',
  active_layer: '当前图层',
};

export function CopilotPlanCardView({
  planCard,
  onApplyToWorkbench,
  onDirectGenerate,
}: CopilotPlanCardViewProps) {
  const badgeClass =
    'rounded-[2px] border border-line-subtle bg-surface-2 px-1.5 py-0.5 text-[10px] text-ink-secondary';

  return (
    <section className="ty-panel-card min-w-0 space-y-2 p-2.5">
      <h3 className="break-words text-xs font-semibold text-ink-primary">{planCard.title}</h3>
      {planCard.summary && (
        <p className="whitespace-pre-wrap break-words text-[11px] leading-relaxed text-ink-secondary">
          {planCard.summary}
        </p>
      )}

      <div className="flex flex-wrap gap-1">
        {planCard.recommendedMode && (
          <span className={badgeClass}>{modeLabels[planCard.recommendedMode]}</span>
        )}
        {planCard.recommendedProtocol && (
          <span className={badgeClass}>
            建议: {getModelCapability(planCard.recommendedProtocol).shortTag}
          </span>
        )}
        {planCard.enableColorFix && (
          <span className="rounded-[2px] border border-line-subtle bg-surface-2 px-1.5 py-0.5 text-[10px] text-[#4ea86d]">
            ColorFix
          </span>
        )}
        {planCard.preserveHighFreqTexture && <span className={badgeClass}>高频保留</span>}
      </div>

      <div className="min-w-0 rounded-[2px] border border-line-subtle bg-surface-0 p-2 font-mono text-[11px] leading-relaxed text-ink-primary">
        <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
          {planCard.prompt}
        </p>
      </div>

      {planCard.keepItems.length > 0 && (
        <div className="flex min-w-0 flex-wrap items-center gap-1">
          {planCard.keepItems.map((item, index) => (
            <span
              key={`${index}-${item}`}
              className="max-w-full break-words rounded-full bg-surface-2 px-1.5 py-0.5 text-[10px] text-ink-secondary [overflow-wrap:anywhere]"
            >
              {item}
            </span>
          ))}
        </div>
      )}

      <div className="grid grid-cols-2 gap-1.5 pt-0.5">
        <button
          type="button"
          onClick={onApplyToWorkbench}
          className="min-w-0 rounded-[2px] bg-ink-primary px-1.5 py-2 text-[11px] font-semibold text-surface-0 hover:opacity-90"
        >
          一键填入修图台
        </button>
        <button
          type="button"
          onClick={onDirectGenerate}
          className="min-w-0 rounded-[2px] border border-line-strong bg-surface-3 px-1.5 py-2 text-[11px] font-medium text-ink-primary hover:bg-surface-2"
        >
          直接生图
        </button>
      </div>
    </section>
  );
}
