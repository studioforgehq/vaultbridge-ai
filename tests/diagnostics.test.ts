import { describe, expect, it } from 'vitest';
import { AIError, AIErrorCode } from 'firebase/ai';
import { safeDiagnostic } from '../apps/web/src/lib/diagnostics';
describe('F08/G2 installed Firebase error compatibility', () => {
  it('preserves the real SDK unprefixed code and nested HTTP status', () => {
    const error = new AIError(
      AIErrorCode.API_NOT_ENABLED,
      'Firebase AI API disabled AIzaSyntheticSecret with document echo',
      { status: 403 },
    );
    const d = safeDiagnostic(error, 'inference');
    expect(d).toMatchObject({ code: 'api-not-enabled', httpStatus: 403 });
    expect(d.message).toContain('enabled APIs');
    expect(JSON.stringify(d)).not.toMatch(/AIza|document echo/);
  });
  it.each([
    new Error('Bearer secret private email@example.test'),
    { code: 'AIzaSyntheticPrivateToken', message: 'private document contents' },
    'private document contents',
  ])('never exposes arbitrary raw error content', (error) => {
    expect(JSON.stringify(safeDiagnostic(error, 'init'))).not.toMatch(
      /Bearer|email@example|AIza|private document/,
    );
  });
});
