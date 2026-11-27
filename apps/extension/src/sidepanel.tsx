import { useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import App from '../../web/src/App';
import { isHandoff } from './handoff';
import '../../web/src/styles.css';

function SidePanel() {
  useEffect(() => {
    let alive = true;
    const consumer = crypto.randomUUID();
    const seen = new Set<string>();
    const receive = async (id?: string) => {
      const current = await chrome.windows.getCurrent();
      if (!alive || current.id === undefined) return;
      const selection: unknown = await chrome.runtime.sendMessage({
        type: 'vaultbridge-claim',
        id,
        windowId: current.id,
        consumer,
      });
      if (
        !alive ||
        !isHandoff(selection) ||
        selection.windowId !== current.id ||
        seen.has(selection.id)
      )
        return;
      seen.add(selection.id);
      window.dispatchEvent(
        new CustomEvent('vaultbridge-selection', {
          detail: selection.oversized
            ? { oversized: true, originalLength: selection.originalLength }
            : selection.text,
        }),
      );
      await chrome.runtime.sendMessage({
        type: 'vaultbridge-ack',
        id: selection.id,
        windowId: current.id,
        consumer,
      });
    };
    const listener = (message: unknown) => {
      if (
        message &&
        typeof message === 'object' &&
        'type' in message &&
        message.type === 'vaultbridge-selection' &&
        'id' in message &&
        typeof message.id === 'string'
      )
        void receive(message.id).catch(() => {});
    };
    chrome.runtime.onMessage.addListener(listener);
    void receive().catch(() => {});
    return () => {
      alive = false;
      chrome.runtime.onMessage.removeListener(listener);
    };
  }, []);
  return <App extension />;
}
createRoot(document.getElementById('root')!).render(<SidePanel />);
