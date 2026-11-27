import type { Audit } from './audit';
export interface ExportReport {
  audit: Audit;
  source: string;
  mode: string;
  piiCount: number;
  latencyMs: number;
}
const html = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c,
  );
export function markdownReport(r: ExportReport): string {
  return `# VaultBridge AI · Private audit report\n\nStudioForge · ${new Date().toISOString()}\n\nSource: ${r.source} · Mode: ${r.mode} · ${r.latencyMs} ms · ${r.piiCount} entities redacted\n\nRisk indicator: ${r.audit.riskScore}/100 (heuristic, not legal advice)\n\n${r.audit.summary}\n\n${r.audit.findings.map((f, i) => `## ${i + 1}. ${f.title} [${f.severity}]\n\n> ${f.quote.replace(/\n/g, '\n> ')}\n\n${f.explanation}\n\n**Proposed counter-clause:** ${f.counterClause}`).join('\n\n')}\n\nConfidential: this locally exported report may contain re-hydrated identities. Review with qualified counsel.\n`;
}
export function htmlReport(r: ExportReport): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>VaultBridge AI Audit</title><style>body{font:16px/1.6 system-ui;max-width:850px;margin:48px auto;padding:20px;color:#152a24}h1{border-bottom:3px solid #3d765e}article{break-inside:avoid;border-top:1px solid #ddd;margin-top:24px}blockquote{border-left:3px solid #999;padding-left:16px}small{color:#567}@media print{body{margin:0}button{display:none}}</style></head><body><h1>VaultBridge AI</h1><p>StudioForge · Confidential local export</p><p>${html(r.source)} · ${html(r.mode)} · ${r.latencyMs} ms · ${r.piiCount} redactions</p><h2>Risk indicator: ${r.audit.riskScore}/100</h2><p>${html(r.audit.summary)}</p>${r.audit.findings.map((f) => `<article><h2>${html(f.title)} · ${html(f.severity)}</h2><blockquote>${html(f.quote)}</blockquote><p>${html(f.explanation)}</p><h3>Proposed counter-clause</h3><p>${html(f.counterClause)}</p></article>`).join('')}<hr><small>Heuristic audit, not legal advice. This report may contain locally re-hydrated identities. Print this page to save as PDF.</small></body></html>`;
}
export function downloadReport(content: string, kind: 'md' | 'html'): void {
  const url = URL.createObjectURL(
    new Blob([content], {
      type: kind === 'md' ? 'text/markdown;charset=utf-8' : 'text/html;charset=utf-8',
    }),
  );
  const a = document.createElement('a');
  a.href = url;
  a.download = `vaultbridge-audit.${kind}`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
