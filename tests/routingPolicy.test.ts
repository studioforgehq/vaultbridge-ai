import { describe, it, expect } from 'vitest';
import {
  DEFAULT_POLICY,
  normalizePolicy,
  route,
  type UserMode,
  type Sensitivity,
  type Mode,
} from '../packages/core/src/routingPolicy';
const base = {
  policy: DEFAULT_POLICY,
  chars: 100,
  sensitivity: 'sensitive' as Sensitivity,
  online: true,
  override: 'auto' as UserMode,
  cloudCalls: 0,
  task: 'audit' as const,
};
describe('adaptive hybrid routing', () => {
  it('prefers device for short documents', () => expect(route(base).mode).toBe('prefer_on_device'));
  it('escalates long audits using threshold', () =>
    expect(route({ ...base, chars: 2400 }).mode).toBe('prefer_in_cloud'));
  it('honors updated Remote Config threshold', () =>
    expect(
      route({ ...base, chars: 1000, policy: { ...DEFAULT_POLICY, hybrid_char_threshold: 500 } })
        .mode,
    ).toBe('prefer_in_cloud'));
  it.each(['auto', 'local', 'cloud'] as const)(
    'offline is ONLY_ON_DEVICE even with %s override',
    (override) =>
      expect(route({ ...base, online: false, override, chars: 9000 }).mode).toBe('only_on_device'),
  );
  it('strict local override prevents cloud', () =>
    expect(route({ ...base, override: 'local', chars: 9000 }).cloudCapable).toBe(false));
  it('restricted Auto documents stay local', () =>
    expect(route({ ...base, sensitivity: 'restricted' }).mode).toBe('only_on_device'));
  it('explicit sanitized cloud override can escalate restricted documents', () =>
    expect(route({ ...base, sensitivity: 'restricted', override: 'cloud' }).mode).toBe(
      'prefer_in_cloud',
    ));
  it('budget prevents implicit prefer-on-device cloud fallback', () =>
    expect(route({ ...base, cloudCalls: 8 }).mode).toBe('only_on_device'));
  it('zero budget prohibits explicit cloud override', () =>
    expect(
      route({
        ...base,
        policy: { ...DEFAULT_POLICY, max_cloud_calls_per_session: 0 },
        override: 'cloud',
      }).cloudCapable,
    ).toBe(false));
  it('remote ONLY_ON_DEVICE is stronger than cloud override', () =>
    expect(
      route({
        ...base,
        override: 'cloud',
        policy: { ...DEFAULT_POLICY, default_inference_mode: 'only_on_device' },
      }).mode,
    ).toBe('only_on_device'));
  it.each(['prefer_in_cloud', 'only_in_cloud'] as Mode[])(
    'honors remote mode %s',
    (default_inference_mode) =>
      expect(route({ ...base, policy: { ...DEFAULT_POLICY, default_inference_mode } }).mode).toBe(
        default_inference_mode,
      ),
  );
  it('does not escalate a long question just because of document size', () =>
    expect(route({ ...base, chars: 9000, task: 'question' }).mode).toBe('prefer_on_device'));
  it('normalizes invalid knobs to safe local defaults', () => {
    expect(
      normalizePolicy({
        hybrid_char_threshold: NaN,
        default_inference_mode: 'invalid',
        strict_pii_shield: 'false',
        cloud_model_name: 'https://attacker.test',
      }),
    ).toEqual(DEFAULT_POLICY);
  });
  it('bounds valid numeric overrides', () => {
    const p = normalizePolicy({ hybrid_char_threshold: -100, max_cloud_calls_per_session: 9999 });
    expect(p.hybrid_char_threshold).toBe(100);
    expect(p.max_cloud_calls_per_session).toBe(100);
  });
});
