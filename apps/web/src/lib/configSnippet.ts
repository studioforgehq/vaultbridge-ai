import type { FirebaseConfig } from './firebase';
export const FIREBASE_FIELDS = [
  'apiKey',
  'authDomain',
  'projectId',
  'appId',
  'messagingSenderId',
  'storageBucket',
  'recaptchaEnterpriseSiteKey',
  'recaptchaSiteKey',
  'debugToken',
] as const;
export function parseFirebaseConfigSnippet(raw: string): Partial<FirebaseConfig> {
  let cursor = 0;
  const skip = () => {
    const match = raw.slice(cursor).match(/^(?:\s+|\/\/[^\n]*(?:\n|$)|\/\*[\s\S]*?\*\/)+/);
    if (match) cursor += match[0].length;
  };
  const fail = (): never => {
    throw new Error(
      'Paste a Firebase config object with string values, comments, and optional trailing commas. Expressions are not supported.',
    );
  };
  const string = (): string => {
    const quote = raw[cursor++];
    let value = '';
    while (cursor < raw.length) {
      const c = raw[cursor++];
      if (c === quote) return value;
      if (c === '\n' || c === '\r') return fail();
      if (c !== '\\') {
        value += c;
        continue;
      }
      const escaped = raw[cursor++];
      const escapes: Record<string, string> = {
        n: '\n',
        r: '\r',
        t: '\t',
        b: '\b',
        f: '\f',
        '\\': '\\',
        '"': '"',
        "'": "'",
        '/': '/',
      };
      if (escaped === 'u' && /^[\da-f]{4}$/i.test(raw.slice(cursor, cursor + 4))) {
        value += String.fromCharCode(parseInt(raw.slice(cursor, cursor + 4), 16));
        cursor += 4;
      } else if (escaped in escapes) value += escapes[escaped];
      else return fail();
    }
    return fail();
  };
  skip();
  const declaration = raw.slice(cursor).match(/^(?:const|let|var)\s+firebaseConfig\s*=\s*/);
  if (declaration) cursor += declaration[0].length;
  if (raw[cursor++] !== '{') return fail();
  const output: Partial<FirebaseConfig> = {};
  const seen = new Set<string>();
  while (true) {
    skip();
    if (raw[cursor] === '}') {
      cursor++;
      break;
    }
    let key: string;
    if (raw[cursor] === '"' || raw[cursor] === "'") key = string();
    else {
      const match = raw.slice(cursor).match(/^[a-zA-Z_$][\w$]*/);
      if (!match) return fail();
      key = match[0];
      cursor += key.length;
    }
    if (seen.has(key)) return fail();
    seen.add(key);
    skip();
    if (raw[cursor++] !== ':') return fail();
    skip();
    if (raw[cursor] !== '"' && raw[cursor] !== "'") return fail();
    const value = string();
    for (const field of FIREBASE_FIELDS) if (field === key) output[field] = value;
    skip();
    if (raw[cursor] === '}') {
      cursor++;
      break;
    }
    if (raw[cursor++] !== ',') return fail();
  }
  skip();
  if (raw[cursor] === ';') {
    cursor++;
    skip();
  }
  if (cursor !== raw.length || !Object.keys(output).length) return fail();
  return output;
}
