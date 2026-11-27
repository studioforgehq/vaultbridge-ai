export const HANDOFF_PREFIX = 'vaultbridge.handoff.';
export const HANDOFF_TTL = 120000;
export interface Handoff {
  id: string;
  windowId: number;
  tabId: number;
  selectedAt: number;
  originalLength: number;
  oversized: boolean;
  text?: string;
  claimedBy?: string;
}
export function createHandoff(text: string, windowId: number, tabId: number): Handoff {
  return {
    id: crypto.randomUUID(),
    windowId,
    tabId,
    selectedAt: Date.now(),
    originalLength: text.length,
    oversized: text.length > 100000,
    ...(text.length <= 100000 ? { text } : {}),
  };
}
export function isHandoff(value: unknown): value is Handoff {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.id === 'string' &&
    typeof v.windowId === 'number' &&
    typeof v.tabId === 'number' &&
    typeof v.selectedAt === 'number' &&
    typeof v.originalLength === 'number' &&
    typeof v.oversized === 'boolean' &&
    (v.oversized || typeof v.text === 'string')
  );
}
