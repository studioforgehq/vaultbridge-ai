import { beforeEach, describe, expect, it, vi } from 'vitest';
const pdf = vi.hoisted(() => ({ getDocument: vi.fn(), destroy: vi.fn(), getPage: vi.fn() }));
vi.mock('pdfjs-dist', () => ({
  GlobalWorkerOptions: { workerSrc: '' },
  getDocument: pdf.getDocument,
}));
vi.mock('pdfjs-dist/build/pdf.worker.min.mjs?url', () => ({ default: '/local-pdf-worker.mjs' }));
import { readDocumentFile } from '../apps/web/src/lib/fileReader';
const file = (name: string, content = 'Example document') => {
  const f = new File([content], name);
  Object.defineProperty(f, 'text', { value: async () => content });
  Object.defineProperty(f, 'arrayBuffer', {
    value: async () => new TextEncoder().encode(content).buffer,
  });
  return f;
};
beforeEach(() => {
  pdf.destroy.mockReset();
  pdf.getDocument.mockReset();
  pdf.getPage.mockReset();
  pdf.getPage.mockResolvedValue({
    getTextContent: async () => ({ items: [{ str: 'A contract clause.', hasEOL: true }] }),
  });
  pdf.getDocument.mockReturnValue({
    promise: Promise.resolve({ numPages: 1, getPage: pdf.getPage }),
    destroy: pdf.destroy,
  });
});
describe('local document import', () => {
  it.each(['txt', 'md', 'json', 'csv'])('reads .%s locally without uploading', async (ext) =>
    expect(await readDocumentFile(file(`sample.${ext}`))).toBe('Example document'),
  );
  it('rejects unsupported and oversized inputs', async () => {
    await expect(readDocumentFile(file('program.exe'))).rejects.toThrow('Supported:');
    const large = file('large.txt');
    Object.defineProperty(large, 'size', { value: 11 * 1024 * 1024 });
    await expect(readDocumentFile(large)).rejects.toThrow('10 MB');
    await expect(readDocumentFile(file('long.txt', 'x'.repeat(100001)))).rejects.toThrow('100,000');
  });
  it('extracts PDF text with a local worker and cleans up', async () => {
    expect(await readDocumentFile(file('contract.pdf'))).toContain('A contract clause.');
    expect(pdf.destroy).toHaveBeenCalled();
    expect(pdf.getDocument.mock.calls[0][0].data).toBeInstanceOf(Uint8Array);
  });
  it('explains scanned PDFs instead of pretending OCR succeeded', async () => {
    pdf.getPage.mockResolvedValue({ getTextContent: async () => ({ items: [] }) });
    await expect(readDocumentFile(file('scan.pdf'))).rejects.toThrow('no text layer');
    expect(pdf.destroy).toHaveBeenCalled();
  });
  it('releases a failed PDF loading task', async () => {
    pdf.getDocument.mockReturnValue({
      promise: Promise.reject(new Error('Invalid PDF')),
      destroy: pdf.destroy,
    });
    await expect(readDocumentFile(file('bad.pdf'))).rejects.toThrow('Invalid PDF');
    expect(pdf.destroy).toHaveBeenCalled();
  });
});
