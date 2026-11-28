import { beforeEach, describe, expect, it, vi } from 'vitest';
const calls = vi.hoisted(() => ({
  app: vi.fn(),
  ai: vi.fn(),
  appCheck: vi.fn(),
  token: vi.fn(),
  auth: vi.fn(),
  signIn: vi.fn(),
  addDoc: vi.fn(),
  remote: vi.fn(),
  fetch: vi.fn(),
  collection: vi.fn(),
  authState: vi.fn(),
  remoteMode: 'prefer_on_device',
  sources: {} as Record<string, string>,
  values: {} as Record<string, string>,
}));
vi.mock('firebase/app', () => ({ initializeApp: calls.app }));
vi.mock('firebase/ai', () => ({ getAI: calls.ai, GoogleAIBackend: class {} }));
vi.mock('firebase/app-check', () => ({
  initializeAppCheck: calls.appCheck,
  ReCaptchaEnterpriseProvider: class {},
  ReCaptchaV3Provider: class {},
  CustomProvider: class {},
  getToken: calls.token,
}));
vi.mock('firebase/auth', () => ({
  getAuth: calls.auth,
  signInAnonymously: calls.signIn,
  onAuthStateChanged: calls.authState,
}));
vi.mock('firebase/firestore', () => ({
  getFirestore: () => ({}),
  addDoc: calls.addDoc,
  collection: calls.collection,
  serverTimestamp: () => 'SERVER_TIMESTAMP',
  getDocs: vi.fn(),
  query: vi.fn(),
  orderBy: vi.fn(),
  limit: vi.fn(),
}));
vi.mock('firebase/remote-config', () => ({
  getRemoteConfig: calls.remote,
  isSupported: async () => true,
  fetchAndActivate: calls.fetch,
  getValue: (_rc: unknown, key: string) => ({
    asNumber: () => (key === 'max_cloud_calls_per_session' ? 3 : 1000),
    getSource: () => calls.sources[key] ?? 'remote',
    asString: () =>
      calls.values[key] ??
      {
        cloud_model_name: 'gemini-3.5-flash-lite',
        default_inference_mode: calls.remoteMode,
        hybrid_char_threshold: '1000',
        max_cloud_calls_per_session: '3',
        strict_pii_shield: 'true',
      }[key],
    asBoolean: () => true,
  }),
}));
const configured = {
  apiKey: 'example-api-key',
  projectId: 'example-project',
  appId: 'example-app',
  authDomain: '',
  messagingSenderId: '',
  storageBucket: '',
  recaptchaEnterpriseSiteKey: '',
  recaptchaSiteKey: 'example-site-key',
  debugToken: '',
};
beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  calls.remoteMode = 'prefer_on_device';
  calls.sources = {};
  calls.values = {};
  calls.app.mockReturnValue({ name: 'example' });
  calls.ai.mockReturnValue({});
  calls.appCheck.mockReturnValue({});
  calls.token.mockResolvedValue({ token: 'attested' });
  calls.signIn.mockResolvedValue({});
  calls.auth.mockReturnValue({ currentUser: { uid: 'anonymous-user' } });
  calls.addDoc.mockResolvedValue({ id: 'audit' });
  calls.remote.mockReturnValue({});
  calls.fetch.mockResolvedValue(true);
});
describe('Firebase service integration', () => {
  it('does not initialize Firebase in unconfigured guest mode', async () => {
    const f = await import('../apps/web/src/lib/firebase');
    expect(f.getRuntime()).toBe(null);
    expect(calls.app).not.toHaveBeenCalled();
  });
  it('initializes app, AI Logic, Auth, App Check and Firestore when configured', async () => {
    const f = await import('../apps/web/src/lib/firebase');
    f.saveConfig(configured);
    expect(f.getRuntime()).not.toBeNull();
    expect(calls.ai).toHaveBeenCalled();
    expect(calls.appCheck).toHaveBeenCalled();
    expect(calls.auth).toHaveBeenCalled();
  });
  it('sets the debug token before initializing App Check', async () => {
    const f = await import('../apps/web/src/lib/firebase');
    f.saveConfig({ ...configured, debugToken: 'true' });
    calls.appCheck.mockImplementation(() => {
      expect(
        (self as typeof self & { FIREBASE_APPCHECK_DEBUG_TOKEN?: boolean })
          .FIREBASE_APPCHECK_DEBUG_TOKEN,
      ).toBe(true);
      return {};
    });
    f.getRuntime();
    expect(calls.appCheck).toHaveBeenCalled();
  });
  it('attempts anonymous auth and degrades to guest on failure', async () => {
    const f = await import('../apps/web/src/lib/firebase');
    f.saveConfig(configured);
    calls.auth.mockReturnValue({ currentUser: null });
    calls.signIn.mockRejectedValue(new Error('offline'));
    const rt = f.getRuntime();
    await Promise.resolve();
    expect(calls.signIn).toHaveBeenCalled();
    expect(rt?.status.auth).toContain('Guest');
  });
  it('fetches and applies all five Remote Config knobs', async () => {
    const f = await import('../apps/web/src/lib/firebase');
    f.saveConfig(configured);
    const p = await f.loadPolicy(f.getRuntime());
    expect(calls.fetch).toHaveBeenCalled();
    expect(p.hybrid_char_threshold).toBe(1000);
    expect(p.max_cloud_calls_per_session).toBe(3);
  });
  it('falls back to local defaults when Remote Config is unavailable', async () => {
    const f = await import('../apps/web/src/lib/firebase');
    f.saveConfig(configured);
    calls.fetch.mockRejectedValue(new Error('unavailable'));
    expect((await f.loadPolicy(f.getRuntime())).hybrid_char_threshold).toBe(2400);
  });
  it('writes only a fixed sanitized metadata whitelist to the user path', async () => {
    const f = await import('../apps/web/src/lib/firebase');
    f.saveConfig(configured);
    await f.persistAudit(f.getRuntime(), {
      riskScore: 72,
      source: 'IN_CLOUD',
      piiCount: 10,
      findingCount: 4,
    });
    expect(calls.collection).toHaveBeenCalledWith(
      expect.anything(),
      'users',
      'anonymous-user',
      'audits',
    );
    const data = calls.addDoc.mock.calls[0][1];
    expect(Object.keys(data).sort()).toEqual([
      'createdAt',
      'docTitle',
      'inferenceSource',
      'piiRedactedCount',
      'riskScore',
      'sanitizedSummary',
    ]);
    expect(data.docTitle).toBe('Sanitized document audit');
    expect(data.sanitizedSummary).toBe(f.safeSummary(4));
  });
  it('rejects unvalidated history metadata', async () => {
    const f = await import('../apps/web/src/lib/firebase');
    f.saveConfig(configured);
    await expect(
      f.persistAudit(f.getRuntime(), {
        riskScore: 1000,
        source: 'IN_CLOUD',
        piiCount: 1,
        findingCount: 1,
      }),
    ).rejects.toThrow('Invalid history');
    expect(calls.addDoc).not.toHaveBeenCalled();
  });
  it('ignores corrupt or unknown local configuration entries', async () => {
    const f = await import('../apps/web/src/lib/firebase');
    localStorage.setItem('vaultbridge.firebase.v1', '{bad');
    expect(f.readConfig().projectId).toBe('');
    localStorage.setItem(
      'vaultbridge.firebase.v1',
      '{"projectId":"demo","apiKey":3,"unknown":"secret"}',
    );
    expect(f.readConfig().projectId).toBe('demo');
    expect(f.readConfig().apiKey).toBe('');
    expect(f.readConfig()).not.toHaveProperty('unknown');
  });
});

describe('R1 runtime policy and diagnostics regressions', () => {
  it('F11 starts configured sessions with an on-device ceiling before fetch settles', async () => {
    const f = await import('../apps/web/src/lib/firebase');
    f.saveConfig(configured);
    expect(f.initialPolicy().default_inference_mode).toBe('only_on_device');
    calls.fetch.mockReturnValue(new Promise(() => {}));
    const rt = f.getRuntime();
    void f.loadPolicy(rt);
    expect(rt?.status.remoteConfig).toContain('Loading');
    expect(f.initialPolicy().default_inference_mode).toBe('only_on_device');
  });
  it('F11 caches validated activated policy and preserves a cached strict ceiling on failure', async () => {
    const f = await import('../apps/web/src/lib/firebase');
    f.saveConfig(configured);
    const rt = f.getRuntime();
    const fetched = await f.loadPolicy(rt);
    expect(JSON.parse(localStorage.getItem(f.REMOTE_POLICY_KEY)!)).toEqual(fetched);
    localStorage.setItem(
      f.REMOTE_POLICY_KEY,
      JSON.stringify({ ...fetched, default_inference_mode: 'only_on_device' }),
    );
    calls.fetch.mockRejectedValue(new Error('unavailable'));
    expect((await f.loadPolicy(rt)).default_inference_mode).toBe('only_on_device');
    expect(rt?.status.remoteConfig).toBe('Cached remote policy');
  });
  it.each(['null', '{"default_inference_mode":"cloud"}', '{invalid'])(
    'F11 invalid cache fails closed: %s',
    async (cache) => {
      const f = await import('../apps/web/src/lib/firebase');
      f.saveConfig(configured);
      localStorage.setItem(f.REMOTE_POLICY_KEY, cache);
      calls.fetch.mockRejectedValue(new Error('offline'));
      expect((await f.loadPolicy(f.getRuntime())).default_inference_mode).toBe('only_on_device');
    },
  );
  it('F08/G2 preserves scrubbed init diagnostics instead of silently switching to preview', async () => {
    const f = await import('../apps/web/src/lib/firebase');
    f.saveConfig(configured);
    calls.app.mockImplementation(() => {
      throw new Error('Bad API key AIzaSyntheticSecret document echo');
    });
    expect(f.getRuntime()).toBeNull();
    expect(f.runtimeDiagnostics[0]).toMatchObject({ stage: 'init', code: 'request-failed' });
    expect(JSON.stringify(f.runtimeDiagnostics)).not.toMatch(/AIza|document echo/);
  });
  it('F08/G2 captures safe App Check failure details', async () => {
    const f = await import('../apps/web/src/lib/firebase');
    f.saveConfig(configured);
    calls.token.mockRejectedValue(
      Object.assign(new Error('App Check Bearer secret'), {
        code: 'appCheck/fetch-status-error',
        status: 403,
      }),
    );
    const rt = f.getRuntime();
    await Promise.resolve();
    await Promise.resolve();
    expect(rt?.diagnostics[0]).toMatchObject({ stage: 'appcheck', httpStatus: 403 });
    expect(rt?.status.appCheck).toContain('failed');
  });
  it('G7 notifies on auth, App Check and remote-policy transitions, never unchanged values', async () => {
    const f = await import('../apps/web/src/lib/firebase');
    f.saveConfig(configured);
    const rt = f.getRuntime();
    const changed = vi.fn();
    const unsubscribe = f.subscribeRuntimeStatus(rt, changed);
    await Promise.resolve();
    expect(changed).toHaveBeenCalledTimes(1);
    const authCallback = calls.authState.mock.calls[0][1];
    authCallback({ uid: 'example' });
    expect(changed).toHaveBeenCalledTimes(2);
    authCallback({ uid: 'example' });
    expect(changed).toHaveBeenCalledTimes(2);
    await f.loadPolicy(rt);
    expect(changed).toHaveBeenCalledTimes(3);
    unsubscribe();
    authCallback(null);
    expect(changed).toHaveBeenCalledTimes(3);
  });
});

it('F18 refuses persisted reCAPTCHA configuration inside MV3', async () => {
  const f = await import('../apps/web/src/lib/firebase');
  f.saveConfig(configured);
  const rt = f.getRuntime(true);
  expect(calls.appCheck).not.toHaveBeenCalled();
  expect(rt?.status.appCheck).toContain('registered debug token');
});
it('F08 handles SDK initialization failure after App Check setup without dangling token callbacks', async () => {
  const f = await import('../apps/web/src/lib/firebase');
  f.saveConfig(configured);
  calls.ai.mockImplementation(() => {
    throw new Error('SDK init failed');
  });
  expect(f.getRuntime()).toBeNull();
  await Promise.resolve();
  expect(calls.token).not.toHaveBeenCalled();
  expect(f.runtimeDiagnostics[0].stage).toBe('init');
});

it('F11 refuses invalid remote policy values instead of normalizing to a permissive mode', async () => {
  const f = await import('../apps/web/src/lib/firebase');
  f.saveConfig(configured);
  calls.remoteMode = 'invalid';
  expect((await f.loadPolicy(f.getRuntime())).default_inference_mode).toBe('only_on_device');
  expect(localStorage.getItem(f.REMOTE_POLICY_KEY)).toBeNull();
});
it('F11 never reuses a different project’s cached cloud permission', async () => {
  const f = await import('../apps/web/src/lib/firebase');
  f.saveConfig(configured);
  await f.loadPolicy(f.getRuntime());
  expect(localStorage.getItem(f.REMOTE_POLICY_KEY)).not.toBeNull();
  f.saveConfig({ ...configured, projectId: 'different-project' });
  expect(localStorage.getItem(f.REMOTE_POLICY_KEY)).toBeNull();
});

describe('R2 Remote Config provenance', () => {
  it('activates honest defaults without caching a nonexistent remote template', async () => {
    const f = await import('../apps/web/src/lib/firebase');
    const { DEFAULT_POLICY } = await import('../packages/core/src/routingPolicy');
    f.saveConfig(configured);
    for (const key of Object.keys(DEFAULT_POLICY)) calls.sources[key] = 'default';
    const rt = f.getRuntime();
    expect(await f.loadPolicy(rt)).toEqual(DEFAULT_POLICY);
    expect(rt?.status.remoteConfig).toBe('Connected · no remote template (defaults active)');
    expect(localStorage.getItem(f.REMOTE_POLICY_KEY)).toBeNull();
  });
  it('uses DEFAULT_POLICY for unset keys in a partial remote template', async () => {
    const f = await import('../apps/web/src/lib/firebase');
    const { DEFAULT_POLICY } = await import('../packages/core/src/routingPolicy');
    f.saveConfig(configured);
    for (const key of Object.keys(DEFAULT_POLICY)) calls.sources[key] = 'static';
    calls.sources.max_cloud_calls_per_session = 'remote';
    const expected = { ...DEFAULT_POLICY, max_cloud_calls_per_session: 3 };
    expect(await f.loadPolicy(f.getRuntime())).toEqual(expected);
    expect(JSON.parse(localStorage.getItem(f.REMOTE_POLICY_KEY)!)).toEqual(expected);
  });
  it.each([
    ['strict_pii_shield', 'not-a-boolean'],
    ['hybrid_char_threshold', 'invalid'],
    ['hybrid_char_threshold', '100.5'],
    ['max_cloud_calls_per_session', '101'],
    ['cloud_model_name', 'invalid'],
  ])('fails closed on invalid remote %s even with a valid permissive cache', async (key, value) => {
    const f = await import('../apps/web/src/lib/firebase');
    f.saveConfig(configured);
    const rt = f.getRuntime();
    await f.loadPolicy(rt);
    const cache = localStorage.getItem(f.REMOTE_POLICY_KEY);
    calls.values[key] = value;
    expect(await f.loadPolicy(rt)).toEqual(f.LOCAL_ONLY_POLICY);
    expect(localStorage.getItem(f.REMOTE_POLICY_KEY)).toBe(cache);
  });
  it('supports Fraud Defense / reCAPTCHA Enterprise web attestation and blocks it in MV3', async () => {
    const f = await import('../apps/web/src/lib/firebase');
    f.saveConfig({
      ...configured,
      recaptchaSiteKey: '',
      recaptchaEnterpriseSiteKey: 'example-enterprise-key',
    });
    const rt = f.getRuntime(false);
    expect(calls.appCheck).toHaveBeenCalledTimes(1);
    await Promise.resolve();
    expect(rt?.status.appCheck).toBe('reCAPTCHA Enterprise verified');
    vi.resetModules();
    calls.appCheck.mockClear();
    const f2 = await import('../apps/web/src/lib/firebase');
    const mv3 = f2.getRuntime(true);
    expect(calls.appCheck).not.toHaveBeenCalled();
    expect(mv3?.status.appCheck).toContain('registered debug token');
  });
});
