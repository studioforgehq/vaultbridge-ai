import { createHandoff, HANDOFF_PREFIX, HANDOFF_TTL, isHandoff } from './handoff';
const MENU = 'vaultbridge-analyze-selection';
// Worker owns claims and acknowledgements; serialize mutations across async storage calls.
let pending: Promise<unknown> = Promise.resolve();
function serial<T>(task: () => Promise<T>): Promise<T> {
  const next = pending.then(task);
  pending = next.catch(() => {});
  return next;
}
async function erase(id: string) {
  await chrome.storage.session.remove(HANDOFF_PREFIX + id);
  await chrome.alarms.clear(HANDOFF_PREFIX + id);
}
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() =>
    chrome.contextMenus.create({
      id: MENU,
      title: 'Analyze in VaultBridge Side Panel',
      contexts: ['selection'],
    }),
  );
  void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
});
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name.startsWith(HANDOFF_PREFIX))
    void serial(() => erase(alarm.name.slice(HANDOFF_PREFIX.length)));
});
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (
    info.menuItemId !== MENU ||
    !info.selectionText ||
    tab?.id === undefined ||
    tab.windowId === undefined
  )
    return;
  const handoff = createHandoff(info.selectionText, tab.windowId, tab.id);
  // Preserve the user gesture: open before the first await.
  const opened = chrome.sidePanel.open({ windowId: tab.windowId });
  const saved = serial(async () => {
    await chrome.alarms.create(HANDOFF_PREFIX + handoff.id, {
      when: handoff.selectedAt + HANDOFF_TTL,
    });
    await chrome.storage.session.set({ [HANDOFF_PREFIX + handoff.id]: handoff });
  });
  void Promise.all([opened, saved])
    .then(() => {
      void chrome.runtime
        .sendMessage({ type: 'vaultbridge-selection', id: handoff.id, windowId: handoff.windowId })
        .catch(() => {});
    })
    .catch(async () => {
      await saved.catch(() => {});
      await serial(() => erase(handoff.id));
      await chrome.action.setBadgeText({ text: '!' });
      await chrome.action.setTitle({
        title: 'Selection handoff failed. Reopen VaultBridge and select the text again.',
      });
    });
});
chrome.runtime.onMessage.addListener((message: unknown, sender, reply) => {
  if (
    !message ||
    typeof message !== 'object' ||
    sender.id !== chrome.runtime.id ||
    !sender.url?.startsWith(chrome.runtime.getURL('sidepanel.html'))
  )
    return;
  const m = message as Record<string, unknown>;
  if (
    !['vaultbridge-claim', 'vaultbridge-ack'].includes(String(m.type)) ||
    typeof m.windowId !== 'number' ||
    typeof m.consumer !== 'string' ||
    (m.id !== undefined && typeof m.id !== 'string')
  )
    return;
  const consumer = m.consumer;
  void serial(async () => {
    const records = await chrome.storage.session.get(null);
    const handoffs = Object.entries(records)
      .filter(([key, value]) => key.startsWith(HANDOFF_PREFIX) && isHandoff(value))
      .map(([, value]) => value)
      .filter(isHandoff)
      .sort((a, b) => a.selectedAt - b.selectedAt);
    for (const h of handoffs) {
      if (Date.now() - h.selectedAt >= HANDOFF_TTL) {
        await erase(h.id);
        continue;
      }
      if (h.windowId !== m.windowId || (m.id && h.id !== m.id)) continue;
      if (m.type === 'vaultbridge-ack') {
        if (h.claimedBy === m.consumer) {
          await erase(h.id);
          return { acknowledged: true };
        }
      } else if (!h.claimedBy || h.claimedBy === m.consumer) {
        h.claimedBy = consumer;
        await chrome.storage.session.set({ [HANDOFF_PREFIX + h.id]: h });
        return h;
      }
    }
    return null;
  })
    .then(reply)
    .catch(() => reply({ error: 'Selection unavailable. Select the text again.' }));
  return true;
});
