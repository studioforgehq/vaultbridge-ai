import { describe, expect, it } from 'vitest';
import {
  deterministicAudit,
  rehydrateGroundedAudit,
  rehydrateGroundedAnswer,
} from '../packages/core/src/audit';
import { redact } from '../packages/core/src/piiVault';
import { sampleDocs } from '../packages/core/src/sampleDocs';

describe('R2 clause-scoped rule audit', () => {
  it.each([
    'Neither party accepts unlimited liability.',
    'The agreement shall not impose a non-compete.',
    'The Consultant is not subject to a non-compete.',
    'Pre-existing tools shall not be assigned.',
    'No assignment of pre-existing IP is permitted.',
    'The Consultant shall not accept unlimited liability.',
    'The subscription shall not automatically renew.',
    'The Processor shall not transfer personal data to any country without prior written consent.',
    'The Processor shall not retain all customer data indefinitely.',
    'Confidentiality does not cover public domain and information independently developed.',
    'Neither party may change fees unilaterally.',
    'The agreement mentions pre-existing intellectual property.',
    'Each party retains pre-existing IP.',
  ])('R2-03 preserves protective or neutral clause: %s', (text) => {
    expect(deterministicAudit(text).findings).toEqual([]);
  });
  it.each(['; ', ', however, ', ', except ', ', provided that ', ', whereas ', ', but '])(
    'R2-03 anchors adverse assignment after separator %s',
    (separator) => {
      const adverse = 'all other pre-existing tools are assigned.';
      const audit = deterministicAudit(`Each party retains pre-existing IP${separator}${adverse}`);
      expect(audit.findings).toHaveLength(1);
      expect(audit.findings[0]).toMatchObject({
        title: 'Your existing IP is swept in',
        quote: adverse,
      });
    },
  );
  it('R2-03 scopes a negation before an adverse renewal clause', () => {
    const audit = deterministicAudit(
      'The subscription shall not automatically renew; the add-on will automatically renew for two years.',
    );
    expect(audit.findings[0].quote).toBe('the add-on will automatically renew for two years.');
  });
  it.each(sampleDocs.map((doc, i) => ({ ...doc, count: [6, 4, 4][i], score: [90, 63, 54][i] })))(
    'preserves $title findings and score',
    (doc) => {
      for (const text of [doc.text, redact(doc.text).text]) {
        const audit = deterministicAudit(text);
        expect(audit.findings).toHaveLength(doc.count);
        expect(audit.riskScore).toBe(doc.score);
      }
    },
  );
  it('R2-02 preserves and flags the unlimited liability after a labeled address', () => {
    const sanitized = redact(
      'Address: Example Street 1, 8000 Example City. The Consultant accepts unlimited liability.',
    );
    expect(deterministicAudit(sanitized.text).findings[0]).toMatchObject({
      severity: 'High',
      quote: 'The Consultant accepts unlimited liability.',
    });
  });
});

describe('R2 grounded rehydration', () => {
  it('grounds each finding separately and never borrows an identity from a sibling quote', () => {
    const r = redact(
      'Contact: Alice Smith\nAlice Smith accepts unlimited liability. The subscription will automatically renew.',
    );
    const result = rehydrateGroundedAudit(
      {
        summary: '[PERSON_1] has liability.',
        riskScore: 36,
        findings: [
          {
            title: '[PERSON_1] liability',
            severity: 'High',
            quote: '[PERSON_1] accepts unlimited liability.',
            explanation: '[PERSON_1] bears exposure.',
            counterClause: 'Cap [PERSON_1] liability.',
          },
          {
            title: 'Renewal',
            severity: 'High',
            quote: 'The subscription will automatically renew.',
            explanation: '[PERSON_1] bears exposure.',
            counterClause: 'Require consent.',
          },
        ],
      },
      r.text,
      r.vault,
    );
    expect(result.audit.summary).toBe('Alice Smith has liability.');
    expect(result.audit.findings[0].explanation).toBe('Alice Smith bears exposure.');
    expect(result.audit.findings[1].explanation).toBe('[PERSON_1] bears exposure.');
    expect(result.integrityWarning).toContain('ungrounded entity attribution');
  });
  it.each([true, false])(
    'summary without findings uses substantive source clauses (substantive=%s)',
    (substantive) => {
      const r = redact(
        `Contact: Alice Smith\n${substantive ? 'Alice Smith accepts responsibility.' : 'The Consultant accepts responsibility.'}`,
      );
      const result = rehydrateGroundedAudit(
        { summary: '[PERSON_1] accepts responsibility.', riskScore: 0, findings: [] },
        r.text,
        r.vault,
      );
      expect(result.audit.summary).toContain(substantive ? 'Alice Smith' : '[PERSON_1]');
      expect(!!result.integrityWarning).toBe(!substantive);
    },
  );
  it('Q&A excludes metadata-only identities when asking about liability', () => {
    const r = redact('Contact: Alice Smith\nThe Consultant accepts unlimited liability.');
    const result = rehydrateGroundedAnswer(
      '[PERSON_1] accepts unlimited liability.',
      'What liability risks?',
      r.text,
      r.vault,
    );
    expect(result.answer).toBe('[PERSON_1] accepts unlimited liability.');
    expect(result.integrityWarning).toContain('ungrounded');
  });
  it('Q&A can identify a contact when explicitly asked about metadata', () => {
    const r = redact('Contact: Alice Smith\nThe Consultant accepts unlimited liability.');
    expect(
      rehydrateGroundedAnswer('The contact is [PERSON_1].', 'Who is the contact?', r.text, r.vault),
    ).toEqual({ answer: 'The contact is Alice Smith.', integrityWarning: undefined });
  });
  it('Q&A grounds an identity in a relevant substantive source sentence', () => {
    const r = redact('Contact: Alice Smith\nAlice Smith accepts unlimited liability.');
    expect(
      rehydrateGroundedAnswer(
        '[PERSON_1] accepts unlimited liability.',
        'What liability risks?',
        r.text,
        r.vault,
      ).answer,
    ).toContain('Alice Smith');
  });
});
