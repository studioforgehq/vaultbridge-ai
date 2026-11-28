import { safeDiagnostic, type Diagnostic } from './diagnostics';
import { initializeApp, type FirebaseApp } from 'firebase/app';
import { getAI, GoogleAIBackend, type AI } from 'firebase/ai';
import {
  initializeAppCheck,
  ReCaptchaEnterpriseProvider,
  ReCaptchaV3Provider,
  CustomProvider,
  getToken,
  type AppCheck,
} from 'firebase/app-check';
import { getAuth, signInAnonymously, onAuthStateChanged, type Auth } from 'firebase/auth';
import {
  getFirestore,
  addDoc,
  collection,
  serverTimestamp,
  getDocs,
  query,
  orderBy,
  limit,
  type Firestore,
} from 'firebase/firestore';
import { getRemoteConfig, isSupported, fetchAndActivate, getValue } from 'firebase/remote-config';
import {
  DEFAULT_POLICY,
  normalizePolicy,
  type Policy,
} from '../../../../packages/core/src/routingPolicy';
export interface FirebaseConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  appId: string;
  messagingSenderId: string;
  storageBucket: string;
  recaptchaEnterpriseSiteKey: string;
  recaptchaSiteKey: string;
  debugToken: string;
}
const CONFIG_KEY = 'vaultbridge.firebase.v1';
export function readConfig(): FirebaseConfig {
  const env = import.meta.env;
  const defaults: FirebaseConfig = {
    apiKey: env.VITE_FIREBASE_API_KEY ?? '',
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN ?? '',
    projectId: env.VITE_FIREBASE_PROJECT_ID ?? '',
    appId: env.VITE_FIREBASE_APP_ID ?? '',
    messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID ?? '',
    storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET ?? '',
    recaptchaEnterpriseSiteKey: env.VITE_FIREBASE_RECAPTCHA_ENTERPRISE_SITE_KEY ?? '',
    recaptchaSiteKey: env.VITE_FIREBASE_RECAPTCHA_SITE_KEY ?? '',
    debugToken: env.VITE_FIREBASE_APPCHECK_DEBUG_TOKEN ?? '',
  };
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(CONFIG_KEY) ?? 'null');
    if (saved && typeof saved === 'object')
      for (const key of Object.keys(defaults) as (keyof FirebaseConfig)[]) {
        if (key in saved && typeof saved[key as keyof typeof saved] === 'string')
          defaults[key] = String(saved[key as keyof typeof saved]);
      }
  } catch {
    /* Unavailable storage leaves environment defaults intact. */
  }
  return defaults;
}
export function saveConfig(config: FirebaseConfig): void {
  const previous = readConfig();
  if (previous.projectId !== config.projectId || previous.appId !== config.appId)
    localStorage.removeItem(REMOTE_POLICY_KEY);
  localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
}
export function clearConfig(): void {
  localStorage.removeItem(CONFIG_KEY);
  localStorage.removeItem(REMOTE_POLICY_KEY);
}
export interface HistoryEntry {
  id: string;
  docTitle: string;
  riskScore: number;
  inferenceSource: string;
  piiRedactedCount: number;
  sanitizedSummary: string;
  createdAt: string;
}
export interface FirebaseRuntime {
  app: FirebaseApp;
  ai: AI;
  auth: Auth;
  db: Firestore;
  appCheck: AppCheck | null;
  status: { auth: string; appCheck: string; remoteConfig: string };
  diagnostics: Diagnostic[];
}
const listeners = new WeakMap<FirebaseRuntime, Set<() => void>>();
export function subscribeRuntimeStatus(rt: FirebaseRuntime | null, cb: () => void): () => void {
  if (!rt) return () => {};
  const callbacks = listeners.get(rt) ?? new Set<() => void>();
  listeners.set(rt, callbacks);
  callbacks.add(cb);
  return () => {
    callbacks.delete(cb);
  };
}
function updateStatus(rt: FirebaseRuntime, key: keyof FirebaseRuntime['status'], value: string) {
  if (rt.status[key] === value) return;
  rt.status[key] = value;
  listeners.get(rt)?.forEach((cb) => cb());
}
export const REMOTE_POLICY_KEY = 'vaultbridge.remotePolicy.v1';
export const LOCAL_ONLY_POLICY: Policy = {
  ...DEFAULT_POLICY,
  default_inference_mode: 'only_on_device',
};
function cachedPolicy(): Policy | undefined {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(REMOTE_POLICY_KEY) ?? 'null');
    if (!data || typeof data !== 'object') return;
    const value = data as Record<string, unknown>;
    const normalized = normalizePolicy(value);
    if (Object.keys(DEFAULT_POLICY).every((key) => value[key] === normalized[key as keyof Policy]))
      return normalized;
  } catch {
    /* Invalid cache cannot relax the privacy ceiling. */
  }
}
export function initialPolicy(): Policy {
  const config = readConfig();
  return config.apiKey && config.projectId && config.appId
    ? LOCAL_ONLY_POLICY
    : { ...DEFAULT_POLICY };
}
export const runtimeDiagnostics: Diagnostic[] = [];
let runtime: FirebaseRuntime | null | undefined;
export function getRuntime(
  extension = globalThis.location?.protocol === 'chrome-extension:',
): FirebaseRuntime | null {
  if (runtime !== undefined) return runtime;
  const config = readConfig();
  if (!config.apiKey || !config.projectId || !config.appId) return (runtime = null);
  try {
    const app = initializeApp({
      apiKey: config.apiKey,
      projectId: config.projectId,
      appId: config.appId,
      authDomain: config.authDomain || `${config.projectId}.firebaseapp.com`,
      storageBucket: config.storageBucket,
      messagingSenderId: config.messagingSenderId,
    });
    const status = {
      auth: 'Guest · signing in',
      appCheck:
        extension && !config.debugToken ? 'MV3 · use registered debug token' : 'Not configured',
      remoteConfig: 'Loading remote policy · on-device only',
    };
    const diagnostics: Diagnostic[] = [];
    let appCheck: AppCheck | null = null;
    if (
      config.debugToken ||
      (!extension && (config.recaptchaEnterpriseSiteKey || config.recaptchaSiteKey))
    ) {
      if (config.debugToken)
        (
          self as typeof self & { FIREBASE_APPCHECK_DEBUG_TOKEN?: boolean | string }
        ).FIREBASE_APPCHECK_DEBUG_TOKEN = config.debugToken === 'true' ? true : config.debugToken;
      // MV3 forbids remote scripts. The SDK debug exchange needs no reCAPTCHA script.
      const provider = config.debugToken
        ? new CustomProvider({
            getToken: async () => {
              throw new Error('Debug exchange required');
            },
          })
        : config.recaptchaEnterpriseSiteKey
          ? new ReCaptchaEnterpriseProvider(config.recaptchaEnterpriseSiteKey)
          : new ReCaptchaV3Provider(config.recaptchaSiteKey);
      appCheck = initializeAppCheck(app, { provider, isTokenAutoRefreshEnabled: true });
      status.appCheck = config.debugToken
        ? 'Debug · awaiting token'
        : config.recaptchaEnterpriseSiteKey
          ? 'reCAPTCHA Enterprise · awaiting token'
          : 'reCAPTCHA · awaiting token';
    }
    const ai = getAI(app, { backend: new GoogleAIBackend() });
    const auth = getAuth(app);
    const rt: FirebaseRuntime = {
      app,
      ai,
      auth,
      db: getFirestore(app),
      appCheck,
      status,
      diagnostics,
    };
    if (appCheck) {
      void getToken(appCheck)
        .then(() => {
          updateStatus(
            rt,
            'appCheck',
            config.debugToken
              ? 'Debug token verified'
              : config.recaptchaEnterpriseSiteKey
                ? 'reCAPTCHA Enterprise verified'
                : 'reCAPTCHA verified',
          );
        })
        .catch((err: unknown) => {
          diagnostics.push(safeDiagnostic(err, 'appcheck'));
          updateStatus(rt, 'appCheck', 'Attestation failed · check setup');
        });
    }
    onAuthStateChanged(auth, (user) => {
      updateStatus(
        rt,
        'auth',
        user ? 'Anonymous user authenticated' : 'Guest · history unavailable',
      );
    });
    if (!auth.currentUser)
      void signInAnonymously(auth).catch((err: unknown) => {
        diagnostics.push(safeDiagnostic(err, 'init'));
        updateStatus(rt, 'auth', 'Guest · auth unavailable');
      });
    return (runtime = rt);
  } catch (err) {
    runtimeDiagnostics.push(safeDiagnostic(err, 'init'));
    return (runtime = null);
  }
}
export async function loadPolicy(rt: FirebaseRuntime | null): Promise<Policy> {
  if (!rt) return initialPolicy();
  try {
    if (!navigator.onLine || !(await isSupported())) throw new Error('Remote Config unavailable');
    const rc = getRemoteConfig(rt.app);
    rc.settings = { fetchTimeoutMillis: 5000, minimumFetchIntervalMillis: 60000 };
    rc.defaultConfig = { ...LOCAL_ONLY_POLICY };
    await fetchAndActivate(rc);
    const values: Record<string, unknown> = { ...DEFAULT_POLICY };
    let remoteKeys = 0;
    for (const key of Object.keys(DEFAULT_POLICY) as (keyof Policy)[]) {
      const value = getValue(rc, key);
      if (value.getSource() !== 'remote') continue;
      remoteKeys++;
      const raw = value.asString();
      values[key] =
        typeof DEFAULT_POLICY[key] === 'number'
          ? raw.trim()
            ? Number(raw)
            : NaN
          : typeof DEFAULT_POLICY[key] === 'boolean'
            ? raw === 'true'
              ? true
              : raw === 'false'
                ? false
                : raw
            : raw;
    }
    if (!remoteKeys) {
      updateStatus(rt, 'remoteConfig', 'Connected · no remote template (defaults active)');
      return { ...DEFAULT_POLICY };
    }
    const policy = normalizePolicy(values);
    if (Object.keys(DEFAULT_POLICY).some((key) => values[key] !== policy[key as keyof Policy])) {
      rt.diagnostics.push(safeDiagnostic(new Error('Invalid remote policy'), 'init'));
      updateStatus(rt, 'remoteConfig', 'Invalid remote policy · on-device only');
      return { ...LOCAL_ONLY_POLICY };
    }
    try {
      localStorage.setItem(REMOTE_POLICY_KEY, JSON.stringify(policy));
    } catch {
      /* Policy remains active in memory. */
    }
    updateStatus(rt, 'remoteConfig', 'Fetched & activated');
    return policy;
  } catch (err) {
    rt.diagnostics.push(safeDiagnostic(err, 'init'));
    const cached = cachedPolicy();
    updateStatus(
      rt,
      'remoteConfig',
      cached ? 'Cached remote policy' : 'Local defaults · on-device only',
    );
    return cached ?? { ...LOCAL_ONLY_POLICY };
  }
}
export const safeSummary = (count: number) =>
  `Sanitized audit completed: ${count} findings. Content retained on device.`;
export async function persistAudit(
  rt: FirebaseRuntime | null,
  input: { riskScore: number; source: string; piiCount: number; findingCount: number },
): Promise<string> {
  if (!rt?.auth.currentUser || !navigator.onLine) return 'Guest / offline · history not synced';
  if (
    !['ON_DEVICE', 'IN_CLOUD', 'LOCAL_RULE_FALLBACK', 'UNKNOWN'].includes(input.source) ||
    !Number.isInteger(input.riskScore) ||
    input.riskScore < 0 ||
    input.riskScore > 100 ||
    !Number.isInteger(input.piiCount) ||
    input.piiCount < 0 ||
    input.piiCount > 100000 ||
    !Number.isInteger(input.findingCount) ||
    input.findingCount < 0 ||
    input.findingCount > 30
  )
    throw new Error('Invalid history metadata');
  try {
    await addDoc(collection(rt.db, 'users', rt.auth.currentUser.uid, 'audits'), {
      docTitle: 'Sanitized document audit',
      riskScore: input.riskScore,
      inferenceSource: input.source,
      piiRedactedCount: input.piiCount,
      sanitizedSummary: safeSummary(input.findingCount),
      createdAt: serverTimestamp(),
    });
    return 'Sanitized metadata synced';
  } catch {
    return 'Sync unavailable · report remains local';
  }
}
export async function readHistory(rt: FirebaseRuntime | null): Promise<HistoryEntry[]> {
  if (!rt?.auth.currentUser || !navigator.onLine) return [];
  const records = await getDocs(
    query(
      collection(rt.db, 'users', rt.auth.currentUser.uid, 'audits'),
      orderBy('createdAt', 'desc'),
      limit(12),
    ),
  );
  return records.docs.map((d) => {
    const v = d.data();
    return {
      id: d.id,
      docTitle: String(v.docTitle),
      riskScore: Number(v.riskScore),
      inferenceSource: String(v.inferenceSource),
      piiRedactedCount: Number(v.piiRedactedCount),
      sanitizedSummary: String(v.sanitizedSummary),
      createdAt: v.createdAt?.toDate?.().toLocaleString() ?? 'Pending',
    };
  });
}
