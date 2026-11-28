export interface Diagnostic {
  stage: 'triage' | 'inference' | 'validation' | 'init' | 'appcheck';
  code: string;
  httpStatus?: number;
  message: string;
}
// SDK messages can echo entire prompts. Only known actionable categories cross this boundary.
export function safeDiagnostic(error: unknown, stage: Diagnostic['stage']): Diagnostic {
  const record = error && typeof error === 'object' ? (error as Record<string, unknown>) : {};
  const raw = typeof record.message === 'string' ? record.message : '';
  const candidate =
    typeof record.code === 'string'
      ? record.code
      : typeof record.name === 'string'
        ? record.name
        : '';
  const sdkCodes = new Set([
    'error',
    'request-error',
    'response-error',
    'fetch-error',
    'session-closed',
    'invalid-content',
    'api-not-enabled',
    'already-initialized',
    'invalid-schema',
    'no-api-key',
    'no-app-id',
    'no-model',
    'no-project-id',
    'parse-failed',
    'unsupported',
  ]);
  const knownCode = sdkCodes.has(candidate)
    ? candidate
    : candidate.match(
        /^(?:AIError|NotSupportedError|InvalidStateError|OperationError|QuotaExceededError|AbortError|TimeoutError|SyntaxError|(?:ai|auth|appCheck|remoteconfig)\/[a-z-]{1,60})$/,
      )?.[0];
  const details =
    record.customErrorData && typeof record.customErrorData === 'object'
      ? (record.customErrorData as Record<string, unknown>)
      : {};
  const status =
    typeof details.status === 'number'
      ? details.status
      : typeof record.status === 'number'
        ? record.status
        : typeof record.httpStatus === 'number'
          ? record.httpStatus
          : Number(raw.match(/\b(400|401|403|404|408|429|500|502|503|504)\b/)?.[1]);
  const message =
    stage === 'validation'
      ? 'Model response could not be validated.'
      : /app.?check|attestation/i.test(raw + candidate)
        ? 'App Check attestation failed; verify registration and token.'
        : /api.?key|credential|unauthorized|permission/i.test(raw)
          ? 'Credentials or permissions rejected; check Firebase setup.'
          : /quota|rate.?limit|429/i.test(raw + candidate)
            ? 'On-device context limit or service quota reached; try a shorter selection or an allowed cloud route.'
            : /not.?supported|nano|session|on.device|language.?model/i.test(raw + candidate)
              ? 'On-device model failed; prepare Nano or use an allowed cloud route.'
              : /timed? ?out|timeout/i.test(raw + candidate)
                ? 'Request timed out; check connection and model readiness.'
                : /not.?found|404|model/i.test(raw)
                  ? 'Model unavailable; verify the configured model and enabled API.'
                  : /disabled|service|api-not-enabled/i.test(raw + candidate)
                    ? 'Firebase service unavailable; verify enabled APIs.'
                    : 'Request failed; check Firebase configuration and connection.';
  return {
    stage,
    code: knownCode ?? 'request-failed',
    ...(status >= 400 && status <= 599 ? { httpStatus: status } : {}),
    message,
  };
}
export function diagnosticNote(d: Diagnostic): string {
  return `${d.stage}: ${d.code}${d.httpStatus ? ` (HTTP ${d.httpStatus})` : ''}. ${d.message}`;
}
