export const MAX_FILE = 5 * 1024 * 1024;

export const formats = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function pdfPageText(items) {
  const parts = [];
  let previous;
  for (const item of items) {
    if (item.str === undefined || (!item.str && !item.hasEOL)) continue;
    if (previous) {
      const baselineChanged = item.str.trim() && previous.str.trim() &&
        Math.abs(item.transform[5] - previous.transform[5]) >
          Math.max(2, Math.min(item.height, previous.height) * 0.45);
      parts.push(previous.hasEOL || baselineChanged ? '\n' : ' ');
    }
    parts.push(item.str);
    previous = item;
  }
  return parts.join('');
}

export async function extractResume(bytes, extension) {
  let text;
  try {
    if (extension === 'pdf') {
      const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
      const task = getDocument({ data: new Uint8Array(bytes), isEvalSupported: false, useSystemFonts: true });
      try {
        const pdf = await task.promise;
        if (pdf.numPages > 30) throw new HttpError(422, 'Please upload a resume with 30 pages or fewer.');
        const pages = [];
        for (let i = 1; i <= pdf.numPages; i += 1) {
          const page = await pdf.getPage(i);
          const { items } = await page.getTextContent();
          pages.push(pdfPageText(items));
        }
        text = pages.join('\n\n');
      } finally {
        await task.destroy();
      }
    } else if (extension === 'docx') {
      const { extractRawText } = (await import('mammoth')).default;
      ({ value: text } = await extractRawText({ buffer: bytes }));
    } else {
      const { default: WordExtractor } = await import('word-extractor');
      const doc = await new WordExtractor().extract(bytes);
      text = doc.getBody();
    }
  } catch (error) {
    if (error instanceof HttpError || error.code === 'ERR_MODULE_NOT_FOUND') throw error;
    throw new HttpError(422, 'This document could not be read. Try a text-based PDF or an unlocked Word document.');
  }

  const normalized = text.replace(/\r\n?/g, '\n').replace(/[^\S\n]+/g, ' ')
    .replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  if (normalized.length < 35) throw new HttpError(422, 'There is too little readable text. If this is a scan, export a text-based copy.');
  if (normalized.length > 45_000) throw new HttpError(422, 'This document contains too much text. Upload a shorter resume.');
  return normalized;
}
