// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { useEffect, useRef, useState } from 'react';
import { useWorkbenchStore } from '@webview/store/useWorkbenchStore';
import { SettingsDrawer } from './SettingsDrawer';
import { CompareModal } from './components/CompareModal';
import { LogConsole } from './components/LogConsole';
import { TopBar } from './components/TopBar';
import { ToolsTab } from './tabs/ToolsTab';
import { CopilotChat } from './tabs/CopilotChat';
import { EditWorkbench } from './tabs/EditWorkbench';

export type AppProps = Readonly<Record<string, never>>;

export function App(_props: AppProps) {
  const init = useWorkbenchStore((state) => state.init);
  const activeTab = useWorkbenchStore((state) => state.activeTab);
  const initialized = useRef(false);
  const [logOpen, setLogOpen] = useState(false);

  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;
    void init();
  }, [init]);

  return (
    <div className="flex h-screen min-w-0 max-w-full flex-col overflow-x-hidden bg-surface-0 text-ink-primary">
      <TopBar onOpenLogs={() => setLogOpen(true)} />
      <main
        className={
          activeTab === 'copilot'
            ? 'flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden p-2'
            : 'min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto p-2'
        }
      >
        {activeTab === 'workbench' && <EditWorkbench />}
        {activeTab === 'copilot' && <CopilotChat />}
        {activeTab === 'cloudflows' && <ToolsTab />}
      </main>
      <SettingsDrawer />
      <CompareModal />
      <LogConsole open={logOpen} onClose={() => setLogOpen(false)} />
    </div>
  );
}

export default App;
