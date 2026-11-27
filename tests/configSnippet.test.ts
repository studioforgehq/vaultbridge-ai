import { describe, expect, it } from 'vitest';
import { parseFirebaseConfigSnippet } from '../apps/web/src/lib/configSnippet';
describe('F07/G3 Firebase Console config parser', () => {
  it.each([
    '{"apiKey":"example-key","projectId":"demo","appId":"1:123:web:demo"}',
    'const firebaseConfig = { apiKey: "example-key", projectId: "demo", appId: "1:123:web:demo", };',
    "// Web app config\nconst firebaseConfig = { /* key */ apiKey: 'example-key', projectId: 'demo', appId: '1:123:web:demo', }; // end",
  ])('extracts whitelisted fields from %s', (raw) =>
    expect(parseFirebaseConfigSnippet(raw)).toEqual({
      apiKey: 'example-key',
      projectId: 'demo',
      appId: '1:123:web:demo',
    }),
  );
  it('ignores unknown string fields', () =>
    expect(parseFirebaseConfigSnippet('{projectId:"demo", evil:"ignored"}')).toEqual({
      projectId: 'demo',
    }));
  it.each([
    '{apiKey: alert("x")}',
    '{apiKey: `template`}',
    '{apiKey: "x", apiKey: "y"}',
    '{apiKey: "x"}; evil()',
    '{"apiKey":',
    '{other:"x"}',
    '{apiKey: window.secret}',
  ])('refuses expressions or malformed input %s', (raw) =>
    expect(() => parseFirebaseConfigSnippet(raw)).toThrow(),
  );
});
