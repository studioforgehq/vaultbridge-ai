import { describe, it, expect } from 'vitest';
import {
  redact,
  redactSegments,
  detectUnreviewedIdentities,
  rehydrate,
  assertZeroPiiLeak,
} from '../packages/core/src/piiVault';
import { sampleDocs } from '../packages/core/src/sampleDocs';
describe('local PII vault', () => {
  it.each([
    ['EMAIL', 'Email: alex@example.test'],
    ['PHONE', 'Phone: +41 44 555 01 82'],
    ['PHONE', 'Phone: +1 (415) 555-0184'],
    ['IBAN', 'IBAN: CH93 0076 2011 6238 5295 7'],
    ['TAX_ID', 'SSN: 123-45-6789'],
    ['TAX_ID', 'EIN: 12-3456789'],
    ['TAX_ID', 'Tax ID: CHE-123.456.789'],
    ['API_KEY', 'API key: sk-proj-demoSecretNotReal_123456789'],
    ['AMOUNT', 'Salary: EUR 185,000'],
    ['AMOUNT', 'Cost: $1,200.50'],
    ['PERSON', 'Contact: Elena Hartmann'],
    ['COMPANY', 'Company: Alpine Meridian AG'],
  ])('redacts %s and round-trips %s', (type, text) => {
    const r = redact(text);
    expect(r.vault.some((e) => e.type === type)).toBe(true);
    expect(r.text).not.toBe(text);
    expect(rehydrate(r.text, r.vault)).toBe(text);
    expect(() => assertZeroPiiLeak(r.text, r.vault)).not.toThrow();
  });
  it('keeps company matches on one line and classifies contact emails as emails', () => {
    const r = redact(
      'PURPOSE AND SCOPE\nHarborlight Systems Ltd\nBilling contact: elena@example.test',
    );
    expect(r.vault.find((e) => e.type === 'COMPANY')?.value).toBe('Harborlight Systems Ltd');
    expect(r.vault.find((e) => e.type === 'EMAIL')?.value).toBe('elena@example.test');
    expect(r.text).toContain('PURPOSE AND SCOPE');
  });
  it('recognizes compact E.164 and explicitly labeled local phone numbers', () => {
    expect(redact('+41445550182').text).toBe('[PHONE_1]');
    expect(redact('Phone: 4155550184').text).toBe('Phone: [PHONE_1]');
  });
  it('reuses tokens for repeated exact values', () => {
    const r = redact('a@example.test and a@example.test');
    expect(r.vault).toHaveLength(1);
    expect(r.count).toBe(2);
    expect(r.vault[0].occurrences).toBe(2);
    expect(r.text).toBe('[EMAIL_1] and [EMAIL_1]');
  });
  it('retains case variants byte-for-byte', () => {
    const text = 'Contact: Elena Hartmann\nelena hartmann\nELENA HARTMANN';
    const r = redact(text);
    expect(rehydrate(r.text, r.vault)).toBe(text);
    expect(r.count).toBe(3);
  });
  it('does not let a short overlapping custom term expose an email remainder', () => {
    const r = redact('Email: elena@example.test', ['elena']);
    expect(r.text).not.toContain('@');
    expect(r.vault[0].value).toBe('elena@example.test');
  });
  it('unions crossing overlaps without leaving secret tails', () => {
    const text = 'alpha beta gamma';
    const r = redact(text, ['alpha beta', 'beta gamma']);
    expect(r.text).toBe('[SECRET_1]');
    expect(rehydrate(r.text, r.vault)).toBe(text);
  });
  it('handles regex punctuation in custom terms and ignores empty terms', () => {
    const r = redact('Project A+B (private) is A+B (private).', ['', 'A+B (private)']);
    expect(r.count).toBe(2);
    expect(r.text).not.toContain('private');
  });
  it('does not rewrite literal document tokens', () => {
    const text = '[EMAIL_1] means a placeholder. a@example.test';
    const r = redact(text);
    expect(r.vault[0].token).toBe('[EMAIL_2]');
    expect(rehydrate(r.text, r.vault)).toBe(text);
  });
  it('performs one-pass hydration, even for a secret containing token syntax', () => {
    const text = 'Secret: [EMAIL_1]';
    const r = redact(text, ['Secret: [EMAIL_1]']);
    expect(rehydrate(r.text, r.vault)).toBe(text);
  });
  it('does not hide a leaked secret merely because it looks like a placeholder', () => {
    const r = redact('[PERSON_77]', ['[PERSON_77]']);
    expect(() => assertZeroPiiLeak('[PERSON_77]', r.vault)).toThrow(/Privacy gate/);
    expect(() => assertZeroPiiLeak(r.text, r.vault)).not.toThrow();
  });
  it('rejects leaked raw and normalized IBANs', () => {
    const r = redact('IBAN: DE89 3704 0044 0532 0130 00');
    expect(() => assertZeroPiiLeak(r.text + ' DE89370400440532013000', r.vault)).toThrow(
      /Privacy gate/,
    );
    expect(() => assertZeroPiiLeak(r.text + ' DE89 3704 0044 0532 0130 00', r.vault)).toThrow();
  });
  it('rejects case-insensitive raw secret leaks without disclosing the secret in errors', () => {
    const r = redact('TOP SECRET', ['TOP SECRET']);
    expect(() => assertZeroPiiLeak('top secret', r.vault)).toThrow(
      'Privacy gate blocked SECRET disclosure',
    );
  });
  it.each(sampleDocs)('round-trips every sample: $id', (doc) => {
    const r = redact(doc.text);
    expect(r.count).toBeGreaterThan(6);
    expect(rehydrate(r.text, r.vault)).toBe(doc.text);
    expect(r.text).not.toMatch(/example\.test|123-45-6789|sk-proj-demo|CHE-123/);
    expect(() => assertZeroPiiLeak(r.text, r.vault)).not.toThrow();
  });
  it('keeps unknown tokens intact and leaves ordinary text alone', () => {
    expect(rehydrate('[PERSON_99]', [])).toBe('[PERSON_99]');
    expect(redact('Ordinary contract language.').count).toBe(0);
  });
});

describe('R1 privacy regressions', () => {
  it.each([
    'Authorization: Bearer dGhpc2lzYXNlY3JldA==',
    'Bearer abcdefghijklmnop',
    'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.abcdefghijklmno',
    'sk_live_abcdefghijklmnop',
    'rk_test_abcdefghijklmnop',
    'pk_live_abcdefghijklmnop',
    '-----BEGIN PRIVATE KEY-----\nMIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcw\n-----END PRIVATE KEY-----',
    '-----BEGIN RSA PRIVATE KEY-----\nAAAA\n-----END RSA PRIVATE KEY-----',
    'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIFakeKeyMaterial user@example.test',
    'ssh-rsa AAAAB3NzaC1yc2EAAAADAQABAAABAQFakeKey',
    'ecdsa-sha2-nistp256 AAAAE2VjZHNhLXNoYTItbmlzdHAyNTY=',
  ])('F01/G8 redacts the entire credential: %s', (value) => {
    const r = redact(value);
    expect(r.text).toMatch(/^\[API_KEY_\d+\]$/);
    expect(rehydrate(r.text, r.vault)).toBe(value);
  });
  it.each([
    '4111 1111 1111 1111',
    '5555555555554444',
    '4111-1111-1111-1111',
    '4222222222222',
    '4000000000000000006',
  ])('F01 redacts Luhn cards: %s', (value) => {
    const r = redact(value);
    expect(r.text).toMatch(/^\[CARD_\d+\]$/);
    expect(rehydrate(r.text, r.vault)).toBe(value);
    expect(() => assertZeroPiiLeak(value, r.vault)).toThrow();
  });
  it.each(['4111111111111112', '1234567890123', '1111111111111111', '4111 1111 1111 1112'])(
    'F01 preserves non-card references: %s',
    (value) => {
      expect(redact(`Reference ${value}`).text).toBe(`Reference ${value}`);
    },
  );
  it.each(['Prepared for', 'Attention', 'Attn', 'Signatory', 'Party', 'Beneficiary'])(
    'F03 expands %s identities',
    (label) => {
      const r = redact(`${label}: Jean-Luc de la Fontaine\nJean-Luc de la Fontaine accepts.`);
      expect(r.text).not.toContain('Jean-Luc');
      expect(r.count).toBe(2);
    },
  );
  it.each([
    'FRXX123456789',
    'ATU12345678',
    'CHE-123.456.789',
    'DE123456789',
    'GB123456789123',
    'NL123456789B01',
    'IT12345678901',
  ])('F03 protects country VAT: %s', (value) => {
    expect(redact(value).text).toMatch(/^\[TAX_ID_\d+\]$/);
  });
  it.each(['Registered address', 'Address', 'Domicile', 'Headquarters'])(
    'F03 protects %s including commas',
    (label) => {
      const r = redact(`${label}: Example Street 12, 8000 Example City; Payment due.`);
      expect(r.text).toBe(`${label}: [ADDRESS_1]; Payment due.`);
    },
  );
  it('F03 separates inline name and email and expands later full names', () => {
    const r = redact('Contact: Alice Smith (alice@example.test)\nAlice Smith accepts.');
    expect(r.text).toBe('Contact: [PERSON_1] ([EMAIL_1])\n[PERSON_1] accepts.');
  });
  it.each([
    'Signed by: Mary Jane Watson-Parker',
    'Name: Dr. J. Alice Smith',
    'Company: Example Inc.',
    'Company: Example Ltd.',
  ])('F04 preserves adjacent clauses after %s', (field) => {
    const r = redact(`${field}. The Consultant accepts unlimited liability.`.replace('..', '.'));
    expect(r.text).toContain('The Consultant accepts unlimited liability.');
    expect(r.vault.some((e) => e.value.includes('Consultant'))).toBe(false);
  });
  it.each([
    'CH9300762011623852957',
    'DE89370400440532013000',
    'FR14 2004 1010 0505 0001 3M02 606',
    'GB82 WEST 1234 5698 7654 32',
    'NL91ABNA0417164300',
    'AT611904300234573201',
  ])('F04 bounds valid IBAN %s', (iban) => {
    const r = redact(`IBAN: ${iban} PAYMENT DUE`);
    expect(r.text).toBe('IBAN: [IBAN_1] PAYMENT DUE');
  });
  it('F04 rejects an incorrect IBAN checksum', () =>
    expect(redact('CH9300762011623852958').vault).toHaveLength(0));
  it('F05 never invents a normalized SSN across a generated token', () => {
    const r = redact('12XX3-45-6789', ['XX']);
    const ssn = redact('123-45-6789');
    expect(() => assertZeroPiiLeak(r.text, [...r.vault, ...ssn.vault])).not.toThrow();
  });
  it('F06 deduplicates 1,000 case-insensitive marker and custom terms under 5ms after warmup', () => {
    const text = 'Name: Alice\n'.repeat(1000);
    const times = Array.from({ length: 8 }, () => {
      const start = performance.now();
      const r = redact(text, Array(1000).fill('Alice'));
      const elapsed = performance.now() - start;
      expect(r.vault).toHaveLength(1);
      expect(r.count).toBe(1000);
      return elapsed;
    });
    expect(Math.min(...times.slice(2))).toBeLessThan(5);
  });
});

it('F19 shares a vault across structured segments without redacting a delimiter', () => {
  const r = redactSegments(
    ['Contact: Alice Smith\nVAULTBRIDGE', 'Ask Alice Smith about VAULTBRIDGE'],
    ['VAULTBRIDGE'],
  );
  expect(r.segments).toEqual([
    'Contact: [PERSON_1]\n[SECRET_1]',
    'Ask [PERSON_1] about [SECRET_1]',
  ]);
  expect(r.vault.map((v) => v.occurrences)).toEqual([2, 2]);
});

describe('R2 privacy regressions', () => {
  it.each([
    'eyJhbGciOiJIUzI1NiJ9.e30.ESFIvNvU3iWPYe2zZaRzcLInWiCcP-pGq_7c_W24Lb4',
    'eyAiYWxnIjoiSFMyNTYifQ.eyJzdWIiOiJhbGljZSIsImV4cCI6MjAwMDAwMDAwMH0.vRszC7BS91_YXUF35An67x8DLsO1p7gf9x4QVnwC-Cg',
    'eyJhbGciOiJub25lIn0.e30.',
    'eyJhbGciOiJIUzI1NiJ9.YWJjZA.YWJjZGVmZ2g',
    'eyJhbGciOiJkaXIiLCJlbmMiOiJBMjU2R0NNIn0..YWJj.ZGVm.Z2hpamtsbW4',
  ])('R2-01 recognizes structural JWS/JWE %s', (jwt) => {
    const r = redact(jwt);
    expect(r.text).toBe('[API_KEY_1]');
    expect(rehydrate(r.text, r.vault)).toBe(jwt);
  });
  it.each([
    'api.v2.example.com',
    'v1.2.3',
    '1.2.3.4.5',
    'Clause.one.two',
    'eyJhbGciOiJIUzI1NiJ9.e30.', // signed algorithm requires a signature
    'eyJhbGciOiJIUzI1NiJ9.e30.abc',
    'e30.e30.YWJjZGVmZ2g', // object without a JOSE header key
    'W10.e30.YWJjZGVmZ2g', // array header
    'eyJhbGciOiJIUzI1NiJ9.Z.YWJjZGVmZ2g', // impossible base64url payload
  ])('R2-01 preserves ordinary dotted strings and invalid JOSE %s', (text) => {
    expect(redact(text).text).toBe(text);
  });
  it.each([
    ['Address', 'Example Street 1, 8000 Example City'],
    ['Registered address', '14 Bahnhofstrasse, 8001 Zurich, Switzerland'],
    ['Domicile', '12 Main St., London SW1A 2AA'],
    ['Headquarters', '450 Market Ave., Ste. 8, San Francisco, CA 94105'],
    ['Address', 'No. 12 Main Rd., Nr. 3, Zurich'],
  ])('R2-02 bounds %s without consuming the risk clause', (label, address) => {
    const text = `${label}: ${address}. The Consultant accepts unlimited liability.`;
    const r = redact(text);
    expect(r.text).toBe(`${label}: [ADDRESS_1]. The Consultant accepts unlimited liability.`);
    expect(r.vault[0].value).toBe(address);
    expect(rehydrate(r.text, r.vault)).toBe(text);
  });
  it('R2-04 expands known case-sensitive name parts at word boundaries', () => {
    const text =
      'Contact: Alice Smith (alice@example.test)\nAlice and Smith reviewed the clause. alice and smith and Malice and Smithson remain.';
    const r = redact(text);
    expect(r.text).toBe(
      'Contact: [PERSON_1] ([EMAIL_1])\n[PERSON_2] and [PERSON_3] reviewed the clause. alice and smith and Malice and Smithson remain.',
    );
    expect(() => assertZeroPiiLeak(r.text, r.vault)).not.toThrow();
    expect(rehydrate(r.text, r.vault)).toBe(text);
  });
  it.each(['May', 'Will', 'Grant', 'Mark', 'Bill', 'Court', 'Party', 'Client', 'Data', 'Director'])(
    'R2-04 never expands legal/common fragment %s',
    (word) => {
      expect(redact(`Contact: ${word} Smith\n${word} applies.`).text).toContain(`${word} applies.`);
    },
  );
  it.each(['12 Downing Street, London SW1A 2AA', '450 Market Street, San Francisco, CA 94105'])(
    'R2-04 masks unlabeled address %s',
    (address) => {
      const r = redact(`${address}. The Consultant accepts unlimited liability.`);
      expect(r.text).toBe('[ADDRESS_1]. The Consultant accepts unlimited liability.');
      expect(r.vault[0].value).toBe(address);
    },
  );
  it.each([
    'Payment is due in 12 days.',
    'On 12 May 2026 the parties signed.',
    '3. The Consultant accepts unlimited liability.',
  ])('R2-04 preserves contractual numbers/dates: %s', (text) => {
    expect(redact(text).text).toBe(text);
  });
  it('R2-04 finds Unicode prose names without treating legal language or headings as names', () => {
    expect(detectUnreviewedIdentities('Anna Müller and John Smith signed.')).toEqual([
      'Anna Müller',
      'John Smith',
    ]);
    expect(
      detectUnreviewedIdentities(
        'GENERAL TERMS\nThe Consultant accepts unlimited liability. Confidential Information includes Public Domain material. May June',
      ),
    ).toEqual([]);
  });
  it.each(sampleDocs)('R2-04 sample $id has zero review friction after sanitization', (doc) => {
    expect(detectUnreviewedIdentities(redact(doc.text).text)).toEqual([]);
  });
});

it('R2-04 preserves the review signal when a known surname is shared by a new person', () => {
  const r = redact('Contact: Alice Smith\nJohn Smith signed the agreement.');
  expect(r.text).toContain('John [PERSON_2]');
  expect(detectUnreviewedIdentities(r.text)).toEqual(['John']);
});
it('R2-04 detects names following an allowed legal word', () => {
  expect(detectUnreviewedIdentities('The John Smith signature is required.')).toEqual([
    'John Smith',
  ]);
});
it('R2-04 explicit custom fragments also mask lowercase occurrences', () => {
  const r = redact('Contact: Alice Smith\nSmith and smith agree.', ['Smith']);
  expect(r.text).not.toContain('smith');
  expect(rehydrate(r.text, r.vault)).toBe('Contact: Alice Smith\nSmith and smith agree.');
});
it('R2-02 bounds addresses ending in a street abbreviation before a legal sentence', () => {
  expect(redact('Address: 12 Main St. The Consultant accepts unlimited liability.').text).toBe(
    'Address: [ADDRESS_1]. The Consultant accepts unlimited liability.',
  );
});

it('R2-02 does not treat an abbreviation as permission to consume the next sentence', () => {
  expect(
    redact('Address: 12 Main St. However, the Consultant accepts unlimited liability.').text,
  ).toBe('Address: [ADDRESS_1]. However, the Consultant accepts unlimited liability.');
});
it('R2-02 preserves address components after prefix abbreviations', () => {
  expect(redact('Address: 12 St. James Rd., Ste. 4, London. Payment is due.').text).toBe(
    'Address: [ADDRESS_1]. Payment is due.',
  );
});

it('R2-04 derives every labeled case variant without masking lowercase words', () => {
  const text =
    'Contact: ALICE SMITH\nSigned by: Alice Smith\nALICE and Alice and SMITH and Smith agree. alice and smith remain.';
  const r = redact(text);
  expect(r.text).not.toMatch(/ALICE|Alice|SMITH|Smith/);
  expect(r.text).toContain('alice and smith remain.');
  expect(rehydrate(r.text, r.vault)).toBe(text);
});
