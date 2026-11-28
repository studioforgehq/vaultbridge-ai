import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ShieldCheck,
  FileText,
  ArrowUpRight,
  ArrowRight,
  Settings2,
  Wifi,
  WifiOff,
  Cpu,
  Cloud,
  LockKeyhole,
  Download,
  Upload,
  Plus,
  X,
  ChevronDown,
  Check,
  Copy,
  Moon,
  Sun,
  History,
  Activity,
  Braces,
  Sparkles,
  CircleHelp,
  LoaderCircle,
  RotateCcw,
} from 'lucide-react';
import { sampleDocs } from '../../../packages/core/src/sampleDocs';
import { redact } from '../../../packages/core/src/piiVault';
import {
  type Policy,
  type Sensitivity,
  type UserMode,
} from '../../../packages/core/src/routingPolicy';
import {
  downloadReport,
  htmlReport,
  markdownReport,
} from '../../../packages/core/src/reportExporter';
import {
  analyze,
  cloudCallCount,
  nanoAvailability,
  prepareOnDeviceModel,
  type EngineResult,
} from './lib/hybridEngine';
import {
  getRuntime,
  initialPolicy,
  subscribeRuntimeStatus,
  runtimeDiagnostics,
  readConfig,
  saveConfig,
  clearConfig,
  loadPolicy,
  persistAudit,
  readHistory,
  type FirebaseConfig,
  type HistoryEntry,
} from './lib/firebase';
import { parseFirebaseConfigSnippet, FIREBASE_FIELDS } from './lib/configSnippet';
import { safeDiagnostic, diagnosticNote } from './lib/diagnostics';
import { readDocumentFile } from './lib/fileReader';

const emptyConfig = (): FirebaseConfig => ({
  apiKey: '',
  projectId: '',
  appId: '',
  authDomain: '',
  messagingSenderId: '',
  storageBucket: '',
  recaptchaEnterpriseSiteKey: '',
  recaptchaSiteKey: '',
  debugToken: '',
});
const modeNames = {
  auto: 'Auto Hybrid',
  local: 'Strict On-Device Only',
  cloud: 'Cloud Deep Audit (Sanitized)',
};
const modeLabel = (s: string) => s.toUpperCase();
type Tab = 'audit' | 'proof' | 'summary';
interface Props {
  initialDocument?: string;
  extension?: boolean;
}
export default function App({ initialDocument, extension = false }: Props) {
  const [runtime] = useState(() => getRuntime(extension));
  const [text, setText] = useState(initialDocument ?? sampleDocs[0].text);
  const [title, setTitle] = useState(
    initialDocument ? 'Selected webpage text' : sampleDocs[0].title,
  );
  const [activeSample, setActiveSample] = useState(initialDocument ? '' : 'dpa');
  const [secrets, setSecrets] = useState<string[]>([]);
  const [secret, setSecret] = useState('');
  const [mode, setMode] = useState<UserMode>('auto');
  const [sensitivity, setSensitivity] = useState<Sensitivity>('sensitive');
  const [policy, setPolicy] = useState<Policy>(initialPolicy);
  const [online, setOnline] = useState(navigator.onLine);
  const [nano, setNano] = useState('checking');
  const [preparing, setPreparing] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState(0);
  const [configFeedback, setConfigFeedback] = useState('');
  const [configInvalid, setConfigInvalid] = useState(false);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(0);
  const [tab, setTab] = useState<Tab>('audit');
  const [result, setResult] = useState<EngineResult | null>(null);
  const [pendingQuestion, setPendingQuestion] = useState<string | undefined>();
  const [latest, setLatest] = useState<EngineResult | null>(null);
  const [error, setError] = useState('');
  const [drawer, setDrawer] = useState(false);
  const [config, setConfig] = useState(readConfig);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [sync, setSync] = useState('No audit synced yet');
  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState<
    { question: string; answer: string; source: string; integrityWarning?: string }[]
  >([]);
  const [dark, setDark] = useState(false);
  const [copied, setCopied] = useState('');
  const [, refreshStatus] = useState(0);
  const pendingSelection = useRef<string | { oversized: true; originalLength: number } | null>(
    null,
  );
  const syncRun = useRef(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const inFlight = useRef(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const preview = useMemo(() => redact(text, secrets), [text, secrets]);
  useEffect(() => {
    const update = () => {
      setOnline(navigator.onLine);
      void nanoAvailability().then(setNano);
    };
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    update();
    void loadPolicy(runtime).then(setPolicy);
    const unsubscribe = subscribeRuntimeStatus(runtime, () => refreshStatus((n) => n + 1));
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
      unsubscribe();
    };
  }, [runtime]);
  useEffect(() => {
    if (drawer) dialog.current?.showModal();
    else dialog.current?.close();
  }, [drawer]);
  function invalidate() {
    setResult(null);
    setLatest(null);
    setMessages([]);
    setStep(0);
    setError('');
  }
  useEffect(() => {
    const selected = (event: Event) => {
      if (!(event instanceof CustomEvent)) return;
      const detail: unknown = event.detail;
      if (
        typeof detail !== 'string' &&
        !(
          detail &&
          typeof detail === 'object' &&
          'oversized' in detail &&
          detail.oversized === true &&
          'originalLength' in detail &&
          typeof detail.originalLength === 'number'
        )
      )
        return;
      const selection =
        typeof detail === 'string'
          ? detail
          : { oversized: true as const, originalLength: Number(detail.originalLength) };
      if (inFlight.current) {
        pendingSelection.current = selection;
        return;
      }
      applySelection(selection);
    };
    window.addEventListener('vaultbridge-selection', selected);
    return () => window.removeEventListener('vaultbridge-selection', selected);
  }, []);
  function applySelection(selection: string | { oversized: true; originalLength: number }) {
    setText(typeof selection === 'string' ? selection : '');
    setTitle('Selected webpage text');
    setActiveSample('');
    invalidate();
    if (typeof selection !== 'string')
      setError(
        `Selection rejected: ${selection.originalLength.toLocaleString()} characters exceeds the 100,000-character limit. Select a smaller complete document.`,
      );
  }
  async function syncMetadata(next: EngineResult) {
    const id = ++syncRun.current;
    setSync('Syncing sanitized metadata…');
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const outcome = await Promise.race([
        (async () => {
          const status = await persistAudit(runtime, {
            riskScore: next.audit.riskScore,
            source: next.source,
            piiCount: next.redaction.count,
            findingCount: next.audit.findings.length,
          });
          return { status, history: await readHistory(runtime) };
        })(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('Sync timed out')), 8000);
        }),
      ]);
      if (id === syncRun.current) {
        setSync(outcome.status);
        setHistory(outcome.history);
      }
    } catch {
      if (id === syncRun.current) setSync('Sync unavailable / timed out · report remains local');
    } finally {
      clearTimeout(timer);
    }
  }
  async function refreshHistory() {
    try {
      setHistory(await readHistory(runtime));
    } catch {
      setSync('History unavailable · check Firestore rules and connection');
    }
  }
  async function run(
    document = text,
    ask?: string,
    options: { secrets?: string[]; approvedCloudPayload?: boolean } = {},
  ) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    setStep(1);
    let completed: EngineResult | undefined;
    try {
      const next = await analyze({
        document,
        secrets: options.secrets ?? secrets,
        approvedCloudPayload: options.approvedCloudPayload,
        policy,
        sensitivity,
        override: mode,
        online: navigator.onLine,
        ai: runtime?.ai ?? null,
        question: ask,
        onStep: setStep,
      });
      setLatest(next);
      setPendingQuestion(next.pendingApproval ? ask : undefined);
      if (ask)
        setMessages((m) => [
          ...m,
          {
            question: ask,
            answer: next.answer ?? '',
            source: next.source,
            integrityWarning: next.integrityWarning,
          },
        ]);
      else {
        setResult(next);
        setTab('audit');
        completed = next;
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Audit could not finish.');
      setStep(0);
    } finally {
      inFlight.current = false;
      setBusy(false);
      if (pendingSelection.current !== null) {
        applySelection(pendingSelection.current);
        pendingSelection.current = null;
      }
    }
    if (completed) void syncMetadata(completed);
  }
  async function importFile(file?: File) {
    if (!file || busy) return;
    try {
      const value = await readDocumentFile(file);
      setText(value);
      setTitle(file.name);
      setActiveSample('');
      invalidate();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to read this file locally.');
    }
  }
  async function copy(value: string, id: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(id);
      setTimeout(() => setCopied(''), 1800);
    } catch {
      setError('Clipboard unavailable. Select and copy the text manually.');
    }
  }
  function exportReport(kind: 'md' | 'html') {
    if (!result) return;
    const report = {
      audit: result.audit,
      source: result.source,
      mode: result.mode,
      piiCount: result.redaction.count,
      latencyMs: result.latencyMs,
    };
    downloadReport(kind === 'md' ? markdownReport(report) : htmlReport(report), kind);
  }
  const active = latest ?? result;
  return (
    <div className={`app ${dark ? 'dark' : ''} ${extension ? 'extension' : ''}`}>
      <nav className="rail" aria-label="Workspace navigation">
        <a className="brand-mark" href="#workspace" aria-label="VaultBridge workspace">
          V<span>—</span>
        </a>
        <button
          className="rail-item selected"
          title="Document workspace"
          aria-label="Document workspace"
        >
          <FileText size={20} />
        </button>
        <button
          className="rail-item"
          title="Sanitized history"
          aria-label="Open sanitized history"
          onClick={() => {
            setDrawer(true);
            void refreshHistory();
          }}
        >
          <History size={20} />
        </button>
        <button
          className="rail-item"
          title="Firebase configuration"
          aria-label="Open Firebase configuration"
          onClick={() => setDrawer(true)}
        >
          <Settings2 size={20} />
        </button>
        <div className="rail-bottom">
          <span className="rail-version">v1.0</span>
          <span className="avatar" title="StudioForge">
            SF
          </span>
        </div>
      </nav>
      <div className="shell" id="workspace">
        <header className="topbar">
          <div className="wordmark">
            VaultBridge<span>AI</span>
            <span className="workspace-tag">PRIVATE WORKSPACE</span>
          </div>
          <div className="top-actions">
            <span className={`connectivity ${online ? '' : 'offline'}`}>
              {online ? <Wifi size={13} /> : <WifiOff size={13} />} {online ? 'Online' : 'Offline'}
            </span>
            <button
              className="icon-button"
              aria-label="Toggle color theme"
              onClick={() => setDark((d) => !d)}
            >
              {dark ? <Sun size={17} /> : <Moon size={17} />}
            </button>
            <button className="config-button" onClick={() => setDrawer(true)}>
              <Settings2 size={15} /> Firebase config
            </button>
          </div>
        </header>
        <div className="breadcrumb">
          <span>Workspace</span>
          <span>/</span>
          <strong>Document intelligence</strong>
          <span className="breadcrumb-right">
            <LockKeyhole size={12} /> Split-trust architecture
          </span>
        </div>
        <main>
          <section className="intro">
            <div>
              <div className="eyebrow">
                <span className="green-dot" /> PRIVATE BY ARCHITECTURE
              </div>
              <h1>
                Your contracts. <span>Your control.</span>
              </h1>
              <p>Keep sensitive details on your device. Send only what reasoning needs.</p>
            </div>
            <div className="intro-stamp">
              <ShieldCheck size={27} />
              <div>
                Identities stay local<span>Intelligence crosses the bridge.</span>
              </div>
            </div>
          </section>
          <div className="preview-banner">
            <div className="banner-icon">
              {runtime ? <Activity size={18} /> : <Cpu size={18} />}
            </div>
            <div>
              <strong>
                {runtime
                  ? 'Live Firebase AI Logic configured'
                  : 'Local Deterministic Fallback / Preview Mode'}
              </strong>
              <span>
                {runtime
                  ? 'Requests use the real SDK. Failed calls are explicitly labeled as local fallback.'
                  : 'Try a sample instantly. Have a ready Firebase project? Paste its config to connect in seconds.'}
              </span>
            </div>
            <button onClick={() => setDrawer(true)}>
              {runtime ? 'View connection' : 'Connect Firebase'}
              <ArrowUpRight size={15} />
            </button>
          </div>
          <div className="workspace-grid">
            <aside className="document-panel card">
              <div className="panel-heading">
                <div>
                  <span className="section-index">01</span>
                  <h2>Document vault</h2>
                </div>
                <LockKeyhole className="desktop-only" size={15} />
              </div>
              <div className="document-controls">
                <div className="small-label">
                  START WITH A SAMPLE <span>FICTIONAL DATA</span>
                </div>
                <div className="samples">
                  {sampleDocs.map((doc, i) => (
                    <button
                      disabled={busy}
                      key={doc.id}
                      className={`sample ${activeSample === doc.id ? 'active' : ''}`}
                      onClick={() => {
                        setText(doc.text);
                        setTitle(doc.title);
                        setActiveSample(doc.id);
                        invalidate();
                        void run(doc.text);
                      }}
                    >
                      <span className="sample-icon">
                        <FileText size={17} />
                      </span>
                      <span>
                        <strong>{doc.title}</strong>
                        <small>{doc.subtitle}</small>
                      </span>
                      <span className="sample-number">0{i + 1}</span>
                    </button>
                  ))}
                </div>
                <label
                  className={`dropzone ${busy ? 'disabled' : ''}`}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    void importFile(e.dataTransfer.files[0]);
                  }}
                >
                  <Upload size={18} />
                  <strong>Drop your document here</strong>
                  <span>TXT, MD, JSON, CSV or PDF · up to 10 MB</span>
                  <input
                    ref={fileInput}
                    disabled={busy}
                    aria-label="Upload a document"
                    type="file"
                    accept=".txt,.md,.json,.csv,.pdf"
                    onChange={(e) => {
                      void importFile(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                </label>
                <div className="editor-label">
                  <label htmlFor="document">DOCUMENT CONTENT</label>
                  <span>{text.length.toLocaleString()} chars</span>
                </div>
                <textarea
                  id="document"
                  className="document-editor"
                  value={text}
                  disabled={busy}
                  onChange={(e) => {
                    setText(e.target.value);
                    invalidate();
                    setActiveSample('');
                  }}
                  maxLength={100000}
                  spellCheck={false}
                />
                <div className="local-note">
                  <LockKeyhole size={11} /> Document & token vault stay in memory
                </div>
                <div className="custom-secrets">
                  <label className="small-label" htmlFor="secret">
                    CUSTOM SECRET TERMS <CircleHelp size={12} />
                  </label>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (secret.trim()) {
                        setSecrets((s) => [...new Set([...s, secret.trim()])]);
                        setSecret('');
                        invalidate();
                      }
                    }}
                  >
                    <input
                      id="secret"
                      value={secret}
                      disabled={busy}
                      onChange={(e) => setSecret(e.target.value)}
                      placeholder="Add a name or confidential term"
                      maxLength={200}
                    />
                    <button disabled={busy || !secret.trim()} aria-label="Add secret term">
                      <Plus size={16} />
                    </button>
                  </form>
                  <div className="secret-tags">
                    {secrets.map((s) => (
                      <button
                        key={s}
                        disabled={busy}
                        onClick={() => {
                          setSecrets((terms) => terms.filter((t) => t !== s));
                          invalidate();
                        }}
                      >
                        {s}
                        <X size={11} />
                        <span className="sr-only"> Remove term</span>
                      </button>
                    ))}
                  </div>
                </div>
                <div className="selectors">
                  <label>
                    Sensitivity
                    <select
                      disabled={busy}
                      value={sensitivity}
                      onChange={(e) => {
                        setSensitivity(e.target.value as Sensitivity);
                      }}
                    >
                      <option value="standard">Standard</option>
                      <option value="sensitive">Sensitive</option>
                      <option value="restricted">Restricted</option>
                    </select>
                  </label>
                  <label>
                    Inference policy
                    <select
                      disabled={busy}
                      value={mode}
                      onChange={(e) => setMode(e.target.value as UserMode)}
                    >
                      {Object.entries(modeNames).map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <button
                  className="primary-button"
                  disabled={busy || !text.trim()}
                  onClick={() => void run()}
                >
                  {busy ? <LoaderCircle className="spin" size={17} /> : <ShieldCheck size={17} />}{' '}
                  {busy ? 'Analyzing securely…' : 'Audit document'}
                  <ArrowRight size={16} />
                </button>
                <p className="privacy-caption">
                  Detected PII is shielded before every cloud-capable request. Review the payload
                  for unrecognized details.
                </p>
              </div>
            </aside>
            <div className="center-stack">
              <section className="pipeline card" aria-label="Split-trust pipeline">
                <div className="pipeline-heading">
                  <h2>One document. Two trust zones.</h2>
                  <span className={`tiny-badge ${busy ? 'pulse' : ''}`}>
                    {busy ? 'PROCESSING' : result ? 'AUDIT COMPLETE' : 'READY TO BRIDGE'}
                  </span>
                </div>
                <div className="pipeline-steps">
                  {[
                    {
                      icon: LockKeyhole,
                      title: 'Local PII vault',
                      caption: `${preview.count} entities detected`,
                      zone: 'ON YOUR DEVICE',
                    },
                    {
                      icon: Activity,
                      title: 'Hybrid inference',
                      caption: active ? modeLabel(active.mode) : 'Adaptive Firebase router',
                      zone: 'SANITIZED INPUT ONLY',
                    },
                    {
                      icon: ShieldCheck,
                      title: 'Re-hydrate locally',
                      caption: 'Restore context. Keep control.',
                      zone: 'ON YOUR DEVICE',
                    },
                  ].map((s, i) => (
                    <div
                      key={s.title}
                      className={`pipeline-step ${step >= i + 1 ? 'done' : ''} ${busy && step === i + 1 ? 'working' : ''}`}
                    >
                      <div className="step-top">
                        <span className="step-icon">
                          <s.icon size={20} />
                        </span>
                        {i < 2 && (
                          <div className="step-connector">
                            <ArrowRight size={13} />
                          </div>
                        )}
                      </div>
                      <span className="step-zone">{s.zone}</span>
                      <strong>
                        <span>{i + 1}.</span> {s.title}
                      </strong>
                      <small>{s.caption}</small>
                    </div>
                  ))}
                </div>
              </section>
              {active?.pendingApproval && (
                <section
                  className="privacy-gate"
                  role="alert"
                  aria-label="Cloud Privacy Review Gate"
                >
                  <strong>Cloud Privacy Review Gate</strong>
                  <p>{active.pendingApproval.reason}</p>
                  <p>Detected candidates: {active.pendingApproval.candidates.join(', ')}</p>
                  <p>
                    No model request was sent. Review the Cloud payload proof tab before approving,
                    or select Strict On-Device Only.
                  </p>
                  <button
                    className="primary-button"
                    disabled={busy}
                    onClick={() => {
                      const shielded = [
                        ...new Set([...secrets, ...(active.pendingApproval?.candidates ?? [])]),
                      ];
                      setSecrets(shielded);
                      void run(text, pendingQuestion, { secrets: shielded });
                    }}
                  >
                    Shield candidates &amp; re-run
                  </button>
                  <button
                    disabled={busy}
                    onClick={() => void run(text, pendingQuestion, { approvedCloudPayload: true })}
                  >
                    Approve payload for cloud
                  </button>
                  <small>By approving, you confirm you reviewed this payload for cloud use.</small>
                </section>
              )}
              <section className="results card" aria-busy={busy}>
                <div className="results-header">
                  <div>
                    <span className="small-label">ACTIVE DOCUMENT</span>
                    <h2>{title}</h2>
                  </div>
                  <div className="export-actions">
                    <button
                      className="primary-button header-audit"
                      disabled={busy || !text.trim()}
                      onClick={() => void run()}
                    >
                      <ShieldCheck size={14} /> Run private audit
                    </button>
                    <button
                      disabled={!result || busy}
                      onClick={() => exportReport('md')}
                      title="Download Markdown report"
                    >
                      <Download size={14} /> MD
                    </button>
                    <button
                      disabled={!result || busy}
                      onClick={() => exportReport('html')}
                      title="Download HTML report; open and print to PDF"
                    >
                      HTML / Print
                    </button>
                  </div>
                </div>
                <div className="tabs" role="tablist" aria-label="Audit views">
                  {(
                    [
                      { id: 'audit', icon: ShieldCheck, label: 'Risk audit & redlines' },
                      { id: 'proof', icon: Braces, label: 'Cloud payload proof' },
                      { id: 'summary', icon: Sparkles, label: 'Summary & Q&A' },
                    ] as const
                  ).map((t) => (
                    <button
                      role="tab"
                      aria-selected={tab === t.id}
                      aria-controls={`panel-${t.id}`}
                      id={`tab-${t.id}`}
                      key={t.id}
                      onClick={() => setTab(t.id)}
                    >
                      <t.icon size={14} />
                      <span>{t.label}</span>
                      {t.id === 'audit' && result && <small>{result.audit.findings.length}</small>}
                    </button>
                  ))}
                </div>
                {error && (
                  <div className="error" role="alert">
                    {error}
                  </div>
                )}
                <div
                  className="tab-content"
                  role="tabpanel"
                  id={`panel-${tab}`}
                  aria-labelledby={`tab-${tab}`}
                >
                  {tab === 'audit' && (
                    <>
                      {result ? (
                        <>
                          {result.integrityWarning && (
                            <div className="error" role="alert">
                              <strong>{result.integrityWarning}</strong>
                              {(!result.audit.findings.length ||
                                result.integrityWarning.includes('returned 0 findings')) &&
                                result.localRuleCues?.findings.map((finding) => (
                                  <p key={finding.title}>
                                    {finding.title}: “{finding.quote}”
                                  </p>
                                ))}
                            </div>
                          )}
                          <div className="audit-overview">
                            <div
                              className={`risk-ring ${result.audit.riskScore >= 60 ? 'high' : ''}`}
                            >
                              <strong>{result.audit.riskScore}</strong>
                              <span>/ 100</span>
                            </div>
                            <div>
                              <span className="eyebrow">
                                {result.audit.riskScore >= 60
                                  ? 'ELEVATED RISK INDICATOR'
                                  : 'REVIEW INDICATOR'}
                              </span>
                              <h3>{result.audit.findings.length} clauses deserve a closer look.</h3>
                              <p>
                                {result.source === 'LOCAL_RULE_FALLBACK'
                                  ? 'Deterministic preview · Known-pattern scan, not AI reasoning'
                                  : `Firebase AI Logic · ${result.source}`}
                              </p>
                            </div>
                          </div>
                          <p className="audit-summary">{result.audit.summary}</p>
                          <div className="findings">
                            {result.audit.findings.map((f, i) => (
                              <article className="finding" key={`${f.title}-${i}`}>
                                <div className="finding-title">
                                  <span className="finding-number">
                                    {String(i + 1).padStart(2, '0')}
                                  </span>
                                  <h3>{f.title}</h3>
                                  <span className={`severity ${f.severity.toLowerCase()}`}>
                                    <span /> {f.severity}
                                  </span>
                                </div>
                                <blockquote>{f.quote}</blockquote>
                                <p>{f.explanation}</p>
                                <div className="counter-clause">
                                  <div>
                                    <span>
                                      <ArrowUpRight size={13} /> SUGGESTED COUNTER-CLAUSE
                                    </span>
                                    <button
                                      aria-label={`Copy counter-clause ${i + 1}`}
                                      onClick={() => void copy(f.counterClause, String(i))}
                                    >
                                      {copied === String(i) ? (
                                        <Check size={13} />
                                      ) : (
                                        <Copy size={13} />
                                      )}{' '}
                                      {copied === String(i) ? 'Copied' : 'Copy'}
                                    </button>
                                  </div>
                                  <p>{f.counterClause}</p>
                                </div>
                              </article>
                            ))}
                          </div>
                          {!result.audit.findings.length && (
                            <p className="empty-note">
                              No findings were returned. This is not a legal safety determination.
                            </p>
                          )}
                          <p className="report-note">
                            <CircleHelp size={13} /> Negotiation support, not legal advice. Confirm
                            jurisdiction and business context with counsel.
                          </p>
                        </>
                      ) : (
                        <div className="empty-state">
                          <div className="empty-graphic">
                            <FileText size={38} />
                            <span>
                              <ShieldCheck size={22} />
                            </span>
                          </div>
                          <span className="eyebrow">A LITTLE CLARITY BEFORE YOU SIGN</span>
                          <h3>Read between the clauses.</h3>
                          <p>
                            Choose a sample to run your first audit. See the risks, the
                            counter-clauses, and exactly what crosses the trust boundary.
                          </p>
                          <button disabled={busy} className="text-link" onClick={() => void run()}>
                            Analyze this document <ArrowRight size={15} />
                          </button>
                          <div className="empty-tags">
                            <span>Liability</span>
                            <span>Data protection</span>
                            <span>IP ownership</span>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                  {tab === 'proof' && (
                    <div className="proof">
                      <div className="proof-banner">
                        <ShieldCheck size={20} />
                        <div>
                          <strong>
                            0 detected raw PII bytes in {active ? 'the request' : 'the preview'}
                          </strong>
                          <span>
                            Verified against the local vault. Unrecognized PII may remain; inspect
                            before cloud use.
                          </span>
                        </div>
                      </div>
                      <div className="wire-status">
                        <span className="tiny-badge">
                          {active?.source === 'IN_CLOUD' ||
                          active?.sdkInferenceSource === 'in_cloud'
                            ? 'CLOUD RESPONSE CONFIRMED'
                            : active?.cloudAttempted
                              ? 'CLOUD-CAPABLE REQUEST ATTEMPTED'
                              : 'NO CLOUD REQUEST SENT'}
                        </span>
                        <span>
                          {active ? `${active.cloudCalls} session attempts` : 'Local preview'}
                        </span>
                      </div>
                      <p className="helper">
                        {active?.requestAttempted
                          ? 'Exact prompt passed to generateContent() for the latest main inference call, including any question. SDK transport adds its protocol envelope.'
                          : active
                            ? 'Prepared sanitized prompt. No model call was made in preview mode.'
                            : 'Candidate sanitized document. Run an audit to inspect the exact inference prompt.'}
                      </p>
                      <div className="proof-columns">
                        <div>
                          <h3>
                            <LockKeyhole size={14} /> Stayed on-device
                          </h3>
                          <div className="vault-list">
                            {(active?.redaction.vault ?? preview.vault).map((e) => (
                              <div key={e.token}>
                                <code>{e.token}</code>
                                <span>{e.value}</span>
                                <small>×{e.occurrences}</small>
                              </div>
                            ))}
                            {!preview.count && <p>No supported entity patterns detected.</p>}
                          </div>
                        </div>
                        <div>
                          <h3>
                            <Cloud size={14} />{' '}
                            {active?.requestAttempted
                              ? 'Exact sanitized request'
                              : active
                                ? 'Prepared sanitized request'
                                : 'Sanitized preview'}
                          </h3>
                          <pre className="payload">{active?.payload ?? preview.text}</pre>
                          <button
                            className="text-link"
                            onClick={() => void copy(active?.payload ?? preview.text, 'payload')}
                          >
                            <Copy size={13} />
                            {copied === 'payload' ? 'Copied' : 'Copy sanitized payload'}
                          </button>
                        </div>
                      </div>
                      <p className="helper">
                        The final audit tab shows locally re-hydrated text. Token mappings are never
                        included in a model request or Firestore record. “Prefer on-device” can fall
                        back to cloud, so it also receives sanitized input.
                      </p>
                    </div>
                  )}
                  {tab === 'summary' && (
                    <div className="summary-panel">
                      <div className="summary-heading">
                        <Cpu size={20} />
                        <div>
                          <h3>Quick local briefing</h3>
                          <span>
                            {active?.triageSource ?? 'LOCAL_RULE_FALLBACK'} ·{' '}
                            {online ? 'offline-capable path' : 'offline right now'}
                          </span>
                        </div>
                      </div>
                      <p className="briefing">
                        {active?.triage ??
                          'Run an audit to get a quick summary and clause explanations. In live mode, initial triage uses ONLY_ON_DEVICE; when unavailable, the deterministic scan is clearly labeled.'}
                      </p>
                      <div className="qa-intro">
                        <h3>Ask about this document</h3>
                        <p>
                          Single-turn questions use the same privacy shield and adaptive router. New
                          personal details in your question are redacted too.
                        </p>
                      </div>
                      <div className="suggested-questions">
                        {[
                          'What are the liability risks?',
                          'Explain the IP ownership clause.',
                          'How can I negotiate the renewal?',
                        ].map((q) => (
                          <button
                            key={q}
                            disabled={busy}
                            onClick={() => {
                              setQuestion('');
                              void run(text, q);
                            }}
                          >
                            {q}
                            <ArrowUpRight size={12} />
                          </button>
                        ))}
                      </div>
                      <div className="chat" aria-live="polite">
                        {messages.map((m, i) => (
                          <article key={i}>
                            <div className="chat-question">{m.question}</div>
                            <small>{m.source}</small>
                            <p>{m.answer}</p>
                            {m.integrityWarning && (
                              <p className="error" role="alert">
                                {m.integrityWarning}
                              </p>
                            )}
                          </article>
                        ))}
                      </div>
                      <form
                        className="question-form"
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (question.trim()) {
                            void run(text, question);
                            setQuestion('');
                          }
                        }}
                      >
                        <label className="sr-only" htmlFor="question">
                          Question about the document
                        </label>
                        <input
                          id="question"
                          placeholder="Ask a question about your document…"
                          value={question}
                          onChange={(e) => setQuestion(e.target.value)}
                          disabled={busy}
                          maxLength={4000}
                        />
                        <button disabled={busy || !question.trim()} aria-label="Send question">
                          {busy ? (
                            <LoaderCircle size={18} className="spin" />
                          ) : (
                            <ArrowRight size={18} />
                          )}
                        </button>
                      </form>
                    </div>
                  )}
                </div>
              </section>
            </div>
            <aside className="telemetry-stack">
              <section className="telemetry card">
                <div className="panel-heading">
                  <div>
                    <span className="live-dot" />
                    <h2>Trust monitor</h2>
                  </div>
                  <Activity size={15} />
                </div>
                <div className="telemetry-body">
                  <span className="small-label">ACTUAL INFERENCE SOURCE</span>
                  <div className={`source-badge ${active?.source === 'IN_CLOUD' ? 'cloud' : ''}`}>
                    {active?.source === 'IN_CLOUD' ? <Cloud size={17} /> : <Cpu size={17} />}{' '}
                    {active?.source ?? 'AWAITING AUDIT'}
                  </div>
                  <span className="sdk-value">
                    response.inferenceSource
                    <br />
                    <code>{active?.sdkInferenceSource ?? 'not returned / no SDK response'}</code>
                  </span>
                  <dl>
                    <div>
                      <dt>Latency</dt>
                      <dd>{active ? `${active.latencyMs.toLocaleString()} ms` : '—'}</dd>
                    </div>
                    <div>
                      <dt>PII shielded</dt>
                      <dd>
                        {active?.redaction.count ?? preview.count}
                        <span> entities</span>
                      </dd>
                    </div>
                    <div>
                      <dt>Detected PII in payload</dt>
                      <dd className="green-text">0 bytes</dd>
                    </div>
                    <div>
                      <dt>Cloud attempts</dt>
                      <dd>
                        {cloudCallCount()}
                        <span> / {policy.max_cloud_calls_per_session}</span>
                      </dd>
                    </div>
                  </dl>
                  <div className="mode-box">
                    <span className="small-label">ACTIVE INFERENCE MODE</span>
                    <code>{active ? modeLabel(active.mode) : 'NOT RUN YET'}</code>
                    <p>
                      {active?.routeReason ??
                        'Route chosen at runtime from sensitivity, task, connectivity, and Remote Config.'}
                    </p>
                  </div>
                  {[
                    ...(runtime?.diagnostics ?? runtimeDiagnostics),
                    ...(active?.diagnostics ?? []),
                  ].map((diagnostic, i) => (
                    <p className="fallback-note" key={i}>
                      {diagnosticNote(diagnostic)}
                    </p>
                  ))}
                  {active?.fallbackReason && (
                    <p className="fallback-note">{active.fallbackReason}</p>
                  )}
                </div>
              </section>
              <section className="device-card card">
                <div className="small-label">DEVICE & CONNECTION</div>
                <div className="device-status">
                  <Cpu size={16} />
                  <span>
                    Gemini Nano<small>Chrome Prompt API</small>
                  </span>
                  <span className={`status-dot ${nano === 'available' ? 'available' : ''}`} />
                </div>
                <p className="nano-state">{nano}</p>
                {nano === 'downloadable' && (
                  <button
                    className="secondary-button"
                    disabled={preparing || !runtime}
                    onClick={async () => {
                      if (!runtime) return;
                      setPreparing(true);
                      setDownloadProgress(0);
                      try {
                        await prepareOnDeviceModel(runtime.ai, setDownloadProgress);
                        setNano(await nanoAvailability());
                      } catch (err) {
                        setError(diagnosticNote(safeDiagnostic(err, 'init')));
                      } finally {
                        setPreparing(false);
                      }
                    }}
                  >
                    {preparing
                      ? `Preparing Nano ${Math.round(downloadProgress * 100)}%`
                      : 'Prepare / Download Nano'}
                  </button>
                )}
                {nano === 'downloadable' && !runtime && (
                  <p className="helper">Connect Firebase to prepare Nano.</p>
                )}
                {nano !== 'available' && (
                  <button className="text-link" onClick={() => setDrawer(true)}>
                    View setup guide <ArrowUpRight size={12} />
                  </button>
                )}
                <div className="device-status">
                  <ShieldCheck size={16} />
                  <span>
                    App Check<small>{runtime?.status.appCheck ?? 'Preview · not configured'}</small>
                  </span>
                </div>
                <div className="device-status">
                  <LockKeyhole size={16} />
                  <span>
                    Authentication<small>{runtime?.status.auth ?? 'Guest · local session'}</small>
                  </span>
                </div>
              </section>
              <section className="policy-card card">
                <div className="policy-title">
                  <h2>Remote policy</h2>
                  <button aria-label="View Remote Config policy" onClick={() => setDrawer(true)}>
                    <Settings2 size={14} />
                  </button>
                </div>
                <span className="policy-origin">
                  {runtime?.status.remoteConfig ?? 'Local defaults active'}
                </span>
                <dl>
                  <div>
                    <dt>Hybrid threshold</dt>
                    <dd>{policy.hybrid_char_threshold.toLocaleString()} chars</dd>
                  </div>
                  <div>
                    <dt>Strict PII shield</dt>
                    <dd>{policy.strict_pii_shield ? 'Enabled' : 'Base shield always on'}</dd>
                  </div>
                  <div>
                    <dt>Cloud model</dt>
                    <dd className="model-name">{policy.cloud_model_name}</dd>
                  </div>
                </dl>
              </section>
              <div className="trust-note">
                <ShieldCheck size={22} />
                <p>
                  <strong>A smaller cloud footprint.</strong> Names, accounts, and secrets stay
                  behind the bridge. Your context comes back together here.
                </p>
              </div>
            </aside>
          </div>
          <footer>
            <span>
              <span className="footer-logo">V—</span> Built by StudioForge
            </span>
            <span>
              Apache-2.0 <span className="footer-divider">/</span> #BuildHybridAI 2026{' '}
              <span className="footer-divider">/</span> Powered by Firebase AI Logic
            </span>
          </footer>
        </main>
      </div>
      <dialog
        ref={dialog}
        className="config-dialog"
        aria-labelledby="configuration-title"
        onCancel={() => setDrawer(false)}
        onClick={(e) => {
          if (e.target === dialog.current) setDrawer(false);
        }}
      >
        <div className="drawer-header">
          <div>
            <span className="eyebrow">CONNECT YOUR OWN PROJECT</span>
            <h2 id="configuration-title">Firebase & Hybrid Config</h2>
          </div>
          <button
            className="icon-button"
            aria-label="Close configuration"
            onClick={() => setDrawer(false)}
          >
            <X size={20} />
          </button>
        </div>
        <div className="drawer-body">
          <p>
            Already set up AI Logic? Paste your web app config below, add App Check, and connect.
            Settings are stored only in this browser’s localStorage. Documents and vault mappings
            are never stored.
          </p>
          <details>
            <summary>
              Firebase & Gemini Nano setup <ChevronDown size={13} />
            </summary>
            <ol>
              <li>Create a Firebase web app. Enable AI Logic with the Gemini Developer API.</li>
              <li>
                Enable anonymous Authentication and create Firestore. Deploy the included per-user
                rules.
              </li>
              <li>
                Register reCAPTCHA v3 for the web app, or use a local App Check debug token and
                register it in Firebase Console → App Check → Manage debug tokens.
              </li>
              <li>
                Chrome Desktop 139+: enable{' '}
                <code>chrome://flags/#prompt-api-for-gemini-nano-multimodal-input</code>, restart,
                and download Nano online before testing offline.
              </li>
              <li>
                For MV3, use a registered development debug token. Production extension attestation
                requires a trusted CustomProvider backend; reCAPTCHA remote scripts cannot run in an
                MV3 panel.
              </li>
            </ol>
            <a
              href="https://firebase.google.com/docs/ai-logic/hybrid/web/get-started"
              target="_blank"
              rel="noreferrer"
            >
              Official Firebase hybrid setup ↗
            </a>
          </details>
          <label className="small-label" htmlFor="paste-config">
            PASTE FIREBASE CONFIG JSON OR CONSOLE SNIPPET
          </label>
          <textarea
            id="paste-config"
            className="json-input"
            placeholder={'{"apiKey":"…","projectId":"…","appId":"…"}'}
            onChange={(e) => {
              if (!e.target.value.trim()) {
                setConfigInvalid(false);
                setConfigFeedback('');
                return;
              }
              try {
                const parsed = parseFirebaseConfigSnippet(e.target.value);
                setConfig(() => {
                  const next = emptyConfig();
                  for (const key of FIREBASE_FIELDS)
                    next[key] =
                      extension &&
                      (key === 'recaptchaSiteKey' || key === 'recaptchaEnterpriseSiteKey')
                        ? ''
                        : (parsed[key] ?? '');
                  return next;
                });
                setConfigFeedback(`Parsed ${Object.keys(parsed).length} Firebase fields`);
                setConfigInvalid(false);
              } catch (err) {
                setConfig(emptyConfig());
                setConfigFeedback(
                  err instanceof Error ? err.message : 'Invalid Firebase configuration',
                );
                setConfigInvalid(true);
              }
            }}
          />
          <p role="status">{configFeedback}</p>
          {extension && (
            <p className="helper">
              MV3 blocks remote reCAPTCHA scripts. Use a registered App Check debug token for this
              development extension.
            </p>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (configInvalid) return;
              try {
                saveConfig(
                  extension
                    ? { ...config, recaptchaSiteKey: '', recaptchaEnterpriseSiteKey: '' }
                    : config,
                );
                window.location.reload();
              } catch {
                setError('Browser storage is unavailable. Use environment configuration instead.');
              }
            }}
          >
            <div className="config-fields">
              {(Object.keys(config) as (keyof FirebaseConfig)[]).map((key) => (
                <label key={key}>
                  {key}
                  {['apiKey', 'projectId', 'appId'].includes(key) && ' *'}
                  <input
                    disabled={
                      extension &&
                      (key === 'recaptchaSiteKey' || key === 'recaptchaEnterpriseSiteKey')
                    }
                    required={['apiKey', 'projectId', 'appId'].includes(key)}
                    type={key === 'debugToken' || key === 'apiKey' ? 'password' : 'text'}
                    autoComplete="off"
                    value={config[key]}
                    onChange={(e) => {
                      setConfig((c) => ({ ...c, [key]: e.target.value.trim() }));
                      setConfigInvalid(false);
                      if (configInvalid) setConfigFeedback('');
                    }}
                  />
                </label>
              ))}
            </div>
            <p className="helper">
              Debug token: enter <code>true</code> to generate a token in the browser console, or
              paste a registered token. Keep debug builds private. Saving reloads this page and
              clears the in-memory document and report.
            </p>
            <button className="primary-button" disabled={configInvalid}>
              <ShieldCheck size={16} /> Save & connect Firebase
              <ArrowRight size={16} />
            </button>
          </form>
          <button
            className="text-link reset-config"
            onClick={() => {
              clearConfig();
              window.location.reload();
            }}
          >
            <RotateCcw size={13} /> Reset to environment settings
          </button>
          <section className="drawer-policy">
            <h3>Active Remote Config knobs</h3>
            <pre>{JSON.stringify(policy, null, 2)}</pre>
            <p className="helper">
              Strict mode adds a second residual-entity scan. Policy changes take effect for future
              requests. Base sanitization cannot be disabled by Remote Config.
            </p>
            <button
              className="secondary-button"
              onClick={() => void loadPolicy(runtime).then(setPolicy)}
            >
              Refresh remote policy
            </button>
          </section>
          <section className="history-section">
            <div>
              <h3>
                <History size={17} /> Sanitized Firestore history
              </h3>
              <button className="text-link" onClick={() => void refreshHistory()}>
                Refresh
              </button>
            </div>
            <p>{sync}</p>
            <span className="helper">
              Synced: fixed title, score, source, redaction count, fixed summary, timestamp. No raw
              title, document, vault, or generated prose.
            </span>
            {history.length ? (
              history.map((h) => (
                <article key={h.id}>
                  <strong>{h.docTitle}</strong>
                  <span>
                    {h.riskScore}/100 · {h.inferenceSource} · {h.piiRedactedCount} redactions
                  </span>
                  <small>{h.createdAt}</small>
                </article>
              ))
            ) : (
              <div className="history-empty">
                No synced audits. Guest and offline sessions stay local.
              </div>
            )}
          </section>
        </div>
      </dialog>
    </div>
  );
}
