import { describe, it, expect } from 'vitest';
import { deterministicAudit, parseAudit, findAnchoredQuote } from '../packages/core/src/audit';
import { htmlReport, markdownReport } from '../packages/core/src/reportExporter';
import { sampleDocs } from '../packages/core/src/sampleDocs';
describe('audit and local exports', () => {
  it.each(sampleDocs)('finds meaningful risks in $id', (doc) => {
    const audit = deterministicAudit(doc.text);
    expect(audit.findings.length).toBeGreaterThan(3);
    for (const f of audit.findings) expect(doc.text).toContain(f.quote);
    expect(audit.riskScore).toBeLessThanOrEqual(100);
  });
  it('does not label unrecognized text safe', () =>
    expect(deterministicAudit('An unfamiliar clause.').summary).toContain('does not establish'));
  it('escapes hostile raw content in HTML exports', () => {
    const audit = {
      summary: '<script>alert(1)</script>',
      riskScore: 18,
      findings: [
        {
          title: '<img src=x onerror=alert(1)>',
          severity: 'High' as const,
          quote: 'A&B',
          explanation: '"test"',
          counterClause: 'Use <terms>.',
        },
      ],
    };
    const report = {
      audit,
      source: 'LOCAL_RULE_FALLBACK',
      mode: 'only_on_device',
      piiCount: 2,
      latencyMs: 1,
    };
    const html = htmlReport(report);
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;script&gt;');
    expect(markdownReport(report)).toContain('Confidential:');
    expect(markdownReport(report)).toContain('LOCAL_RULE_FALLBACK');
  });
  it('rejects invented exact quotes and accepts a fenced valid response', () => {
    const audit = {
      summary: 'A risk.',
      findings: [
        {
          title: 'Liability',
          severity: 'High',
          quote: 'unlimited liability',
          explanation: 'Open exposure',
          counterClause: 'Cap at fees.',
        },
      ],
    };
    expect(
      parseAudit('```json\n' + JSON.stringify(audit) + '\n```', 'unlimited liability').riskScore,
    ).toBe(18);
    expect(parseAudit(JSON.stringify(audit), 'No such clause').findings).toHaveLength(0);
  });
});

describe('R1 audit integrity', () => {
  const protectiveContract = `Each party retains pre-existing intellectual property.
No non-compete applies.
Liability excludes unlimited liability.
Confidential information excludes public domain and information independently developed.`;
  it('F13 balanced fourth fixture produces zero protective-clause false positives', () => {
    expect(deterministicAudit(protectiveContract).findings).toEqual([]);
  });
  it('F13 still catches harmful assignments and confidentiality inclusions', () => {
    expect(
      deterministicAudit(
        'All pre-existing intellectual property is assigned. Confidentiality includes public domain and information independently developed.',
      ).findings,
    ).toHaveLength(2);
  });
  it.each([
    ['The party’s liability—unlimited.', "The party's liability-unlimited."],
    ['The “fees”\n\t are   payable.', 'The "fees" are payable.'],
    ['A–B’s clause.', "A-B's clause."],
  ])('G1 recovers source bytes from normalized quote', (document, quote) => {
    expect(findAnchoredQuote(quote, document)).toBe(document);
  });
  it('G1 preserves valid findings and summary when another quote is invented', () => {
    const finding = {
      title: 'Liability',
      severity: 'High',
      quote: 'Unlimited liability.',
      explanation: 'Risk',
      counterClause: 'Cap it.',
    };
    const result = parseAudit(
      JSON.stringify({
        summary: 'Review this.',
        findings: [finding, { ...finding, quote: 'Invented.' }],
      }),
      'Unlimited liability.',
    );
    expect(result.findings).toHaveLength(1);
    expect(result.summary).toBe('Review this.');
  });
  it.each(['broken JSON', '{"summary":3}', '{"findings":{}}', 'null'])(
    'G1 rejects malformed structure %s',
    (raw) => {
      expect(() => parseAudit(raw, '')).toThrow();
    },
  );
});

it('G1 normalizes quotations without losing Unicode source offsets', () => {
  expect(findAnchoredQuote("The party's liability", '📄 The party’s\n liability.')).toBe(
    'The party’s\n liability',
  );
});
it('G1 keeps a valid summary or findings structure even when its sibling field is absent', () => {
  expect(parseAudit('{"summary":"Review this."}', '').summary).toBe('Review this.');
  expect(parseAudit('{"findings":[]}', '').findings).toEqual([]);
});
