import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  createHandoff,
  HANDOFF_PREFIX,
  HANDOFF_TTL,
  type Handoff,
} from '../apps/extension/src/handoff';
type Message = { type: string; id?: string; windowId: number; consumer: string };
let clicked: (
  info: { menuItemId: string; selectionText: string },
  tab: { id: number; windowId: number },
) => void;
let alarm: (alarm: { name: string }) => void;
let message: (
  m: unknown,
  sender: { id: string; url: string },
  reply: (value: unknown) => void,
) => boolean | undefined;
let stored: Record<string, unknown>;
const open = vi.fn();
const setAlarm = vi.fn();
const send = vi.fn();
const badge = vi.fn();
async function request(m: Message): Promise<unknown> {
  return new Promise((reply) =>
    message(m, { id: 'extension', url: 'chrome-extension://extension/sidepanel.html' }, reply),
  );
}
async function capture(text: string, windowId = 1, tabId = 10): Promise<Handoff> {
  clicked(
    { menuItemId: 'vaultbridge-analyze-selection', selectionText: text },
    { id: tabId, windowId },
  );
  // A claim is queued behind the capture's storage write.
  return (await request({
    type: 'vaultbridge-claim',
    windowId,
    consumer: `panel-${windowId}`,
  })) as Handoff;
}
beforeEach(async () => {
  vi.resetModules();
  stored = {};
  open.mockReset().mockResolvedValue(undefined);
  setAlarm.mockReset().mockResolvedValue(undefined);
  send.mockReset().mockResolvedValue(undefined);
  badge.mockReset();
  vi.stubGlobal('chrome', {
    runtime: {
      id: 'extension',
      getURL: (path: string) => `chrome-extension://extension/${path}`,
      onInstalled: { addListener: vi.fn() },
      onMessage: {
        addListener: (cb: typeof message) => {
          message = cb;
        },
      },
      sendMessage: send,
    },
    contextMenus: {
      onClicked: {
        addListener: (cb: typeof clicked) => {
          clicked = cb;
        },
      },
    },
    sidePanel: { open },
    alarms: {
      create: setAlarm,
      clear: vi.fn().mockResolvedValue(true),
      onAlarm: {
        addListener: (cb: typeof alarm) => {
          alarm = cb;
        },
      },
    },
    storage: {
      session: {
        get: async () => structuredClone(stored),
        set: async (values: Record<string, unknown>) => {
          Object.assign(stored, structuredClone(values));
        },
        remove: async (key: string) => {
          delete stored[key];
        },
      },
    },
    action: { setBadgeText: badge, setTitle: vi.fn().mockResolvedValue(undefined) },
  });
  await import('../apps/extension/src/background');
});
describe('F16–F18 MV3 worker-owned selection handoffs', () => {
  it('F16 schedules durable two-minute deletion before raw storage', async () => {
    const handoff = await capture('Private selection');
    expect(setAlarm).toHaveBeenCalledWith(HANDOFF_PREFIX + handoff.id, {
      when: handoff.selectedAt + HANDOFF_TTL,
    });
    expect(stored[HANDOFF_PREFIX + handoff.id]).toBeDefined();
    alarm({ name: HANDOFF_PREFIX + handoff.id });
    await request({ type: 'vaultbridge-claim', windowId: 1, consumer: 'panel-1' });
    expect(stored).toEqual({});
  });
  it('F16 erases expired unconsumed raw data after worker suspension/restart', async () => {
    const handoff = await capture('Private selection');
    vi.resetModules();
    await import('../apps/extension/src/background');
    alarm({ name: HANDOFF_PREFIX + handoff.id });
    await request({ type: 'vaultbridge-claim', windowId: 1, consumer: 'panel-1' });
    expect(stored).toEqual({});
  });
  it('F16 rejects expired claims even before delayed alarm delivery', async () => {
    const old = { ...createHandoff('Expired secret', 1, 10), selectedAt: Date.now() - HANDOFF_TTL };
    stored[HANDOFF_PREFIX + old.id] = old;
    expect(
      await request({ type: 'vaultbridge-claim', id: old.id, windowId: 1, consumer: 'panel' }),
    ).toBeNull();
    expect(stored).toEqual({});
  });
  it('F17 rejects oversized content without silently retaining a truncated contract', async () => {
    const handoff = await capture('x'.repeat(100001));
    expect(handoff).toMatchObject({ oversized: true, originalLength: 100001 });
    expect(handoff).not.toHaveProperty('text');
    expect(JSON.stringify(stored)).not.toContain('xxx');
  });
  it('F17 accepts an entire contract at the exact boundary', async () => {
    const handoff = await capture('x'.repeat(100000));
    expect(handoff.oversized).toBe(false);
    expect(handoff.text).toHaveLength(100000);
  });
  it('F18 keeps concurrent windows isolated and acknowledgement A cannot delete B', async () => {
    const a = await capture('Selection A', 1);
    const b = await capture('Selection B', 2, 20);
    expect(a.id).not.toBe(b.id);
    expect(
      await request({ type: 'vaultbridge-claim', id: b.id, windowId: 1, consumer: 'panel-1' }),
    ).toBeNull();
    await request({ type: 'vaultbridge-ack', id: a.id, windowId: 1, consumer: 'panel-1' });
    expect(stored[HANDOFF_PREFIX + a.id]).toBeUndefined();
    expect(stored[HANDOFF_PREFIX + b.id]).toMatchObject({ text: 'Selection B' });
  });
  it('F18 serializes claims so two panels cannot consume the same raw selection', async () => {
    const a = await capture('Selection A');
    const [first, second] = await Promise.all([
      request({ type: 'vaultbridge-claim', id: a.id, windowId: 1, consumer: 'other-panel' }),
      request({ type: 'vaultbridge-ack', id: a.id, windowId: 1, consumer: 'other-panel' }),
    ]);
    expect(first).toBeNull();
    expect(second).toBeNull();
    expect(stored[HANDOFF_PREFIX + a.id]).toBeDefined();
  });
  it('F18 preserves rapid A/B selections in the same window', async () => {
    const a = await capture('Selection A');
    clicked(
      { menuItemId: 'vaultbridge-analyze-selection', selectionText: 'Selection B' },
      { id: 11, windowId: 1 },
    );
    await request({ type: 'vaultbridge-ack', id: a.id, windowId: 1, consumer: 'panel-1' });
    const b = await request({ type: 'vaultbridge-claim', windowId: 1, consumer: 'panel-1' });
    expect(b).toMatchObject({ text: 'Selection B', tabId: 11 });
  });
  it('F16 cleans up failed panel openings and reports an actionable toolbar error', async () => {
    open.mockRejectedValue(new Error('Panel blocked'));
    clicked(
      { menuItemId: 'vaultbridge-analyze-selection', selectionText: 'Private raw' },
      { id: 1, windowId: 1 },
    );
    await vi.waitFor(() => expect(badge).toHaveBeenCalledWith({ text: '!' }));
    expect(stored).toEqual({});
  });
  it('G6 declares crisp PNG icons and alarm permission in the shipping manifest', () => {
    const manifest = JSON.parse(readFileSync('apps/extension/public/manifest.json', 'utf8'));
    expect(manifest.permissions).toContain('alarms');
    for (const size of [16, 48, 128]) {
      const filename = `icon${size}.png`;
      const bytes = readFileSync(`apps/extension/public/${filename}`);
      expect(bytes.subarray(1, 4).toString()).toBe('PNG');
      expect(bytes.readUInt32BE(16)).toBe(size);
      expect(bytes.readUInt32BE(20)).toBe(size);
      expect(manifest.icons[size]).toBe(filename);
      expect(manifest.action.default_icon[size]).toBe(filename);
    }
  });
});
