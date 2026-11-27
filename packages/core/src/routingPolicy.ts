export type Mode = 'prefer_on_device' | 'only_on_device' | 'prefer_in_cloud' | 'only_in_cloud';
export type UserMode = 'auto' | 'local' | 'cloud';
export type Sensitivity = 'standard' | 'sensitive' | 'restricted';
export interface Policy {
  hybrid_char_threshold: number;
  default_inference_mode: Mode;
  cloud_model_name: string;
  strict_pii_shield: boolean;
  max_cloud_calls_per_session: number;
}
export const DEFAULT_POLICY: Policy = {
  hybrid_char_threshold: 2400,
  default_inference_mode: 'prefer_on_device',
  cloud_model_name: 'gemini-3.5-flash-lite',
  strict_pii_shield: true,
  max_cloud_calls_per_session: 8,
};
const MODES: readonly string[] = [
  'prefer_on_device',
  'only_on_device',
  'prefer_in_cloud',
  'only_in_cloud',
];
export function normalizePolicy(input: Partial<Record<keyof Policy, unknown>>): Policy {
  const bounded = (value: unknown, fallback: number, min: number, max: number) =>
    typeof value === 'number' && Number.isFinite(value)
      ? Math.max(min, Math.min(max, Math.floor(value)))
      : fallback;
  return {
    hybrid_char_threshold: bounded(
      input.hybrid_char_threshold,
      DEFAULT_POLICY.hybrid_char_threshold,
      100,
      100000,
    ),
    max_cloud_calls_per_session: bounded(
      input.max_cloud_calls_per_session,
      DEFAULT_POLICY.max_cloud_calls_per_session,
      0,
      100,
    ),
    default_inference_mode:
      typeof input.default_inference_mode === 'string' &&
      MODES.includes(input.default_inference_mode)
        ? (input.default_inference_mode as Mode)
        : DEFAULT_POLICY.default_inference_mode,
    cloud_model_name:
      typeof input.cloud_model_name === 'string' &&
      /^gemini-[\w.-]{1,80}$/.test(input.cloud_model_name)
        ? input.cloud_model_name
        : DEFAULT_POLICY.cloud_model_name,
    strict_pii_shield:
      typeof input.strict_pii_shield === 'boolean' ? input.strict_pii_shield : true,
  };
}
export function route(input: {
  policy: Policy;
  chars: number;
  sensitivity: Sensitivity;
  online: boolean;
  override: UserMode;
  cloudCalls: number;
  task: 'audit' | 'question' | 'summary';
}): { mode: Mode; reason: string; cloudCapable: boolean } {
  const { policy, chars, sensitivity, online, override, cloudCalls, task } = input;
  let mode: Mode = policy.default_inference_mode;
  let reason = 'Local-first inference; sanitized cloud fallback is permitted.';
  if (
    !online ||
    override === 'local' ||
    policy.default_inference_mode === 'only_on_device' ||
    cloudCalls >= policy.max_cloud_calls_per_session ||
    (sensitivity === 'restricted' && override !== 'cloud')
  ) {
    mode = 'only_on_device';
    reason = !online
      ? 'Offline: all document processing stays on this device.'
      : override === 'local'
        ? 'Strict on-device override.'
        : cloudCalls >= policy.max_cloud_calls_per_session
          ? 'Session cloud budget reached.'
          : sensitivity === 'restricted'
            ? 'Restricted sensitivity stays on-device in Auto.'
            : 'Remote policy requires on-device inference.';
  } else if (override === 'cloud' || (task === 'audit' && chars >= policy.hybrid_char_threshold)) {
    mode = policy.default_inference_mode === 'only_in_cloud' ? 'only_in_cloud' : 'prefer_in_cloud';
    reason =
      override === 'cloud'
        ? 'Requested deep audit, with sanitized input only.'
        : 'Multi-clause document exceeds the hybrid threshold.';
  }
  return { mode, reason, cloudCapable: mode !== 'only_on_device' };
}
