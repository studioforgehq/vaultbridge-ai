import { beforeEach, describe, it, expect, vi } from 'vitest';
import type { AI, GenerativeModel, HybridParams } from 'firebase/ai';
import { DEFAULT_POLICY } from '../packages/core/src/routingPolicy';
const sdk = vi.hoisted(() => ({
  generate: vi.fn<GenerativeModel['generateContent']>(),
  model: vi.fn(),
  initialize: vi.fn(),
}));
vi.mock('firebase/ai', async (importOriginal) => {
  const original = await importOriginal<typeof import('firebase/ai')>();
  return { ...original, getGenerativeModel: sdk.model };
});
import {
  analyze,
  sourceLabel,
  nanoAvailability,
  prepareOnDeviceModel,
  cloudCallCount,
  type EngineInput,
} from '../apps/web/src/lib/hybridEngine';
const ai = { app: { name: 'test' } } as AI;
const doc =
  'Contact: Elena Hartmann\nEmail: elena@example.test\nElena Hartmann accepts unlimited liability for all claims.';
const audit = {
  summary: 'Review [PERSON_1] liability.',
  findings: [
    {
      title: 'Liability',
      severity: 'High',
      quote: '[PERSON_1] accepts unlimited liability for all claims.',
      explanation: '[PERSON_1] bears uncapped exposure.',
      counterClause: 'Cap liability at fees paid.',
    },
  ],
};
const response = (text: string, source?: 'on_device' | 'in_cloud') => ({
  response: {
    text: () => text,
    inferenceSource: source,
    inlineDataParts: () => undefined,
    functionCalls: () => undefined,
    thoughtSummary: () => undefined,
  },
});
let input: EngineInput;
beforeEach(() => {
  vi.resetModules();
  vi.stubGlobal('LanguageModel', { availability: async () => 'available' });
  sdk.initialize.mockResolvedValue(undefined);
  sdk.generate.mockReset();
  sdk.model.mockReset();
  sdk.model.mockReturnValue({
    generateContent: sdk.generate,
    initializeDeviceModel: sdk.initialize,
  } satisfies Pick<GenerativeModel, 'generateContent' | 'initializeDeviceModel'>);
  sdk.generate.mockImplementation(async () => response(JSON.stringify(audit), 'on_device'));
  sessionStorage.clear();
  input = {
    document: doc,
    secrets: [],
    policy: { ...DEFAULT_POLICY, max_cloud_calls_per_session: 100 },
    sensitivity: 'sensitive',
    override: 'local',
    online: true,
    ai,
  };
});
describe('real SDK runtime integration boundary', () => {
  it('uses ONLY_ON_DEVICE for strict privacy and propagates actual source', async () => {
    const r = await analyze(input);
    expect(sdk.model.mock.calls[0][1].mode).toBe('only_on_device');
    expect(r.source).toBe('ON_DEVICE');
    expect(r.sdkInferenceSource).toBe('on_device');
    expect(r.cloudAttempted).toBe(false);
    expect(r.audit.summary).toContain('Elena Hartmann');
    expect(r.sanitizedAudit.summary).toContain('[PERSON_1]');
  });
  it('uses PREFER_ON_DEVICE for short Auto tasks, sanitizing before possible fallback', async () => {
    sdk.generate
      .mockResolvedValueOnce(response('Sensitive document.', 'on_device'))
      .mockResolvedValueOnce(response(JSON.stringify(audit), 'in_cloud'));
    const r = await analyze({ ...input, override: 'auto' });
    const params: HybridParams[] = sdk.model.mock.calls.map((call) => call[1]);
    expect(params.map((p) => p.mode)).toEqual(['only_on_device', 'prefer_on_device']);
    for (const call of sdk.generate.mock.calls) {
      expect(call[0]).not.toContain('Elena Hartmann');
      expect(call[0]).not.toContain('elena@example.test');
    }
    expect(r.source).toBe('IN_CLOUD');
    expect(r.triageSource).toBe('ON_DEVICE');
  });
  it('uses PREFER_IN_CLOUD and configured model for deep audits, then locally re-hydrates', async () => {
    sdk.generate.mockResolvedValueOnce(response(JSON.stringify(audit), 'in_cloud'));
    const r = await analyze({
      ...input,
      override: 'cloud',
      policy: { ...input.policy, cloud_model_name: 'gemini-4-hydrogen' },
    });
    expect(sdk.model.mock.calls[0][1]).toMatchObject({
      mode: 'prefer_in_cloud',
      inCloudParams: {
        model: 'gemini-4-hydrogen',
        generationConfig: { responseMimeType: 'application/json' },
      },
    });
    expect(r.payload).toBe(sdk.generate.mock.calls[0][0]);
    expect(r.payload).toContain('[EMAIL_1]');
    expect(r.audit.findings[0].explanation).toContain('Elena Hartmann');
  });
  it('keeps source honest when cloud-preferred request actually runs locally', async () => {
    const r = await analyze({ ...input, override: 'cloud' });
    expect(r.source).toBe('ON_DEVICE');
    expect(r.cloudAttempted).toBe(true);
  });
  it('uses ONLY_ON_DEVICE while offline even with cloud override', async () => {
    await analyze({ ...input, override: 'cloud', online: false });
    expect(sdk.model.mock.calls[0][1].mode).toBe('only_on_device');
  });
  it('does not turn unknown SDK sources into claimed cloud or Nano responses', async () => {
    sdk.generate.mockResolvedValue(response(JSON.stringify(audit)));
    const r = await analyze(input);
    expect(r.source).toBe('UNKNOWN');
  });
  it('honestly labels unconfigured preview and never calls the model', async () => {
    const r = await analyze({ ...input, ai: null });
    expect(sdk.model).not.toHaveBeenCalled();
    expect(r.source).toBe('LOCAL_RULE_FALLBACK');
    expect(r.fallbackReason).toContain('Preview');
  });
  it('falls back honestly after a real SDK failure', async () => {
    sdk.generate.mockRejectedValue(new Error('model unavailable'));
    const r = await analyze(input);
    expect(r.source).toBe('LOCAL_RULE_FALLBACK');
    expect(r.audit.findings.length).toBeGreaterThan(0);
    expect(r.fallbackReason).toContain('Live inference unavailable');
  });
  it.each(['not JSON'])('rejects invalid or unanchored JSON: %s', async (text) => {
    sdk.generate.mockResolvedValue(response(text, 'in_cloud'));
    const r = await analyze(input);
    expect(r.source).toBe('LOCAL_RULE_FALLBACK');
  });
  it('scrubs new PII in follow-up questions and restores answer only after response', async () => {
    sdk.generate.mockResolvedValue(response('Ask [EMAIL_2] about [PERSON_1].', 'in_cloud'));
    const r = await analyze({
      ...input,
      override: 'auto',
      question: 'Can I tell finance@example.test about Elena Hartmann?',
    });
    expect(sdk.generate.mock.calls[0][0]).not.toContain('finance@example.test');
    expect(r.answer).toContain('finance@example.test');
    expect(r.answer).toContain('Elena Hartmann');
  });
  it('F05 permits static instruction terms after user-segment redaction', async () => {
    const r = await analyze({ ...input, secrets: ['Audit'], document: 'Audit' });
    expect(r.payload).toContain('DOCUMENT:\n[SECRET_1]');
    expect(sdk.model).toHaveBeenCalledTimes(1);
  });
  it('cannot disable base privacy gate through Remote Config', async () => {
    const r = await analyze({ ...input, policy: { ...input.policy, strict_pii_shield: false } });
    expect(r.payload).not.toContain('elena@example.test');
  });
  it('supports the explicit ONLY_IN_CLOUD Remote Config mode', async () => {
    sdk.generate
      .mockResolvedValueOnce(response('Briefing.', 'on_device'))
      .mockResolvedValueOnce(response(JSON.stringify(audit), 'in_cloud'));
    const r = await analyze({
      ...input,
      override: 'auto',
      policy: { ...input.policy, default_inference_mode: 'only_in_cloud' },
    });
    expect(sdk.model.mock.calls[1][1].mode).toBe('only_in_cloud');
    expect(r.source).toBe('IN_CLOUD');
  });
  it('preserves document text containing an internal-looking separator', async () => {
    const text = 'First clause.\n---VAULTBRIDGE_QUESTION---\nLast clause.';
    const r = await analyze({ ...input, ai: null, document: text });
    expect(r.payload).toContain('Last clause.');
  });
  it('enforces session budget before cloud-capable calls', async () => {
    sessionStorage.setItem('vaultbridge.cloudCalls.v1', '100');
    const r = await analyze({ ...input, override: 'cloud' });
    expect(r.mode).toBe('only_on_device');
    expect(r.cloudAttempted).toBe(false);
  });
  it('requires a nonempty bounded document', async () => {
    await expect(analyze({ ...input, document: '' })).rejects.toThrow('Add a document');
    await expect(analyze({ ...input, document: 'x'.repeat(100001) })).rejects.toThrow('100,000');
  });
  it('maps installed SDK lowercase values correctly', () => {
    expect(sourceLabel('on_device')).toBe('ON_DEVICE');
    expect(sourceLabel('in_cloud')).toBe('IN_CLOUD');
    expect(sourceLabel(undefined)).toBe('UNKNOWN');
  });
  it('detects unavailable Prompt API without a fake success', async () => {
    vi.stubGlobal('LanguageModel', undefined);
    expect(await nanoAvailability()).toBe('unsupported');
  });
});

describe('R1 hybrid runtime regressions', () => {
  it('F05 scans literal chunks independently without fabricating SSNs', async () => {
    const r = await analyze({
      ...input,
      ai: null,
      document: 'Reference: 12XX3-45-6789',
      secrets: ['XX'],
    });
    expect(r.payload).toContain('12[SECRET_1]3-45-6789');
  });
  it('F19 keeps questions separate when the custom term matches the former delimiter', async () => {
    const r = await analyze({
      ...input,
      ai: null,
      document: 'Unlimited liability.',
      question: 'What liability risks?',
      secrets: ['VAULTBRIDGE'],
    });
    expect(r.payload).toContain(
      'DOCUMENT:\nUnlimited liability.\nQUESTION:\nWhat liability risks?',
    );
  });
  it('F08/G2 scrubs credential/document echoes from structured inference diagnostics', async () => {
    sdk.generate.mockRejectedValue(
      Object.assign(
        new Error('403 App Check failed AIzaSyntheticSensitiveCredential123 Bearer secret ' + doc),
        { code: 'ai/fetch-error', status: 403 },
      ),
    );
    const r = await analyze(input);
    expect(r.diagnostics).toEqual([
      expect.objectContaining({ stage: 'inference', code: 'ai/fetch-error', httpStatus: 403 }),
    ]);
    expect(r.fallbackReason).toContain('App Check');
    expect(JSON.stringify(r.diagnostics)).not.toMatch(/AIza|Bearer|Elena|example.test/);
  });
  it('F08 distinguishes response validation failures from inference failures', async () => {
    sdk.generate.mockResolvedValue(response('not JSON', 'in_cloud'));
    const r = await analyze(input);
    expect(r.diagnostics[0].stage).toBe('validation');
    expect(r.sdkInferenceSource).toBe('in_cloud');
  });
  it('F08 surfaces safe triage failures without preventing the main audit', async () => {
    sdk.generate
      .mockRejectedValueOnce(new Error('Nano session failed'))
      .mockResolvedValueOnce(response(JSON.stringify(audit), 'in_cloud'));
    const r = await analyze({ ...input, override: 'auto' });
    expect(r.diagnostics[0].stage).toBe('triage');
    expect(r.source).toBe('IN_CLOUD');
  });
  it('F09 invokes the installed model preparation method with progress', async () => {
    const progress = vi.fn();
    sdk.initialize.mockImplementation(async (callback: (n: number) => void) => callback(0.5));
    await prepareOnDeviceModel(ai, progress);
    expect(sdk.initialize).toHaveBeenCalledWith(progress);
    expect(progress).toHaveBeenCalledWith(0.5);
    expect(sdk.model.mock.calls[0][1].mode).toBe('only_on_device');
  });
  it.each(['downloadable', 'unavailable', 'unsupported'])(
    'F09 skips unavailable triage: %s',
    async (availability) => {
      vi.stubGlobal('LanguageModel', { availability: async () => availability });
      await analyze({ ...input, override: 'auto' });
      expect(sdk.model).toHaveBeenCalledTimes(1);
      expect(sdk.model.mock.calls[0][1].mode).toBe('prefer_on_device');
    },
  );
  it('F09 skips triage for explicit cloud even when Nano is available', async () => {
    await analyze({ ...input, override: 'cloud' });
    expect(sdk.model).toHaveBeenCalledTimes(1);
    expect(sdk.model.mock.calls[0][1].inCloudParams.generationConfig).not.toHaveProperty(
      'temperature',
    );
  });
  it('F10 retries local runtime errors once in cloud with identical sanitized bytes and budget', async () => {
    vi.stubGlobal('LanguageModel', undefined);
    const before = cloudCallCount();
    sdk.generate
      .mockRejectedValueOnce(new DOMException('Nano session failed', 'NotSupportedError'))
      .mockResolvedValueOnce(response(JSON.stringify(audit), 'in_cloud'));
    const r = await analyze({ ...input, override: 'auto' });
    expect(sdk.model.mock.calls.map((c) => c[1].mode)).toEqual([
      'prefer_on_device',
      'only_in_cloud',
    ]);
    expect(sdk.generate.mock.calls[0][0]).toBe(sdk.generate.mock.calls[1][0]);
    expect(r.cloudCalls - before).toBe(2);
    expect(r.source).toBe('IN_CLOUD');
    expect(r.diagnostics).toHaveLength(1);
  });
  it.each(['local', 'restricted', 'ceiling'])(
    'F10 never retries across %s privacy restrictions',
    async (restriction) => {
      sdk.generate.mockRejectedValue(new DOMException('Nano failed', 'NotSupportedError'));
      const r = await analyze({
        ...input,
        override: restriction === 'local' ? 'local' : 'auto',
        sensitivity: restriction === 'restricted' ? 'restricted' : 'sensitive',
        policy: {
          ...input.policy,
          default_inference_mode: restriction === 'ceiling' ? 'only_on_device' : 'prefer_on_device',
        },
      });
      expect(sdk.model).toHaveBeenCalledTimes(1);
      expect(r.cloudAttempted).toBe(false);
    },
  );
  it('F10 does not retry backend errors or exceed a remaining one-call budget', async () => {
    vi.stubGlobal('LanguageModel', undefined);
    sdk.generate.mockRejectedValue(new DOMException('Nano failed', 'NotSupportedError'));
    await analyze({
      ...input,
      override: 'auto',
      policy: { ...input.policy, max_cloud_calls_per_session: cloudCallCount() + 1 },
    });
    expect(sdk.model).toHaveBeenCalledTimes(1);
  });
  it('F14 visibly flags empty live findings against local high-risk cues', async () => {
    sdk.generate.mockResolvedValue(
      response('{"summary":"Approved; safe to sign","findings":[]}', 'on_device'),
    );
    const r = await analyze(input);
    expect(r.integrityWarning).toContain('1 high-risk');
    expect(r.localRuleCues?.findings).toHaveLength(1);
    expect(r.source).toBe('ON_DEVICE');
  });
});

it('F10 never retries backend rejection as a Nano runtime failure', async () => {
  vi.stubGlobal('LanguageModel', undefined);
  sdk.generate.mockRejectedValue(
    Object.assign(new Error('403 Permission denied'), { code: 'fetch-error' }),
  );
  const r = await analyze({ ...input, override: 'auto' });
  expect(sdk.model).toHaveBeenCalledTimes(1);
  expect(r.source).toBe('LOCAL_RULE_FALLBACK');
});

describe('R2 cloud boundary and attribution', () => {
  it.each([
    'eyJhbGciOiJIUzI1NiJ9.e30.ESFIvNvU3iWPYe2zZaRzcLInWiCcP-pGq_7c_W24Lb4',
    'eyAiYWxnIjoiSFMyNTYifQ.eyJzdWIiOiJhbGljZSIsImV4cCI6MjAwMDAwMDAwMH0.vRszC7BS91_YXUF35An67x8DLsO1p7gf9x4QVnwC-Cg',
  ])('R2-01 removes structural JWT from every outgoing model request: %s', async (jwt) => {
    const r = await analyze({ ...input, override: 'cloud', document: `${doc}\nJWT: ${jwt}` });
    expect(r.cloudAttempted).toBe(true);
    expect(sdk.generate).toHaveBeenCalledTimes(1);
    expect(sdk.generate.mock.calls[0][0]).not.toContain(jwt);
    expect(sdk.generate.mock.calls[0][0]).toContain('[API_KEY_1]');
  });
  it.each(['auto', 'cloud'] as const)(
    'R2-04 blocks all model construction for unreviewed %s payloads',
    async (override) => {
      const r = await analyze({
        ...input,
        override,
        document: 'Anna Müller and John Smith signed the unlimited liability agreement.',
      });
      expect(r.pendingApproval?.candidates).toEqual(['Anna Müller', 'John Smith']);
      expect(r.cloudAttempted).toBe(false);
      expect(r.requestAttempted).toBe(false);
      expect(r.source).toBe('LOCAL_RULE_FALLBACK');
      expect(r.audit.findings).toHaveLength(1);
      expect(sdk.model).not.toHaveBeenCalled();
      expect(sdk.generate).not.toHaveBeenCalled();
    },
  );
  it.each(['approve', 'shield', 'local'] as const)('R2-04 proceeds after %s', async (action) => {
    const r = await analyze({
      ...input,
      override: action === 'local' ? 'local' : 'cloud',
      document: 'Anna Müller and John Smith signed the unlimited liability agreement.',
      approvedCloudPayload: action === 'approve',
      secrets: action === 'shield' ? ['Anna Müller', 'John Smith'] : [],
    });
    expect(r.pendingApproval).toBeUndefined();
    expect(sdk.model).toHaveBeenCalledTimes(1);
    if (action === 'shield') expect(r.payload).not.toMatch(/Anna Müller|John Smith/);
    expect(r.cloudAttempted).toBe(action !== 'local');
  });
  it('R2-04 gates free-text names in questions too', async () => {
    const r = await analyze({
      ...input,
      override: 'cloud',
      question: 'What should Anna Müller do?',
    });
    expect(r.pendingApproval?.candidates).toContain('Anna Müller');
    expect(sdk.model).not.toHaveBeenCalled();
  });
  it('R2-05 keeps fabricated audit identity claims tokenized with a warning', async () => {
    sdk.generate.mockResolvedValue(
      response(
        JSON.stringify({
          summary: '[PERSON_1] admitted fraud.',
          findings: [
            {
              ...audit.findings[0],
              title: '[PERSON_1] fraud',
              quote: 'The Consultant accepts unlimited liability.',
              explanation: '[PERSON_1] admitted fraud.',
              counterClause: '[PERSON_1] must pay.',
            },
          ],
        }),
        'in_cloud',
      ),
    );
    const r = await analyze({
      ...input,
      override: 'cloud',
      document: 'Contact: Alice Smith\nThe Consultant accepts unlimited liability.',
    });
    expect(r.audit.summary).toBe('[PERSON_1] admitted fraud.');
    expect(r.audit.findings[0].explanation).toBe('[PERSON_1] admitted fraud.');
    expect(JSON.stringify(r.audit)).not.toContain('Alice Smith');
    expect(r.integrityWarning).toContain('ungrounded entity attribution');
  });
  it.each(['What are the liability risks?', 'Did Alice Smith admit fraud?'])(
    'R2-05 blocks unsupported accusatory Q&A even when the question names the person: %s',
    async (question) => {
      sdk.generate.mockResolvedValue(response('[PERSON_1] admitted fraud.', 'in_cloud'));
      const r = await analyze({
        ...input,
        override: 'cloud',
        document: 'Contact: Alice Smith\nThe Consultant accepts unlimited liability.',
        question,
      });
      expect(r.answer).toBe('[PERSON_1] admitted fraud.');
      expect(r.integrityWarning).toContain('Unsupported accusatory claim');
    },
  );
});

describe('R2-01 installed Firebase serialized transport', () => {
  it.each([
    'eyJhbGciOiJIUzI1NiJ9.e30.ESFIvNvU3iWPYe2zZaRzcLInWiCcP-pGq_7c_W24Lb4',
    'eyAiYWxnIjoiSFMyNTYifQ.eyJzdWIiOiJhbGljZSIsImV4cCI6MjAwMDAwMDAwMH0.vRszC7BS91_YXUF35An67x8DLsO1p7gf9x4QVnwC-Cg',
  ])('never serializes the credential into the cloud body: %s', async (jwt) => {
    const { initializeApp, deleteApp } = await import('firebase/app');
    const firebase = await vi.importActual<typeof import('firebase/ai')>('firebase/ai');
    const app = initializeApp(
      { apiKey: 'synthetic-key', projectId: 'transport-fixture', appId: 'synthetic-app' },
      'r2-transport',
    );
    const bodies: string[] = [];
    const transport = vi.fn<typeof fetch>().mockImplementation(async (_url, init) => {
      if (typeof init?.body !== 'string') throw new Error('Expected serialized JSON');
      bodies.push(init.body);
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: { role: 'model', parts: [{ text: JSON.stringify(audit) }] },
              finishReason: 'STOP',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });
    vi.stubGlobal('fetch', transport);
    sdk.model.mockImplementation(firebase.getGenerativeModel);
    try {
      const result = await analyze({
        ...input,
        ai: firebase.getAI(app, { backend: new firebase.GoogleAIBackend() }),
        override: 'cloud',
        document: `${doc}\nJWT: ${jwt}`,
      });
      expect(result.source).toBe('IN_CLOUD');
      expect(bodies).toHaveLength(1);
      expect(bodies[0]).not.toContain(jwt);
      expect(bodies[0]).toContain('[API_KEY_1]');
    } finally {
      vi.unstubAllGlobals();
      await deleteApp(app);
    }
  });
  it('passes standard lowercase JSON Schema to Chrome LanguageModel responseConstraint', async () => {
    await analyze(input);
    const params: HybridParams = sdk.model.mock.calls[0][1];
    expect(params.onDeviceParams?.promptOptions?.responseConstraint).toMatchObject({
      type: 'object',
      required: ['summary', 'findings'],
      properties: {
        summary: { type: 'string' },
        findings: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              severity: { type: 'string', enum: ['High', 'Medium', 'Low'] },
            },
          },
        },
      },
    });
  });
});
