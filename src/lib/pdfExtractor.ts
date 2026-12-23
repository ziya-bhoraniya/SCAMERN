import type { DocumentMetadata } from '../types';

export const MAX_PDF_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_PDF_PAGES = 20;
export const MAX_EXTRACTED_CHARS = 30000;
const MIN_READABLE_CHARS = 15;

export type PdfExtractionErrorCode =
  | 'unsupported-type'
  | 'oversized'
  | 'empty'
  | 'invalid-pdf'
  | 'password-protected'
  | 'no-readable-text'
  | 'extraction-failed';

export class PdfExtractionError extends Error {
  public readonly code: PdfExtractionErrorCode;

  constructor(code: PdfExtractionErrorCode, message: string) {
    super(message);
    this.name = 'PdfExtractionError';
    this.code = code;
  }
}

export interface PdfExtractionResult {
  fileName: string;
  fileSize: number;
  pageCount: number;
  extractedText: string;
  truncated: boolean;
  metadata?: DocumentMetadata;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

function hasPdfSignature(bytes: Uint8Array): boolean {
  // PDF spec allows the %PDF- header anywhere within the first 1024 bytes.
  const limit = Math.min(bytes.length, 1024) - 5;
  for (let i = 0; i <= limit; i++) {
    if (
      bytes[i] === 0x25 && // %
      bytes[i + 1] === 0x50 && // P
      bytes[i + 2] === 0x44 && // D
      bytes[i + 3] === 0x46 && // F
      bytes[i + 4] === 0x2d // -
    ) {
      return true;
    }
  }
  return false;
}

export function validatePdfFile(file: File): void {
  const lowerName = file.name.trim().toLowerCase();
  const hasPdfExtension = lowerName.endsWith('.pdf');
  const hasPdfMime =
    file.type === '' || file.type === 'application/pdf' || file.type === 'application/x-pdf';

  if (!hasPdfExtension || !hasPdfMime) {
    throw new PdfExtractionError(
      'unsupported-type',
      'Only PDF files (.pdf) are supported. Please upload your offer letter as a PDF.'
    );
  }

  if (file.size === 0) {
    throw new PdfExtractionError(
      'empty',
      'This PDF file appears to be empty. Please select a valid offer letter PDF.'
    );
  }

  if (file.size > MAX_PDF_BYTES) {
    throw new PdfExtractionError(
      'oversized',
      `File exceeds the 10 MB limit (${formatFileSize(file.size)}). Please upload a smaller PDF.`
    );
  }
}

export async function extractTextFromPdf(file: File): Promise<PdfExtractionResult> {
  validatePdfFile(file);

  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  if (!hasPdfSignature(bytes)) {
    throw new PdfExtractionError(
      'invalid-pdf',
      'This file does not appear to be a valid PDF document. Please check the file and try again.'
    );
  }

  const [pdfjsLib, workerModule] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);

  pdfjsLib.GlobalWorkerOptions.workerSrc = workerModule.default;

  let loadingTask: ReturnType<typeof pdfjsLib.getDocument> | null = null;

  try {
    loadingTask = pdfjsLib.getDocument({
      data: bytes,
      useSystemFonts: false,
      verbosity: 0,
    });

    const pdfDocument = await loadingTask.promise;

    const totalPages = pdfDocument.numPages;
    const pagesToRead = Math.min(totalPages, MAX_PDF_PAGES);
    const chunks: string[] = [];
    let totalLength = 0;
    let truncated = totalPages > MAX_PDF_PAGES;

    for (let pageNum = 1; pageNum <= pagesToRead; pageNum++) {
      const page = await pdfDocument.getPage(pageNum);
      const content = await page.getTextContent();
      const pageParts: string[] = [];

      for (const item of content.items) {
        if ('str' in item && typeof item.str === 'string') {
          const text = item.str.trim();
          if (text) pageParts.push(text);
          if ('hasEOL' in item && item.hasEOL) {
            pageParts.push('\n');
          }
        }
      }

      const pageText = pageParts
        .join(' ')
        .replace(/ *\n */g, '\n')
        .replace(/[ \t]+/g, ' ')
        .trim();

      if (pageText) {
        const remaining = MAX_EXTRACTED_CHARS - totalLength;
        if (pageText.length > remaining) {
          chunks.push(pageText.slice(0, Math.max(0, remaining)));
          truncated = true;
          break;
        }
        chunks.push(pageText);
        totalLength += pageText.length + 2;
      }
    }

    const extractedText = chunks.join('\n\n').trim();

    if (extractedText.length < MIN_READABLE_CHARS) {
      throw new PdfExtractionError(
        'no-readable-text',
        'No readable text could be extracted from this PDF. It may be a scanned image. You can still analyze the offer by filling in the form details manually.'
      );
    }

    let metadata: DocumentMetadata | undefined;
    try {
      const metaResult = await pdfDocument.getMetadata();
      const info = (metaResult?.info ?? {}) as Record<string, unknown>;
      const safeStr = (val: unknown, max = 140): string | undefined => {
        if (typeof val !== 'string') return undefined;
        const trimmed = val.trim();
        return trimmed ? trimmed.slice(0, max) : undefined;
      };
      metadata = {
        title: safeStr(info.Title),
        author: safeStr(info.Author),
        subject: safeStr(info.Subject),
        creator: safeStr(info.Creator),
        producer: safeStr(info.Producer),
        creationDate: safeStr(info.CreationDate, 60),
        modDate: safeStr(info.ModDate, 60),
        pdfVersion: safeStr(info.PDFFormatVersion, 20),
        pageCount: totalPages,
      };
    } catch {
      metadata = { pageCount: totalPages };
    }

    return {
      fileName: file.name,
      fileSize: file.size,
      pageCount: totalPages,
      extractedText,
      truncated,
      metadata,
    };
  } catch (error) {
    if (error instanceof PdfExtractionError) {
      throw error;
    }

    if (
      typeof error === 'object' &&
      error !== null &&
      'name' in error &&
      String((error as { name: unknown }).name) === 'PasswordException'
    ) {
      throw new PdfExtractionError(
        'password-protected',
        'This PDF is password-protected and cannot be read. Please upload an unlocked copy or fill in the details manually.'
      );
    }

    if (
      typeof error === 'object' &&
      error !== null &&
      'name' in error &&
      String((error as { name: unknown }).name) === 'InvalidPDFException'
    ) {
      throw new PdfExtractionError(
        'invalid-pdf',
        'This PDF appears corrupted or unreadable. Please try exporting it again.'
      );
    }

    throw new PdfExtractionError(
      'extraction-failed',
      'Could not read text from this PDF. Please try another file or enter the details manually.'
    );
  } finally {
    if (loadingTask) {
      await loadingTask.destroy().catch(() => undefined);
    }
  }
}
