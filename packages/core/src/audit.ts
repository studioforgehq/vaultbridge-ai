import { rehydrate, TOKEN_PATTERN, type VaultEntry } from './piiVault';
export type Severity = 'High' | 'Medium' | 'Low';
export interface Finding {
  title: string;
  severity: Severity;
  quote: string;
  explanation: string;
  counterClause: string;
}
export interface Audit {
  summary: string;
  riskScore: number;
  findings: Finding[];
}
const RULES: {
  pattern: RegExp;
  protective?: RegExp;
  title: string;
  severity: Severity;
  explanation: string;
  counterClause: string;
}[] = [
  {
    pattern: /unlimited liability/i,
    protective:
      /(?:excludes?|no|without|not subject to|shall not (?:have|bear|accept))\s+unlimited liability/i,
    title: 'Uncapped liability exposure',
    severity: 'High',
    explanation:
      'One party bears open-ended financial risk, potentially beyond the value of the entire agreement.',
    counterClause:
      'Each party’s aggregate liability shall not exceed fees paid or payable in the preceding 12 months, with mutually agreed exceptions for fraud and willful misconduct.',
  },
  {
    pattern: /automatically renew/i,
    title: 'A renewal that locks you in',
    severity: 'High',
    explanation:
      'A long renewal and early cancellation deadline can commit you to another billing cycle before you expect it.',
    counterClause:
      'Renewal requires written agreement, or renews monthly with 30 days’ notice. Any price increase requires at least 60 days’ advance notice and a right to terminate.',
  },
  {
    pattern: /transfer personal data to any country/i,
    title: 'Uncontrolled cross-border transfers',
    severity: 'High',
    explanation:
      'Transfers lack approval and safeguards; confirm applicable data protection requirements with counsel.',
    counterClause:
      'Transfers require prior written authorization, a documented transfer assessment, and legally valid safeguards appropriate to the receiving jurisdiction.',
  },
  {
    pattern:
      /(?:assign\w*[^.;]*pre-existing|pre-existing[^.;]*(?:assign\w*|transfer\w*|belongs? to))/i,
    protective:
      /(?:retains?|retain ownership of|reserves?)\s+(?:its |their |all |each party[’']s )?pre-existing|pre-existing.*(?:remains? (?:the )?(?:property|owned)|excluded from (?:the )?assignment)/i,
    title: 'Your existing IP is swept in',
    severity: 'High',
    explanation:
      'The assignment can capture tools and inventions created before this engagement or outside its scope.',
    counterClause:
      'Each party retains its pre-existing intellectual property. Only specifically commissioned deliverables transfer upon full payment; background tools are licensed only as necessary to use those deliverables.',
  },
  {
    pattern: /non-compete|competitor worldwide/i,
    protective:
      /no non-compete|non-compete (?:does not apply|shall not apply|is (?:deleted|excluded|not applicable))/i,
    title: 'Overbroad non-compete',
    severity: 'High',
    explanation:
      'The restriction could materially limit future work. Enforceability depends on jurisdiction and circumstances.',
    counterClause:
      'Delete the non-compete. Any permitted restriction must be limited to named direct competitors, a defined market, a reasonable period, and compensation where required by law.',
  },
  {
    pattern: /retain all customer data indefinitely/i,
    title: 'No meaningful deletion deadline',
    severity: 'High',
    explanation:
      'Indefinite retention leaves customer data exposed after the business relationship ends.',
    counterClause:
      'Return or delete personal data within 30 days after termination, delete backups within 90 days, and provide written deletion certification, subject to documented legal retention obligations.',
  },
  {
    pattern: /breach within 30 days/i,
    title: 'Breach notification comes too late',
    severity: 'Medium',
    explanation:
      'A 30-day notice window may prevent the other party from meeting shorter regulatory deadlines.',
    counterClause:
      'Notify the Controller without undue delay and within 24 hours after discovering a personal data breach; provide continuing updates and reasonable incident response assistance.',
  },
  {
    pattern: /sole discretion|unilaterally/i,
    title: 'One-sided discretion',
    severity: 'Medium',
    explanation:
      'A unilateral power makes obligations unpredictable and removes a practical opportunity to object.',
    counterClause:
      'Changes and acceptance decisions require objective written criteria, reasonable advance notice, and mutual written agreement for material modifications.',
  },
  {
    pattern: /no payment for completed work/i,
    title: 'Completed work may go unpaid',
    severity: 'High',
    explanation:
      'Termination can eliminate payment for effort already delivered and costs already committed.',
    counterClause:
      'On termination, pay for all services performed and non-cancelable commitments incurred through the termination date. Transfer deliverables upon payment.',
  },
  {
    pattern: /public domain and information independently developed/i,
    protective:
      /(?:excludes?|does not (?:include|cover)|shall not (?:include|cover))\s+(?:the )?public domain and information independently developed/i,
    title: 'Confidentiality has no practical exclusions',
    severity: 'Medium',
    explanation:
      'Public knowledge and independently developed work are treated as confidential, making compliance hard to establish.',
    counterClause:
      'Exclude public information, prior knowledge, independently developed information, and lawfully received third-party information. Permit legal advice and legally protected disclosures.',
  },
  {
    pattern: /repaid in full upon termination/i,
    title: 'Bonus clawback survives every exit',
    severity: 'Medium',
    explanation: 'Repayment applies even to employer-initiated exits, without a declining balance.',
    counterClause:
      'Repayment applies only to voluntary resignation within 12 months, declines monthly on a pro-rata basis, and does not apply to redundancy or termination without cause.',
  },
];
export function scoreFindings(findings: readonly Finding[]): number {
  return Math.min(
    100,
    findings.reduce(
      (n, f) => n + (f.severity === 'High' ? 18 : f.severity === 'Medium' ? 9 : 3),
      0,
    ),
  );
}
function substantiveClauses(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+|\n|;|,\s*(?:however,?\s+|except\s+|provided that\s+|whereas\s+|but\s+)/i)
    .filter((s) => s.trim());
}
export function deterministicAudit(text: string): Audit {
  const clauses = substantiveClauses(text);
  const findings = RULES.flatMap((rule) => {
    const quote = clauses.find((clause) => {
      const match = rule.pattern.exec(clause);
      if (!match || rule.protective?.test(clause)) return false;
      // A ban on competing is adverse; a ban on imposing a non-compete is protective.
      const prefix = clause.slice(0, match.index);
      const negated =
        /\b(?:neither|never|cannot)\b|\b(?:shall|will|must|may|does?|is|are|can|should|would|could)\s+not\b|\bnot subject to\b|\bno\s*$/i.test(
          prefix,
        ) || /\b(?:not|never)\s+(?:be\s+)?(?:assigned|transferred)\b/i.test(match[0]);
      return (
        !negated ||
        (/competitor worldwide/i.test(match[0]) &&
          /\b(?:may|shall|must)\s+not\s+work\b/i.test(prefix))
      );
    });
    return quote
      ? [
          {
            title: rule.title,
            severity: rule.severity,
            quote: quote.trim(),
            explanation: rule.explanation,
            counterClause: rule.counterClause,
          },
        ]
      : [];
  });
  return {
    summary: findings.length
      ? `Local rule scan identified ${findings.length} clauses to review. Focus on ${findings
          .slice(0, 3)
          .map((f) => f.title.toLowerCase())
          .join(', ')}. This preview checks known patterns; it is not a complete legal review.`
      : 'No configured risk patterns matched. This does not establish that the document is safe. A detailed review may identify other issues.',
    riskScore: scoreFindings(findings),
    findings,
  };
}
// Keep source offsets while normalizing so quotations retain the document's bytes.
export function findAnchoredQuote(quote: string, document: string): string | undefined {
  if (!quote.trim()) return;
  if (document.includes(quote)) return quote;
  const normalize = (text: string) => {
    let normalized = '';
    const starts: number[] = [];
    const ends: number[] = [];
    for (const m of text.matchAll(/\s+|[^\s]/gu)) {
      const piece = /\s/.test(m[0])
        ? ' '
        : m[0].replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-');
      normalized += piece;
      for (let unit = 0; unit < piece.length; unit++) {
        starts.push(m.index);
        ends.push(m.index + m[0].length);
      }
    }
    return { normalized, starts, ends };
  };
  const source = normalize(document);
  const target = normalize(quote).normalized.trim();
  const index = source.normalized.indexOf(target);
  if (index >= 0)
    return document.slice(source.starts[index], source.ends[index + target.length - 1]);
}
export function parseAudit(text: string, document: string): Audit {
  const value: unknown = JSON.parse(text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, ''));
  if (!value || typeof value !== 'object') throw new Error('Invalid audit response');
  const summary =
    'summary' in value && typeof value.summary === 'string' && value.summary.trim()
      ? value.summary.slice(0, 12000)
      : undefined;
  const items: unknown[] | undefined =
    'findings' in value && Array.isArray(value.findings) && value.findings.length <= 30
      ? value.findings
      : undefined;
  if (!summary && !items) throw new Error('Invalid audit response');
  const findings: Finding[] = (items ?? []).flatMap((item: unknown) => {
    if (!item || typeof item !== 'object') return [];
    const f = item as Record<string, unknown>;
    const valid = (v: unknown): v is string =>
      typeof v === 'string' && !!v.trim() && v.length <= 6000;
    if (
      !valid(f.title) ||
      !valid(f.quote) ||
      !valid(f.explanation) ||
      !valid(f.counterClause) ||
      (f.severity !== 'High' && f.severity !== 'Medium' && f.severity !== 'Low')
    )
      return [];
    const quote = findAnchoredQuote(f.quote, document);
    return quote
      ? [
          {
            title: f.title,
            severity: f.severity,
            quote,
            explanation: f.explanation,
            counterClause: f.counterClause,
          },
        ]
      : [];
  });
  return {
    summary: summary ?? 'Review the anchored findings; the model supplied no summary.',
    findings,
    riskScore: scoreFindings(findings),
  };
}

const tokensIn = (text: string) => new Set(text.match(TOKEN_PATTERN) ?? []);
const attributionWarning = 'An ungrounded entity attribution was kept tokenized for review.';
function hydrateGrounded(
  text: string,
  vault: readonly VaultEntry[],
  grounded: ReadonlySet<string>,
  warnings: Set<string>,
): string {
  for (const token of tokensIn(text)) if (!grounded.has(token)) warnings.add(attributionWarning);
  return rehydrate(
    text,
    vault.filter((entry) => grounded.has(entry.token)),
  );
}
function isMetadata(clause: string): boolean {
  return /^\s*(?:contact|name|signed by|prepared for|attention|attn|representative|signatory|party|beneficiary|employee|consultant|company|client|provider|employer|processor|controller|email|phone|address)\s*:[^.!?]*(?:[.!?]\s*)?$/i.test(
    clause,
  );
}
export function rehydrateGroundedAudit(
  audit: Audit,
  document: string,
  vault: readonly VaultEntry[],
): {
  audit: Audit;
  integrityWarning?: string;
} {
  const warnings = new Set<string>();
  const grounded = tokensIn(
    audit.findings.length
      ? audit.findings.map((finding) => finding.quote).join('\n')
      : substantiveClauses(document)
          .filter((clause) => !isMetadata(clause))
          .join('\n'),
  );
  return {
    audit: {
      ...audit,
      summary: hydrateGrounded(audit.summary, vault, grounded, warnings),
      findings: audit.findings.map((finding) => {
        const quoteTokens = tokensIn(finding.quote);
        return {
          ...finding,
          quote: rehydrate(finding.quote, vault),
          title: hydrateGrounded(finding.title, vault, quoteTokens, warnings),
          explanation: hydrateGrounded(finding.explanation, vault, quoteTokens, warnings),
          counterClause: hydrateGrounded(finding.counterClause, vault, quoteTokens, warnings),
        };
      }),
    },
    integrityWarning: [...warnings].join(' ') || undefined,
  };
}
export function rehydrateGroundedAnswer(
  answer: string,
  question: string,
  document: string,
  vault: readonly VaultEntry[],
): {
  answer: string;
  integrityWarning?: string;
} {
  const warnings = new Set<string>();
  const terms = (text: string) =>
    (
      text
        .replace(TOKEN_PATTERN, '')
        .toLowerCase()
        .match(/[\p{L}]{4,}/gu) ?? []
    ).filter(
      (word) =>
        !/^(?:what|which|where|when|does|shall|will|must|have|that|this|with|from|about|under|party|parties|they|their|them|document|clause|agreement|contract|answer|question)$/.test(
          word,
        ),
    );
  const relevantTerms = new Set([...terms(question), ...terms(answer)]);
  const metadataAsked =
    /\b(?:contact|parties|party|name|email|signatory|signed|address|phone|who)\b/i.test(question);
  const grounded = tokensIn(question);
  for (const clause of substantiveClauses(document)) {
    if (isMetadata(clause) && !metadataAsked) continue;
    if (
      terms(clause).some((word) => relevantTerms.has(word)) ||
      (isMetadata(clause) && metadataAsked)
    )
      for (const token of tokensIn(clause)) grounded.add(token);
  }
  const accusations = answer.match(/\b(?:admitted|fraud|guilty|crime|illegal|convicted)\b/gi) ?? [];
  if (accusations.some((word) => !new RegExp(`\\b${word}\\b`, 'i').test(document))) {
    grounded.clear();
    warnings.add('Unsupported accusatory claim: verify the answer against the source document.');
  }
  const hydrated = hydrateGrounded(answer, vault, grounded, warnings);
  return { answer: hydrated, integrityWarning: [...warnings].join(' ') || undefined };
}
