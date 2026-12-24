import type {
  DocumentMetadata,
  ImageDocumentType,
  SupportedDocumentType,
} from '../types';
import {
  extractTextFromPdf,
  formatFileSize,
  MAX_EXTRACTED_CHARS,
  MAX_PDF_BYTES,
  PdfExtractionError,
} from './pdfExtractor';
import { extractTextFromRtf } from './rtfParser';

export type { SupportedDocumentType };

export const MAX_DOCUMENT_BYTES = MAX_PDF_BYTES; // 10 MB for documents
export const MAX_IMAGE_BYTES = 6 * 1024 * 1024; // 6 MB for images
const MIN_READABLE_CHARS = 15;

export const SUPPORTED_DOCUMENT_EXTENSIONS = ['pdf', 'doc', 'docx', 'txt', 'rtf'] as const;
export const SUPPORTED_IMAGE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp'] as const;
export const ALL_SUPPORTED_EXTENSIONS = [
  ...SUPPORTED_DOCUMENT_EXTENSIONS,
  ...SUPPORTED_IMAGE_EXTENSIONS,
] as const;

export const ACCEPT_ATTRIBUTE =
  '.pdf,.doc,.docx,.txt,.rtf,.jpg,.jpeg,.png,.webp,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,application/rtf,text/rtf,image/jpeg,image/png,image/webp';

export function isImageDocumentType(
  type: SupportedDocumentType
): type is ImageDocumentType {
  return type === 'jpg' || type === 'jpeg' || type === 'png' || type === 'webp';
}

export function getFormatDisplayLabel(type: SupportedDocumentType): string {
  return type.toUpperCase();
}

export function getSourcePlatformForFormat(type: SupportedDocumentType): string {
  if (isImageDocumentType(type)) {
    return `${type.toUpperCase()} Offer Letter Image`;
  }
  return `${type.toUpperCase()} Offer Letter`;
}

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
  mimeType: string;
  pageCount?: number;
  wordCount: number;
  extractedText: string;
  truncated: boolean;
  metadata?: DocumentMetadata;
  isImage?: boolean;
  imageBase64?: string;
  imagePreviewUrl?: string;
  imageWidth?: number;
  imageHeight?: number;
}

export { formatFileSize };

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

function sanitizeClientFileName(name: string): string {
  return name
    .replace(/^.*[/\\]/, '')
    .replace(/[\x00-\x1f\x7f]/g, '')
    .trim()
    .slice(0, 255);
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

const MIME_ALLOWLIST: Record<SupportedDocumentType, Set<string>> = {
  pdf: new Set(['', 'application/pdf', 'application/x-pdf']),
  doc: new Set(['', 'application/msword', 'application/octet-stream', 'application/vnd.ms-office']),
  docx: new Set([
    '',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/octet-stream',
    'application/zip',
  ]),
  txt: new Set(['', 'text/plain', 'application/octet-stream']),
  rtf: new Set(['', 'application/rtf', 'text/rtf', 'application/octet-stream']),
  jpg: new Set(['', 'image/jpeg', 'image/jpg']),
  jpeg: new Set(['', 'image/jpeg', 'image/jpg']),
  png: new Set(['', 'image/png']),
  webp: new Set(['', 'image/webp']),
};

function detectFileType(file: File): SupportedDocumentType {
  const lowerName = file.name.trim().toLowerCase();
  const mime = file.type.trim().toLowerCase();
  const dot = lowerName.lastIndexOf('.');
  const ext = dot >= 0 ? lowerName.slice(dot + 1) : '';

  if (
    ALL_SUPPORTED_EXTENSIONS.includes(ext as (typeof ALL_SUPPORTED_EXTENSIONS)[number])
  ) {
    const typedExt = ext as SupportedDocumentType;
    if (MIME_ALLOWLIST[typedExt].has(mime)) {
      return typedExt;
    }
    throw new DocumentExtractionError(
      'unsupported-type',
      `The file type (${mime}) does not match the .${typedExt.toUpperCase()} extension. Please upload a valid file.`
    );
  }

  throw new DocumentExtractionError(
    'unsupported-type',
    'Unsupported file format. Please upload PDF, DOC, DOCX, TXT, RTF, JPG, JPEG, PNG, or WEBP.'
  );
}

function hasZipSignature(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    bytes[2] === 0x03 &&
    bytes[3] === 0x04
  );
}

function hasOle2Signature(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 8 &&
    bytes[0] === 0xd0 &&
    bytes[1] === 0xcf &&
    bytes[2] === 0x11 &&
    bytes[3] === 0xe0 &&
    bytes[4] === 0xa1 &&
    bytes[5] === 0xb1 &&
    bytes[6] === 0x1a &&
    bytes[7] === 0xe1
  );
}

function hasRtfSignature(bytes: Uint8Array): boolean {
  const head = new TextDecoder('utf-8', { fatal: false })
    .decode(bytes.subarray(0, Math.min(bytes.length, 64)))
    .trimStart();
  return head.startsWith('{\\rtf');
}

function hasPlainTextBytes(bytes: Uint8Array): boolean {
  const sample = bytes.subarray(0, Math.min(bytes.length, 4096));
  for (let i = 0; i < sample.length; i++) {
    if (sample[i] === 0x00) return false;
  }
  return true;
}

function hasJpegSignature(bytes: Uint8Array): boolean {
  return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

function hasPngSignature(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  );
}

function hasWebpSignature(bytes: Uint8Array): boolean {
  if (bytes.length < 12) return false;
  const riff = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  const webp = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
  return riff === 'RIFF' && webp === 'WEBP';
}

function verifyClientImageSignature(
  type: ImageDocumentType,
  bytes: Uint8Array
): boolean {
  if (type === 'jpg' || type === 'jpeg') return hasJpegSignature(bytes);
  if (type === 'png') return hasPngSignature(bytes);
  return hasWebpSignature(bytes);
}

async function readImageDimensions(
  previewUrl: string
): Promise<{ width?: number; height?: number }> {
  if (typeof Image === 'undefined') return {};
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => resolve({});
    img.src = previewUrl;
  });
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
      fileName: sanitizeClientFileName(file.name),
      fileType: 'docx',
      fileSize: file.size,
      mimeType:
        file.type ||
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      wordCount: countWords(extractedText),
      extractedText,
      truncated,
    };
  } catch (error) {
    if (error instanceof DocumentExtractionError) throw error;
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

async function extractTextFromLegacyDoc(
  file: File
): Promise<DocumentExtractionResult> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  if (!hasOle2Signature(bytes) && !hasRtfSignature(bytes)) {
    throw new DocumentExtractionError(
      'invalid-document',
      'This file does not appear to be a valid .doc Word document. Renamed files are not supported.'
    );
  }

  // Some editors save RTF content with a .doc extension
  if (hasRtfSignature(bytes)) {
    const rawRtf = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    const cleaned = extractTextFromRtf(rawRtf);
    if (cleaned.length < MIN_READABLE_CHARS) {
      throw new DocumentExtractionError(
        'no-readable-text',
        'No readable text could be extracted from this .doc file.'
      );
    }
    const truncated = cleaned.length > MAX_EXTRACTED_CHARS;
    const extractedText = truncated ? cleaned.slice(0, MAX_EXTRACTED_CHARS) : cleaned;
    return {
      fileName: sanitizeClientFileName(file.name),
      fileType: 'doc',
      fileSize: file.size,
      mimeType: file.type || 'application/msword',
      wordCount: countWords(extractedText),
      extractedText,
      truncated,
    };
  }

  // Binary OLE2 .doc -> validate and extract on the Express server
  const base64 = arrayBufferToBase64(buffer);
  const response = await fetch('/api/documents/extract', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fileName: sanitizeClientFileName(file.name),
      mimeType: file.type || 'application/msword',
      dataBase64: base64,
    }),
  });

  if (!response.ok) {
    let message =
      'Could not extract text from this .doc file. Please try saving it as .docx or .pdf.';
    try {
      const payload = (await response.json()) as { message?: string };
      if (payload.message) message = payload.message;
    } catch {
      // Keep default message
    }
    throw new DocumentExtractionError('extraction-failed', message);
  }

  const data = (await response.json()) as {
    extractedText?: string;
    wordCount?: number;
    truncated?: boolean;
  };
  const extractedText = (data.extractedText ?? '').trim();
  if (extractedText.length < MIN_READABLE_CHARS) {
    throw new DocumentExtractionError(
      'no-readable-text',
      'No readable text could be extracted from this .doc file.'
    );
  }

  return {
    fileName: sanitizeClientFileName(file.name),
    fileType: 'doc',
    fileSize: file.size,
    mimeType: file.type || 'application/msword',
    wordCount: data.wordCount ?? countWords(extractedText),
    extractedText,
    truncated: Boolean(data.truncated),
  };
}

async function extractTextFromTxt(file: File): Promise<DocumentExtractionResult> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  if (!hasPlainTextBytes(bytes)) {
    throw new DocumentExtractionError(
      'invalid-document',
      'This file contains binary data and does not appear to be a valid plain-text (.txt) file.'
    );
  }

  const raw = new TextDecoder('utf-8', { fatal: false })
    .decode(bytes)
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (raw.length < MIN_READABLE_CHARS) {
    throw new DocumentExtractionError(
      'no-readable-text',
      'This text file does not contain enough readable offer-letter content to analyze.'
    );
  }

  const truncated = raw.length > MAX_EXTRACTED_CHARS;
  const extractedText = truncated ? raw.slice(0, MAX_EXTRACTED_CHARS) : raw;

  return {
    fileName: sanitizeClientFileName(file.name),
    fileType: 'txt',
    fileSize: file.size,
    mimeType: 'text/plain',
    wordCount: countWords(extractedText),
    extractedText,
    truncated,
  };
}

async function extractTextFromRtfFile(
  file: File
): Promise<DocumentExtractionResult> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  if (!hasRtfSignature(bytes)) {
    throw new DocumentExtractionError(
      'invalid-document',
      'This file does not appear to be a valid Rich Text Format (.rtf) document.'
    );
  }

  const rawRtf = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  const cleaned = extractTextFromRtf(rawRtf);

  if (cleaned.length < MIN_READABLE_CHARS) {
    throw new DocumentExtractionError(
      'no-readable-text',
      'No readable text could be extracted from this .rtf file.'
    );
  }

  const truncated = cleaned.length > MAX_EXTRACTED_CHARS;
  const extractedText = truncated ? cleaned.slice(0, MAX_EXTRACTED_CHARS) : cleaned;

  return {
    fileName: sanitizeClientFileName(file.name),
    fileType: 'rtf',
    fileSize: file.size,
    mimeType: 'application/rtf',
    wordCount: countWords(extractedText),
    extractedText,
    truncated,
  };
}

async function prepareImageDocument(
  file: File,
  type: ImageDocumentType
): Promise<DocumentExtractionResult> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  if (!verifyClientImageSignature(type, bytes)) {
    throw new DocumentExtractionError(
      'invalid-document',
      `This file does not appear to be a valid .${type.toUpperCase()} image. Renamed or corrupted files are not supported.`
    );
  }

  const canonicalMime =
    type === 'jpg' || type === 'jpeg'
      ? 'image/jpeg'
      : type === 'png'
      ? 'image/png'
      : 'image/webp';

  const base64 = arrayBufferToBase64(buffer);
  const previewUrl =
    typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
      ? URL.createObjectURL(file)
      : undefined;
  const dims = previewUrl ? await readImageDimensions(previewUrl) : {};

  return {
    fileName: sanitizeClientFileName(file.name),
    fileType: type,
    fileSize: file.size,
    mimeType: canonicalMime,
    wordCount: 0,
    extractedText: '',
    truncated: false,
    isImage: true,
    imageBase64: base64,
    imagePreviewUrl: previewUrl,
    imageWidth: dims.width,
    imageHeight: dims.height,
  };
}

export async function extractTextFromDocument(
  file: File,
  onProgress?: (percent: number, stage: string) => void
): Promise<DocumentExtractionResult> {
  onProgress?.(12, 'Validating file type and size...');
  const fileType = detectFileType(file);

  if (file.size === 0) {
    throw new DocumentExtractionError(
      'empty',
      'This file appears to be empty. Please select a valid offer letter document or image.'
    );
  }

  const maxBytes = isImageDocumentType(fileType)
    ? MAX_IMAGE_BYTES
    : MAX_DOCUMENT_BYTES;
  if (file.size > maxBytes) {
    throw new DocumentExtractionError(
      'oversized',
      `File exceeds the ${isImageDocumentType(fileType) ? '6 MB' : '10 MB'} limit (${formatFileSize(file.size)}). Please upload a smaller file.`
    );
  }

  onProgress?.(38, 'Inspecting file signature...');

  if (isImageDocumentType(fileType)) {
    onProgress?.(65, 'Preparing image preview for Gemini AI vision...');
    const imgResult = await prepareImageDocument(file, fileType);
    onProgress?.(100, 'Image ready for analysis.');
    return imgResult;
  }

  if (fileType === 'docx') {
    onProgress?.(65, 'Reading Word (.docx) document text...');
    const res = await extractTextFromDocx(file);
    onProgress?.(100, 'Document ready for analysis.');
    return res;
  }

  if (fileType === 'doc') {
    onProgress?.(65, 'Extracting legacy Word (.doc) content securely...');
    const res = await extractTextFromLegacyDoc(file);
    onProgress?.(100, 'Document ready for analysis.');
    return res;
  }

  if (fileType === 'txt') {
    onProgress?.(70, 'Reading plain-text document...');
    const res = await extractTextFromTxt(file);
    onProgress?.(100, 'Document ready for analysis.');
    return res;
  }

  if (fileType === 'rtf') {
    onProgress?.(70, 'Parsing Rich Text (.rtf) document...');
    const res = await extractTextFromRtfFile(file);
    onProgress?.(100, 'Document ready for analysis.');
    return res;
  }

  // PDF
  onProgress?.(60, 'Reading PDF pages and metadata...');
  try {
    const pdfResult = await extractTextFromPdf(file);
    onProgress?.(100, 'Document ready for analysis.');
    return {
      fileName: sanitizeClientFileName(pdfResult.fileName),
      fileType: 'pdf',
      fileSize: pdfResult.fileSize,
      mimeType: 'application/pdf',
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
