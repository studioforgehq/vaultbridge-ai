export async function readDocumentFile(file: File): Promise<string> {
  if (file.size > 10 * 1024 * 1024) throw new Error('Choose a file smaller than 10 MB.');
  if (/\.pdf$/i.test(file.name)) {
    const pdfjs = await import('pdfjs-dist');
    const worker = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
    pdfjs.GlobalWorkerOptions.workerSrc = worker;
    const loading = pdfjs.getDocument({
      data: new Uint8Array(await file.arrayBuffer()),
      useWorkerFetch: false,
    });
    try {
      const pdf = await loading.promise;
      if (pdf.numPages > 100) throw new Error('Choose a PDF of at most 100 pages.');
      const pages: string[] = [];
      for (let n = 1; n <= pdf.numPages; n++) {
        const page = await pdf.getPage(n);
        const content = await page.getTextContent();
        pages.push(
          content.items
            .map((item) => ('str' in item ? item.str + (item.hasEOL ? '\n' : ' ') : ''))
            .join(''),
        );
        if (pages.join('\n').length > 100000)
          throw new Error('Extracted document exceeds 100,000 characters.');
      }
      const text = pages.join('\n\n');
      if (!text.trim())
        throw new Error('This PDF has no text layer. Use local OCR before importing it.');
      return text;
    } finally {
      await loading.destroy();
    }
  }
  if (!/\.(txt|md|json|csv)$/i.test(file.name))
    throw new Error('Supported: .txt, .md, .json, .csv, and text-based .pdf');
  const text = await file.text();
  if (text.length > 100000) throw new Error('Limit documents to 100,000 characters.');
  return text;
}
