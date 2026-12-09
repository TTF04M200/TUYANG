import { useWorkbenchStore } from '@webview/store/useWorkbenchStore';
import { CandidateStream } from '../components/CandidateStream';
import { ModelActionCard } from '../components/ModelActionCard';
import { PromptPresetCard } from '../components/PromptPresetCard';

export type EditWorkbenchProps = Readonly<Record<string, never>>;

export function EditWorkbench(_props: EditWorkbenchProps) {
  const statusMessage = useWorkbenchStore((state) => state.statusMessage);
  return (
    <div className="min-w-0 space-y-2">
      {statusMessage && (
        <p role="status" className="ty-panel-card break-words p-2 text-xs text-ink-secondary">{statusMessage}</p>
      )}
      <ModelActionCard />
      <PromptPresetCard />
      <CandidateStream />
    </div>
  );
}
