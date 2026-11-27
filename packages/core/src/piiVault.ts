export type EntityType =
  | 'PERSON'
  | 'EMAIL'
  | 'PHONE'
  | 'IBAN'
  | 'TAX_ID'
  | 'AMOUNT'
  | 'COMPANY'
  | 'API_KEY'
  | 'SECRET'
  | 'CARD'
  | 'ADDRESS';
export interface VaultEntry {
  token: string;
  value: string;
  type: EntityType;
  occurrences: number;
  caseSensitive?: boolean;
}
export interface Redaction {
  text: string;
  vault: VaultEntry[];
  count: number;
}
export interface SegmentRedaction extends Redaction {
  segments: string[];
}
interface Candidate {
  start: number;
  end: number;
  value: string;
  type: EntityType;
  priority: number;
  caseSensitive?: boolean;
}
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const TOKEN_PATTERN =
  /\[(?:PERSON|EMAIL|PHONE|IBAN|TAX_ID|AMOUNT|COMPANY|API_KEY|SECRET|CARD|ADDRESS)_\d+\]/g;
const patterns: [EntityType, RegExp][] = [
  ['API_KEY', /-----BEGIN ([A-Z0-9 ]*PRIVATE KEY)-----[\s\S]*?-----END \1-----/g],
  [
    'API_KEY',
    /\b(?:ssh-(?:rsa|ed25519|dss)|ecdsa-sha2-nistp\d+)\s+[A-Za-z0-9+/=]{16,}(?:[ \t]+\S+)?/g,
  ],
  ['API_KEY', /\b(?:Authorization:[ \t]*)?Bearer[ \t]+[A-Za-z0-9_~+/.=-]{6,}/gi],
  ['API_KEY', /\b(?:sk|rk|pk)_(?:live|test)_[A-Za-z0-9]{12,}\b/g],
  ['EMAIL', /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi],
  [
    'TAX_ID',
    /\b\d{3}-\d{2}-\d{4}\b|\b\d{2}-\d{7}\b|\b(?:CHE[- ]?\d{3}[. ]?\d{3}[. ]?\d{3}(?:[ \t]?(?:MWST|TVA|IVA))?|FR[A-HJ-NP-Z0-9]{2}\d{9}|ATU\d{8}|DE\d{9}|GB\d{9}(?:\d{3})?|BE[01]\d{9}|NL\d{9}B\d{2}|IT\d{11}|ES[A-Z0-9]\d{7}[A-Z0-9]|PT\d{9}|IE\d[A-Z0-9]\d{5}[A-Z]{1,2}|LU\d{8}|DK\d{8}|FI\d{8}|SE\d{12}|PL\d{10}|CZ\d{8,10}|SK\d{10}|HU\d{8}|RO\d{2,10}|BG\d{9,10}|EL\d{9}|HR\d{11}|SI\d{8}|EE\d{9}|LV\d{11}|LT(?:\d{9}|\d{12})|MT\d{8}|CY\d{8}[A-Z])\b/gi,
  ],
  [
    'API_KEY',
    /\b(?:sk-(?:proj-)?[A-Za-z0-9_-]{12,}|AIza[A-Za-z0-9_-]{20,}|AKIA[A-Z0-9]{16}|gh[pousr]_[A-Za-z0-9]{20,})\b/g,
  ],
  [
    'PHONE',
    /(?<![\w])(?:\+\d{1,3}[ .()-]*)?(?:\(\d{2,4}\)[ .-]*|\d{2,4}[ .-])\d{3}[ .-]\d{2,4}(?:[ .-]\d{2,4})?(?![\w])/g,
  ],
  ['PHONE', /\+[1-9]\d{7,14}\b/g],
  [
    'AMOUNT',
    /(?:[$€£]\s?\d[\d,'’]*(?:\.\d{1,2})?(?:\s?(?:USD|EUR|CHF|GBP))?|\b(?:USD|EUR|CHF|GBP)\s?\d[\d,'’]*(?:\.\d{1,2})?|\b\d[\d,'’]*(?:\.\d{1,2})?\s?(?:USD|EUR|CHF|GBP)\b)/g,
  ],
];
// JOSE detection depends on decoded structure, never a particular JSON serialization.
function decodeBase64url(segment: string): string {
  if (!/^[A-Za-z0-9_-]*$/.test(segment) || segment.length % 4 === 1)
    throw new Error('Invalid base64url');
  return atob(segment.replace(/-/g, '+').replace(/_/g, '/'));
}
function validJose(value: string): boolean {
  const segments = value.split('.');
  if (segments.length !== 3 && segments.length !== 5) return false;
  try {
    const header: unknown = JSON.parse(decodeBase64url(segments[0]));
    if (!header || typeof header !== 'object' || Array.isArray(header)) return false;
    const fields = header as Record<string, unknown>;
    if (
      !['alg', 'typ', 'enc', 'kid', 'jku', 'jwk', 'x5u', 'x5c', 'cty', 'crit'].some((key) =>
        Object.hasOwn(fields, key),
      )
    )
      return false;
    for (const segment of segments.slice(1)) decodeBase64url(segment);
    if (segments.length === 5) return !!segments[2] && !!segments[3] && segments[4].length >= 8;
    return !!segments[1] && (segments[2].length >= 8 || (fields.alg === 'none' && !segments[2]));
  } catch {
    return false;
  }
}
// ISO-13616 national lengths. Unknown countries are not treated as valid IBANs.
const ibanLengths: Record<string, number> = {
  AD: 24,
  AE: 23,
  AL: 28,
  AT: 20,
  AZ: 28,
  BA: 20,
  BE: 16,
  BG: 22,
  BH: 22,
  BR: 29,
  BY: 28,
  CH: 21,
  CR: 22,
  CY: 28,
  CZ: 24,
  DE: 22,
  DK: 18,
  DO: 28,
  EE: 20,
  EG: 29,
  ES: 24,
  FI: 18,
  FO: 18,
  FR: 27,
  GB: 22,
  GE: 22,
  GI: 23,
  GL: 18,
  GR: 27,
  GT: 28,
  HR: 21,
  HU: 28,
  IE: 22,
  IL: 23,
  IS: 26,
  IT: 27,
  JO: 30,
  KW: 30,
  KZ: 20,
  LB: 28,
  LC: 32,
  LI: 21,
  LT: 20,
  LU: 20,
  LV: 21,
  MC: 27,
  MD: 24,
  ME: 22,
  MK: 19,
  MR: 27,
  MT: 31,
  MU: 30,
  NL: 18,
  NO: 15,
  PK: 24,
  PL: 28,
  PS: 29,
  PT: 25,
  QA: 29,
  RO: 24,
  RS: 22,
  SA: 24,
  SC: 31,
  SE: 24,
  SI: 19,
  SK: 24,
  SM: 27,
  ST: 25,
  SV: 28,
  TL: 23,
  TN: 24,
  TR: 26,
  UA: 29,
  VA: 22,
  VG: 24,
  XK: 20,
};
function validIban(value: string): boolean {
  const compact = value.replace(/[ -]/g, '');
  let remainder = 0;
  for (const c of compact.slice(4) + compact.slice(0, 4)) {
    const digits = /[A-Z]/.test(c) ? String(c.charCodeAt(0) - 55) : c;
    for (const digit of digits) remainder = (remainder * 10 + Number(digit)) % 97;
  }
  return remainder === 1;
}
export function luhnValid(value: string): boolean {
  const digits = value.replace(/[ -]/g, '');
  if (!/^\d{13,19}$/.test(digits) || /^(\d)\1+$/.test(digits)) return false;
  let sum = 0;
  for (let i = digits.length - 1, double = false; i >= 0; i--, double = !double) {
    let digit = Number(digits[i]);
    if (double) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
  }
  return sum % 10 === 0;
}
// Labels are bounded fields, not universal named-entity recognition.
const markers: [EntityType, RegExp][] = [
  [
    'PERSON',
    /\b(?:Person|Employee|Consultant|Contact|Name|Signed by|Representative|Prepared for|Attention|Attn|Signatory|Party|Beneficiary)[ \t]*:[ \t]*([^\n;,<>]+)/gi,
  ],
  [
    'COMPANY',
    /\b(?:Company|Client|Provider|Employer|Processor|Controller)[ \t]*:[ \t]*([^\n;,<>]+)/gi,
  ],
  ['ADDRESS', /\b(?:Registered\s+address|Address|Domicile|Headquarters)[ \t]*:[ \t]*([^\n;]+)/gi],
  ['TAX_ID', /\b(?:Tax ID|SSN|EIN|VAT ID)[ \t]*:[ \t]*([A-Z0-9][A-Z0-9.-]{3,35})\b/gi],
  ['PHONE', /\b(?:Phone|Telephone|Mobile)[ \t]*:[ \t]*([+()\d][+()\d .-]{6,24})/gi],
  [
    'API_KEY',
    /\b(?:API[ _-]?key|access[ _-]?token|secret)[ \t]*[:=][ \t]*["']?([A-Za-z0-9_./+\-=]{6,})/gi,
  ],
  [
    'COMPANY',
    /\b([A-Z][\p{L}\d&.'-]*(?:[ \t]+[A-Z][\p{L}\d&.'-]*){0,4}[ \t]+(?:Ltd\.?|LLC|GmbH|AG|Inc\.?|Sàrl))\b/gu,
  ],
];
function boundedIdentity(value: string): string {
  value = value.split(/[ \t]*\(/, 1)[0];
  for (const match of value.matchAll(/\.[ \t]+/g)) {
    const word = value.slice(0, match.index).match(/([\p{L}]+)$/u)?.[1] ?? '';
    if (
      /^(?:Inc|Ltd)$/i.test(word) &&
      /^(?:The|This|Each|All|Such|Under|Payment|It)\b/.test(
        value.slice(match.index + match[0].length),
      )
    )
      return value.slice(0, match.index + 1).trim();
    if (!/^(?:Inc|Ltd|Dr|Mr|Mrs|Ms|Prof|[A-Z])$/i.test(word))
      return value.slice(0, match.index).trim();
  }
  return value.trim().replace(/(?<!\bInc|\bLtd)\.$/i, '');
}
function boundedAddress(value: string, following = ''): string {
  for (const match of value.matchAll(/[.!?](?:[ \t]+|$)/g)) {
    const word = value.slice(0, match.index).match(/([\p{L}]+)$/u)?.[1] ?? '';
    const rest = (value.slice(match.index + match[0].length) + following).trimStart();
    const prefix = value.slice(0, match.index - word.length).trim();
    // A period continues an address only when the abbreviation's next component fits.
    const continuesAddress =
      (/^(?:No|Nr|Ste)$/i.test(word) && /^\d/.test(rest)) ||
      (/^St$/i.test(word) &&
        (!prefix || /(?:^|[\s,])\d+$/.test(prefix)) &&
        /^\p{Lu}/u.test(rest)) ||
      (/^(?:St|Ave|Rd)$/i.test(word) && /^(?:Apt|Suite|Ste|Unit|No|Nr)\.?[ \t]+\d/i.test(rest));
    if (match[0][0] === '.' && continuesAddress) continue;
    return value.slice(0, match.index).trim();
  }
  return value.trim();
}
const namePartExceptions = new Set(
  'May Will Grant Mark Bill Case Law Court Trust Art Act Fee Day Term Party Client Vendor Master Service Data General Senior Junior Chief Lead Head Officer Manager Director Counsel Partner'
    .toLowerCase()
    .split(' '),
);
// Explicit vocabulary exclusions avoid turning ordinary legal headings into a review gate.
const identityAllowlist = new Set(
  (
    'The This Each All Neither Both Any No Upon Under Without With From For In On At To And Or ' +
    'What Who Where When Which Why How Did Does Can Could Should Would Tell Ask Dear Is Are Has Have ' +
    'Party Parties Client Consultant Controller Processor Employee Employer Provider Vendor Company ' +
    'Agreement Contract Confidential Confidentiality Information Personal Data Intellectual Property ' +
    'Public Domain General Terms Conditions Service Services Software Statement Work Scope Purpose ' +
    'Data Processing Cross Border Executive Offer Mutual Nda Liability Payment Termination Renewal ' +
    'Automatic International Transfers Security Incidents Order Precedence Retention Exit ' +
    'January February March April May June July August September October November December ' +
    'Monday Tuesday Wednesday Thursday Friday Saturday Sunday ' +
    'New York San Francisco Los Angeles United Kingdom United States London Zurich Zürich Switzerland ' +
    'Street Road Avenue Lane Drive Court Place Registered Address Signed Contact Email Phone Tax Annual'
  ).split(' '),
);
export function detectUnreviewedIdentities(sanitizedText: string): string[] {
  const candidates = new Set<string>();
  for (const line of sanitizedText.split('\n')) {
    if (line === line.toLocaleUpperCase()) continue;
    for (const match of line.matchAll(
      /(?<![\p{L}\p{N}_])(?=([\p{Lu}][\p{Ll}]+(?:[-’'][\p{Lu}]?[\p{Ll}]+)*[ \t]+[\p{Lu}][\p{Ll}]+(?:[-’'][\p{Lu}]?[\p{Ll}]+)*)(?![\p{L}\p{N}_]))/gu,
    )) {
      if (!match[1].split(/[ \t]+/).some((word) => identityAllowlist.has(word)))
        candidates.add(match[1]);
    }
    for (const match of line.matchAll(
      /(?<![\p{L}\p{N}_])([\p{Lu}][\p{Ll}]+)[ \t]+\[PERSON_\d+\]/gu,
    ))
      if (!identityAllowlist.has(match[1])) candidates.add(match[1]);
  }
  return [...candidates];
}
export function redactSegments(
  segments: string[],
  secrets: readonly string[] = [],
): SegmentRedaction {
  const terms = new Map<
    string,
    { value: string; type: EntityType; priority: number; caseSensitive?: boolean }
  >();
  const knownPersons = new Set<string>();
  const addTerm = (value: string, type: EntityType, priority: number, caseSensitive = false) => {
    value = value.trim();
    const key = caseSensitive ? `case:${value}` : value.toLowerCase();
    if (value && priority > (terms.get(key)?.priority ?? 0))
      terms.set(key, { value, type, priority, caseSensitive });
  };
  for (const text of segments)
    for (const [type, regex] of markers)
      for (const m of text.matchAll(regex)) {
        const value =
          type === 'PERSON' || type === 'COMPANY'
            ? boundedIdentity(m[1])
            : type === 'ADDRESS'
              ? boundedAddress(m[1])
              : m[1].trim();
        const resolvedType = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? 'EMAIL' : type;
        addTerm(value, resolvedType, 2);
        if (resolvedType === 'PERSON') knownPersons.add(value);
      }
  for (const person of knownPersons)
    for (const part of person.match(/[\p{L}]+/gu) ?? [])
      if (part.length >= 3 && !namePartExceptions.has(part.toLowerCase()))
        addTerm(part, 'PERSON', 2, true);
  for (const term of new Set(secrets.map((s) => s.trim().toLowerCase())))
    addTerm(term, 'SECRET', 3);
  const vault: VaultEntry[] = [];
  const entries = new Map<string, VaultEntry>();
  const counters: Partial<Record<EntityType, number>> = {};
  let count = 0;
  const sanitized = segments.map((text) => {
    const candidates: Candidate[] = [];
    const add = (
      start: number,
      value: string,
      type: EntityType,
      priority = 1,
      caseSensitive = false,
    ) =>
      candidates.push({ start, end: start + value.length, value, type, priority, caseSensitive });
    for (const [type, regex] of patterns)
      for (const m of text.matchAll(regex)) add(m.index, m[0], type);
    for (const m of text.matchAll(/(?<![\w.-])[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]*){2,}(?![\w.-])/g)) {
      let value = m[0];
      if (!validJose(value) && value.endsWith('.')) value = value.slice(0, -1);
      if (validJose(value)) add(m.index, value, 'API_KEY');
    }
    for (const m of text.matchAll(
      /\b\d{1,6}[ \t]+(?:[\p{Lu}][\p{L}’'-]*[ \t]+){1,5}(?:Street|St\.?|Avenue|Ave\.?|Road|Rd\.?|Lane|Ln\.?|Drive|Dr\.?|Boulevard|Blvd\.?|Way|Court|Ct\.?)(?!\p{L})(?:[ \t]*,[^\n;!?]+)?/gu,
    ))
      add(m.index, boundedAddress(m[0], text.slice(m.index + m[0].length)), 'ADDRESS');
    for (const m of text.matchAll(/\b([A-Z]{2})\d{2}/g)) {
      const length = ibanLengths[m[1]];
      if (!length) continue;
      const value = text
        .slice(m.index)
        .match(new RegExp(`^[A-Z]{2}\\d{2}(?:[ -]?[A-Z0-9]){${length - 4}}(?![A-Z0-9])`))?.[0];
      if (value && validIban(value)) add(m.index, value, 'IBAN');
    }
    for (const m of text.matchAll(/(?<![\w-])\d(?:[ -]?\d){12,18}(?![\w-]|[ -]?\d)/g))
      if (luhnValid(m[0])) add(m.index, m[0], 'CARD');
    for (const { value, type, priority, caseSensitive } of terms.values())
      for (const m of text.matchAll(
        new RegExp(
          caseSensitive ? `(?<![\\p{L}\\p{N}_])${escape(value)}(?![\\p{L}\\p{N}_])` : escape(value),
          caseSensitive ? 'gu' : 'gi',
        ),
      ))
        add(m.index, m[0], type, priority, caseSensitive);
    candidates.sort((a, b) => a.start - b.start || b.end - a.end || b.priority - a.priority);
    const accepted: Candidate[] = [];
    for (const c of candidates) {
      const previous = accepted.at(-1);
      if (previous && c.start < previous.end) {
        if (c.end > previous.end) {
          previous.end = c.end;
          previous.value = text.slice(previous.start, previous.end);
          previous.type = 'SECRET';
        }
      } else accepted.push({ ...c });
    }
    let cursor = 0;
    let output = '';
    for (const c of accepted) {
      let entry = entries.get(c.value);
      if (!entry) {
        let token: string;
        do {
          counters[c.type] = (counters[c.type] ?? 0) + 1;
          token = `[${c.type}_${counters[c.type]}]`;
        } while (segments.some((s) => s.includes(token)));
        entry = {
          token,
          value: c.value,
          type: c.type,
          occurrences: 0,
          ...(c.caseSensitive ? { caseSensitive: true } : {}),
        };
        entries.set(c.value, entry);
        vault.push(entry);
      }
      entry.occurrences++;
      count++;
      output += text.slice(cursor, c.start) + entry.token;
      cursor = c.end;
    }
    return output + text.slice(cursor);
  });
  return { text: sanitized[0] ?? '', segments: sanitized, vault, count };
}
export function redact(text: string, secrets: readonly string[] = []): Redaction {
  return redactSegments([text], secrets);
}
export function rehydrate(text: string, vault: readonly VaultEntry[]): string {
  const entries = new Map(vault.map((e) => [e.token, e.value]));
  return text.replace(TOKEN_PATTERN, (token) => entries.get(token) ?? token);
}
export function literalSegments(text: string, vault: readonly VaultEntry[]): string[] {
  const generated = new Set(vault.map((e) => e.token));
  const chunks: string[] = [];
  let cursor = 0;
  for (const m of text.matchAll(TOKEN_PATTERN))
    if (generated.has(m[0])) {
      chunks.push(text.slice(cursor, m.index));
      cursor = m.index + m[0].length;
    }
  chunks.push(text.slice(cursor));
  return chunks;
}
export function assertZeroPiiLeak(text: string, vault: readonly VaultEntry[]): void {
  for (const chunk of literalSegments(text, vault))
    for (const e of vault) {
      if (
        e.caseSensitive
          ? new RegExp(`(?<![\\p{L}\\p{N}_])${escape(e.value)}(?![\\p{L}\\p{N}_])`, 'u').test(chunk)
          : chunk.toLowerCase().includes(e.value.toLowerCase())
      )
        throw new Error(`Privacy gate blocked ${e.type} disclosure`);
      if (['IBAN', 'PHONE', 'TAX_ID', 'CARD'].includes(e.type)) {
        const compact = (s: string) => s.replace(/[\s().-]/g, '').toLowerCase();
        if (compact(chunk).includes(compact(e.value)))
          throw new Error(`Privacy gate blocked normalized ${e.type} disclosure`);
      }
    }
}
