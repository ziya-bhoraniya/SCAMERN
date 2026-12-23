import type { DocumentMetadata } from '../types';
import {
  extractTextFromPdf,
  formatFileSize,
  MAX_EXTRACTED_CHARS,
  MAX_PDF_BYTES,
  PdfExtractionError,
} from './pdfExtractor';

export const MAX_DOCUMENT_BYTES = MAX_PDF_BYTES; // 10 MB
const MIN_READABLE_CHARS = 15;

export type SupportedDocumentType = 'pdf' | 'docx';

export type DocumentExtractionErrorCode =
  | 'unsupported-type'
  | 'oversized'
  | 'empty'
  | 'invalid-document'
  | 'password-protected'
  | 'no-readable-text'
  | 'extraction-failed';

export class DocumentExtractionError extends Error {
  public readonly code: DocumentExtractionErrorCode;

  constructor(code: DocumentExtractionErrorCode, message: string) {
    super(message);
    this.name = 'DocumentExtractionError';
    this.code = code;
  }
}

export interface DocumentExtractionResult {
  fileName: string;
  fileType: SupportedDocumentType;
  fileSize: number;
  pageCount?: number;
  wordCount: number;
  extractedText: string;
  truncated: boolean;
  metadata?: DocumentMetadata;
}

export { formatFileSize };

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

function detectFileType(file: File): SupportedDocumentType {
  const lowerName = file.name.trim().toLowerCase();
  const mime = file.type.trim().toLowerCase();

  if (lowerName.endsWith('.pdf')) {
    if (mime === '' || mime === 'application/pdf' || mime === 'application/x-pdf') {
      return 'pdf';
    }
  }

  if (lowerName.endsWith('.docx')) {
    if (
      mime === '' ||
      mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
      mime === 'application/octet-stream' ||
      mime === 'application/zip'
    ) {
      return 'docx';
    }
  }

  if (lowerName.endsWith('.doc')) {
    throw new DocumentExtractionError(
      'unsupported-type',
      'Legacy .doc files are not supported. Please save the file as a PDF (.pdf) or Word document (.docx).'
    );
  }

  throw new DocumentExtractionError(
    'unsupported-type',
    'Only PDF (.pdf) and Word (.docx) offer letters are supported.'
  );
}

function hasZipSignature(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 4 &&
    bytes[0] === 0x50 && // P
    bytes[1] === 0x4b && // K
    bytes[2] === 0x03 &&
    bytes[3] === 0x04
  );
}

async function extractTextFromDocx(file: File): Promise<DocumentExtractionResult> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  if (!hasZipSignature(bytes)) {
    throw new DocumentExtractionError(
      'invalid-document',
      'This file does not appear to be a valid .docx Word document. Please check the file and try again.'
    );
  }

  try {
    const mammoth = await import('mammoth');
    const result = await mammoth.extractRawText({ arrayBuffer: buffer });
    const raw = (result.value ?? '')
      .replace(/\r\n/g, '\n')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

    if (raw.length < MIN_READABLE_CHARS) {
      throw new DocumentExtractionError(
        'no-readable-text',
        'No readable text could be extracted from this .docx file. It may contain only images or be empty.'
      );
    }

    const truncated = raw.length > MAX_EXTRACTED_CHARS;
    const extractedText = truncated ? raw.slice(0, MAX_EXTRACTED_CHARS) : raw;

    return {
      fileName: file.name,
      fileType: 'docx',
      fileSize: file.size,
      wordCount: countWords(extractedText),
      extractedText,
      truncated,
    };
  } catch (error) {
    if (error instanceof DocumentExtractionError) {
      throw error;
    }

    const message = error instanceof Error ? error.message.toLowerCase() : '';
    if (message.includes('encrypted') || message.includes('password')) {
      throw new DocumentExtractionError(
        'password-protected',
        'This Word document is password-protected and cannot be read. Please upload an unlocked copy.'
      );
    }

    throw new DocumentExtractionError(
      'extraction-failed',
      'Could not read text from this .docx file. Please try exporting it as a PDF and uploading again.'
    );
  }
}

export async function extractTextFromDocument(
  file: File
): Promise<DocumentExtractionResult> {
  const fileType = detectFileType(file);

  if (file.size === 0) {
    throw new DocumentExtractionError(
      'empty',
      'This file appears to be empty. Please select a valid PDF or DOCX offer letter.'
    );
  }

  if (file.size > MAX_DOCUMENT_BYTES) {
    throw new DocumentExtractionError(
      'oversized',
      `File exceeds the 10 MB limit (${formatFileSize(file.size)}). Please upload a smaller file.`
    );
  }

  if (fileType === 'docx') {
    return extractTextFromDocx(file);
  }

  try {
    const pdfResult = await extractTextFromPdf(file);
    return {
      fileName: pdfResult.fileName,
      fileType: 'pdf',
      fileSize: pdfResult.fileSize,
      pageCount: pdfResult.pageCount,
      wordCount: countWords(pdfResult.extractedText),
      extractedText: pdfResult.extractedText,
      truncated: pdfResult.truncated,
      metadata: pdfResult.metadata,
    };
  } catch (error) {
    if (error instanceof PdfExtractionError) {
      const codeMap: Record<PdfExtractionError['code'], DocumentExtractionErrorCode> = {
        'unsupported-type': 'unsupported-type',
        oversized: 'oversized',
        empty: 'empty',
        'invalid-pdf': 'invalid-document',
        'password-protected': 'password-protected',
        'no-readable-text': 'no-readable-text',
        'extraction-failed': 'extraction-failed',
      };
      throw new DocumentExtractionError(codeMap[error.code], error.message);
    }
    throw new DocumentExtractionError(
      'extraction-failed',
      'Could not read text from this PDF file. Please try another file.'
    );
  }
}
