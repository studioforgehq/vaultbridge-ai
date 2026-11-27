import { initializeApp, deleteApp } from 'firebase/app';
import { getAI, GoogleAIBackend } from 'firebase/ai';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import type { FirebaseRuntime } from '../apps/web/src/lib/firebase';
import { DEFAULT_POLICY } from '../packages/core/src/routingPolicy';
import { beforeEach, afterEach, describe, it, expect, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
const ui = vi.hoisted(() => ({
  persist: vi.fn(),
  nano: vi.fn(),
  prepare: vi.fn(),
  analyze: vi.fn(),
  runtime: null as FirebaseRuntime | null,
}));
beforeEach(() => {
  ui.runtime = null;
  ui.persist.mockResolvedValue('Metadata synced');
  ui.nano.mockResolvedValue('unsupported');
});
afterEach(() => vi.useRealTimers());
vi.mock('../apps/web/src/lib/hybridEngine', async (importOriginal) => {
  const original = await importOriginal<typeof import('../apps/web/src/lib/hybridEngine')>();
  ui.analyze.mockImplementation(original.analyze);
  return {
    ...original,
    analyze: ui.analyze,
    nanoAvailability: ui.nano,
    prepareOnDeviceModel: ui.prepare,
  };
});
vi.mock('../apps/web/src/lib/firebase', async (importOriginal) => {
  const original = await importOriginal<typeof import('../apps/web/src/lib/firebase')>();
  return {
    ...original,
    getRuntime: () => ui.runtime,
    persistAudit: ui.persist,
    loadPolicy: async () => ({ ...DEFAULT_POLICY }),
  };
});
import App from '../apps/web/src/App';
describe('document workspace', () => {
  it('renders an honest preview, samples, and local privacy monitor', () => {
    render(<App />);
    expect(screen.getByText('Local Deterministic Fallback / Preview Mode')).toBeInTheDocument();
    expect(screen.getByText('Cross-Border SaaS DPA', { selector: 'strong' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Run private audit' })).toBeEnabled();
    expect(screen.getByText('AWAITING AUDIT')).toBeInTheDocument();
  });
  it('runs a sample in one click and shows exact sanitized payload', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Freelance Software SOW/ }));
    await screen.findByText('Uncapped liability exposure');
    expect(screen.getByText('Your existing IP is swept in')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: /Cloud payload proof/ }));
    expect(screen.getByText('NO CLOUD REQUEST SENT')).toBeInTheDocument();
    const payload = document.querySelector('.payload')!;
    expect(payload.textContent).toContain('[PERSON_1]');
    expect(payload.textContent).not.toContain('Jordan Ellis');
    expect(payload.textContent).not.toContain('jordan.ellis@example.test');
  });
  it('responds live to offline/online events', () => {
    render(<App />);
    const original = navigator.onLine;
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
    fireEvent(window, new Event('offline'));
    expect(screen.getByText('Offline', { selector: '.connectivity' })).toBeInTheDocument();
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
    fireEvent(window, new Event('online'));
    expect(screen.getByText('Online', { selector: '.connectivity' })).toBeInTheDocument();
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: original });
  });
  it('adds custom secrets and invalidates stale report after editing', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Run private audit' }));
    await screen.findByText('Uncapped liability exposure');
    fireEvent.change(screen.getByLabelText(/CUSTOM SECRET TERMS/), {
      target: { value: 'Harborlight' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add secret term' }));
    expect(screen.getByText('Read between the clauses.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Harborlight/ })).toBeInTheDocument();
  });
  it('opens the runtime config drawer with all live policy knobs and history', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Firebase config' }));
    expect(screen.getByRole('dialog')).toHaveAttribute('open');
    expect(screen.getByLabelText('apiKey *')).toBeInTheDocument();
    expect(screen.getByLabelText('debugToken')).toBeInTheDocument();
    expect(screen.getByText('Sanitized Firestore history')).toBeInTheDocument();
  });
  it('answers fallback Q&A without claiming Firebase output', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: 'Summary & Q&A' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Question about the document' }), {
      target: { value: 'What are the liability risks?' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send question' }));
    await waitFor(() =>
      expect(document.querySelector('.chat')).toHaveTextContent('LOCAL_RULE_FALLBACK'),
    );
    expect(document.querySelector('.chat')).toHaveTextContent(/uncapped/i);
  });
  it('accepts selected extension text without disk persistence', () => {
    render(<App extension initialDocument="Selected clause" />);
    expect(screen.getByLabelText('DOCUMENT CONTENT')).toHaveValue('Selected clause');
    fireEvent(window, new CustomEvent('vaultbridge-selection', { detail: 'A new selection' }));
    expect(screen.getByLabelText('DOCUMENT CONTENT')).toHaveValue('A new selection');
    expect(localStorage.length).toBe(0);
  });
});

describe('R1 workspace regressions', () => {
  it('F15/G4 puts the unique primary audit CTA inside ACTIVE DOCUMENT header', () => {
    render(<App />);
    expect(
      screen.getByRole('button', { name: 'Run private audit' }).closest('.results-header'),
    ).toHaveTextContent('ACTIVE DOCUMENT');
  });
  it('G5 separates the trust note sentences with a space', () => {
    render(<App />);
    expect(screen.getByText('A smaller cloud footprint.').parentElement).toHaveTextContent(
      'A smaller cloud footprint. Names, accounts',
    );
  });
  it('F07/G3 parses Console snippets instantly and blocks stale mixed fields on failed replacement', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Firebase config' }));
    const paste = screen.getByLabelText('PASTE FIREBASE CONFIG JSON OR CONSOLE SNIPPET');
    fireEvent.change(paste, {
      target: {
        value: 'const firebaseConfig = { apiKey: "example", projectId: "demo", appId: "app" };',
      },
    });
    expect(screen.getByText('Parsed 3 Firebase fields')).toBeInTheDocument();
    expect(screen.getByLabelText('projectId *')).toHaveValue('demo');
    fireEvent.change(paste, { target: { value: '{broken' } });
    expect(screen.getByLabelText('projectId *')).toHaveValue('');
    expect(screen.getByRole('button', { name: /Save & connect Firebase/ })).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent('Paste a Firebase config object');
  });
  it('F12 releases audit controls while optional Firestore sync is unreachable', async () => {
    ui.persist.mockReturnValue(new Promise(() => {}));
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Run private audit' }));
    await screen.findByText('Uncapped liability exposure');
    expect(screen.getByRole('button', { name: 'Run private audit' })).toBeEnabled();
    expect(screen.getByTitle('Download Markdown report')).toBeEnabled();
    expect(ui.persist).toHaveBeenCalled();
  });
  it('F12 bounds background sync status to eight seconds', async () => {
    vi.useFakeTimers();
    ui.persist.mockReturnValue(new Promise(() => {}));
    render(<App />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Run private audit' }));
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(8000);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Firebase config' }));
    expect(
      screen.getByText('Sync unavailable / timed out · report remains local'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Run private audit' })).toBeEnabled();
  });
  it('F09 shows explicit Nano preparation when the device reports downloadable', async () => {
    ui.nano.mockResolvedValue('downloadable');
    render(<App />);
    expect(await screen.findByRole('button', { name: 'Prepare / Download Nano' })).toBeDisabled();
    expect(screen.getByText('Connect Firebase to prepare Nano.')).toBeInTheDocument();
  });
  it('G7 never starts an idle runtime polling interval', () => {
    const interval = vi.spyOn(globalThis, 'setInterval');
    render(<App />);
    expect(interval).not.toHaveBeenCalled();
    interval.mockRestore();
  });
  it('F17 visibly rejects oversized selection events and clears prior document coverage', () => {
    render(<App extension />);
    fireEvent(
      window,
      new CustomEvent('vaultbridge-selection', {
        detail: { oversized: true, originalLength: 100001 },
      }),
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Selection rejected: 100,001 characters');
    expect(screen.getByLabelText('DOCUMENT CONTENT')).toHaveValue('');
  });
  it('F18 disables unsupported reCAPTCHA scripts in MV3 and guides to debug tokens', () => {
    render(<App extension />);
    fireEvent.click(screen.getByRole('button', { name: 'Firebase config' }));
    expect(screen.getByLabelText('recaptchaSiteKey')).toBeDisabled();
    expect(screen.getByText(/MV3 blocks remote reCAPTCHA scripts/)).toBeInTheDocument();
  });
});

it('F14 renders live-model omissions visibly alongside the local clause cues', async () => {
  const actual = await vi.importActual<typeof import('../apps/web/src/lib/hybridEngine')>(
    '../apps/web/src/lib/hybridEngine',
  );
  ui.analyze.mockImplementationOnce(async (input) => {
    const result = await actual.analyze({ ...input, ai: null });
    return {
      ...result,
      source: 'ON_DEVICE',
      integrityWarning:
        'Live model returned 0 findings, but local rule checks flagged 1 high-risk clause(s) — verify for prompt injection or omission.',
      localRuleCues: result.audit,
    };
  });
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: 'Run private audit' }));
  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent('verify for prompt injection or omission');
  expect(alert).toHaveTextContent('unlimited liability');
});
it('F09 prepares Nano from a direct user action and updates readiness', async () => {
  const app = initializeApp(
    { apiKey: 'example-key', appId: 'example-app', projectId: 'example-project' },
    'nano-ui-test',
  );
  const runtime: FirebaseRuntime = {
    app,
    ai: getAI(app, { backend: new GoogleAIBackend() }),
    auth: getAuth(app),
    db: getFirestore(app),
    appCheck: null,
    status: { auth: 'Guest', appCheck: 'Not configured', remoteConfig: 'Loading' },
    diagnostics: [],
  };
  ui.runtime = runtime;
  ui.nano.mockResolvedValueOnce('downloadable').mockResolvedValue('available');
  ui.prepare.mockImplementation(async (_ai, progress: (n: number) => void) => progress(1));
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Prepare / Download Nano' }));
  await waitFor(() =>
    expect(screen.getByText('available', { selector: '.nano-state' })).toBeInTheDocument(),
  );
  expect(ui.prepare).toHaveBeenCalledWith(runtime.ai, expect.any(Function));
  await deleteApp(app);
});

describe('R2 workspace privacy and recovery', () => {
  const prose = 'Anna Müller and John Smith signed the unlimited liability agreement.';
  it('R2-02 keeps the address-adjacent High liability finding visible', async () => {
    render(
      <App initialDocument="Address: Example Street 1, 8000 Example City. The Consultant accepts unlimited liability." />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Run private audit' }));
    await screen.findByText('Uncapped liability exposure');
    expect(document.querySelector('.finding')).toHaveTextContent(
      'The Consultant accepts unlimited liability.',
    );
  });
  it('R2-04 visibly gates free-text identities and shields them in the immediate re-run', async () => {
    render(<App initialDocument={prose} />);
    fireEvent.click(screen.getByRole('button', { name: 'Run private audit' }));
    const gate = await screen.findByRole('alert', { name: 'Cloud Privacy Review Gate' });
    expect(gate).toHaveTextContent('Anna Müller, John Smith');
    expect(gate).toHaveTextContent('No model request was sent');
    fireEvent.click(screen.getByRole('button', { name: 'Shield candidates & re-run' }));
    await waitFor(() =>
      expect(
        screen.queryByRole('alert', { name: 'Cloud Privacy Review Gate' }),
      ).not.toBeInTheDocument(),
    );
    const last = ui.analyze.mock.calls.at(-1)?.[0];
    expect(last.secrets).toEqual(['Anna Müller', 'John Smith']);
    fireEvent.click(screen.getByRole('tab', { name: /Cloud payload proof/ }));
    expect(document.querySelector('.payload')).not.toHaveTextContent('Anna Müller');
    expect(document.querySelector('.payload')).toHaveTextContent('[SECRET_1]');
  });
  it('R2-04 approves only the reviewed run and requires new approval after editing', async () => {
    render(<App initialDocument={prose} />);
    fireEvent.click(screen.getByRole('button', { name: 'Run private audit' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Approve payload for cloud' }));
    await waitFor(() =>
      expect(
        screen.queryByRole('alert', { name: 'Cloud Privacy Review Gate' }),
      ).not.toBeInTheDocument(),
    );
    expect(ui.analyze.mock.calls.at(-1)?.[0].approvedCloudPayload).toBe(true);
    fireEvent.change(screen.getByLabelText('DOCUMENT CONTENT'), {
      target: { value: prose + ' New terms.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Run private audit' }));
    await screen.findByRole('alert', { name: 'Cloud Privacy Review Gate' });
    expect(ui.analyze.mock.calls.at(-1)?.[0].approvedCloudPayload).toBeUndefined();
  });
  it('R2-04 preserves a pending question when shielding and re-running', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: 'Summary & Q&A' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Question about the document' }), {
      target: { value: 'What should Anna Müller do?' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send question' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Shield candidates & re-run' }));
    await waitFor(() => expect(ui.analyze.mock.calls.at(-1)?.[0].secrets).toEqual(['Anna Müller']));
    expect(ui.analyze.mock.calls.at(-1)?.[0].question).toBe('What should Anna Müller do?');
  });
  it('R2-05 renders Q&A integrity warnings visibly', async () => {
    const actual = await vi.importActual<typeof import('../apps/web/src/lib/hybridEngine')>(
      '../apps/web/src/lib/hybridEngine',
    );
    ui.analyze.mockImplementationOnce(async (input) => ({
      ...(await actual.analyze({ ...input, ai: null })),
      answer: '[PERSON_1] admitted fraud.',
      integrityWarning: 'An ungrounded entity attribution was kept tokenized for review.',
    }));
    render(
      <App initialDocument="Contact: Alice Smith\nThe Consultant accepts unlimited liability." />,
    );
    fireEvent.click(screen.getByRole('tab', { name: 'Summary & Q&A' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Question about the document' }), {
      target: { value: 'What liability risks?' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send question' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('ungrounded entity attribution');
    expect(document.querySelector('.chat')).toHaveTextContent('[PERSON_1] admitted fraud.');
    expect(document.querySelector('.chat')).not.toHaveTextContent('Alice Smith admitted fraud.');
  });
  it('G2-3 allows manual recovery after broken paste and preserves fields when paste is cleared', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Firebase config' }));
    const paste = screen.getByLabelText('PASTE FIREBASE CONFIG JSON OR CONSOLE SNIPPET');
    const submit = screen.getByRole('button', { name: /Save & connect Firebase/ });
    fireEvent.change(paste, { target: { value: '{broken' } });
    expect(submit).toBeDisabled();
    for (const [label, value] of [
      ['apiKey *', 'example'],
      ['projectId *', 'demo'],
      ['appId *', 'app'],
    ])
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    expect(submit).toBeEnabled();
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    fireEvent.change(paste, { target: { value: '' } });
    expect(submit).toBeEnabled();
    expect(screen.getByLabelText('projectId *')).toHaveValue('demo');
    expect(screen.getByLabelText('apiKey *')).toHaveValue('example');
    expect(screen.getByLabelText('appId *')).toHaveValue('app');
  });
  it('G2-3 clearing broken paste independently re-enables manual configuration', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Firebase config' }));
    const paste = screen.getByLabelText('PASTE FIREBASE CONFIG JSON OR CONSOLE SNIPPET');
    fireEvent.change(paste, { target: { value: '{broken' } });
    fireEvent.change(paste, { target: { value: '' } });
    expect(screen.getByRole('button', { name: /Save & connect Firebase/ })).toBeEnabled();
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });
});
