import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { GoogleGenAI } from '@google/genai';
import WordExtractor from 'word-extractor';
import { extractTextFromRtf } from './src/lib/rtfParser.ts';

const parsedPort = Number(process.env.PORT);
const PORT =
  Number.isInteger(parsedPort) && parsedPort > 0 && parsedPort <= 65535
    ? parsedPort
    : 3000;

interface ModelCandidate {
  id: string;
  thinkingLevel: 'minimal' | 'low';
  textTimeoutMs: number;
}

const MODEL_CANDIDATES: readonly ModelCandidate[] = [
  { id: 'gemini-3.5-flash-lite', thinkingLevel: 'minimal', textTimeoutMs: 10000 },
  { id: 'gemini-4-hydrogen', thinkingLevel: 'low', textTimeoutMs: 16000 },
  { id: 'gemini-helium', thinkingLevel: 'minimal', textTimeoutMs: 16000 },
];
const MODEL_ID = MODEL_CANDIDATES[0].id;
const FALLBACK_MODEL_ID = MODEL_CANDIDATES[1].id;
const DAILY_QUOTA_COOLDOWN_MS = 30 * 60 * 1000; // 30 min cooldown on daily 429 limit
const TRANSIENT_COOLDOWN_MS = 90 * 1000; // 90s cooldown on 503 / timeout / short 429
const IMAGE_ATTEMPT_TIMEOUT_MS = 20000;
const TEXT_TOTAL_BUDGET_MS = 36000;
const IMAGE_TOTAL_BUDGET_MS = 48000;
const RETRY_BACKOFF_MS = 700;
const modelCooldownUntil = new Map<string, number>();
const MAX_DOC_BYTES = 10 * 1024 * 1024; // 10 MB for documents
const MAX_IMAGE_BYTES = 6 * 1024 * 1024; // 6 MB for images
const MAX_TEXT_CHARS = 24000;
const MIN_READABLE_CHARS = 15;
const MIN_WORDS_FOR_STYLE_ANALYSIS = 120;

type SupportedFormat =
  | 'pdf'
  | 'doc'
  | 'docx'
  | 'txt'
  | 'rtf'
  | 'jpg'
  | 'jpeg'
  | 'png'
  | 'webp';

const DOC_FORMATS = new Set<SupportedFormat>(['pdf', 'doc', 'docx', 'txt', 'rtf']);
const IMAGE_FORMATS = new Set<SupportedFormat>(['jpg', 'jpeg', 'png', 'webp']);

const ALLOWED_MIME_MAP: Record<SupportedFormat, Set<string>> = {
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

const CANONICAL_IMAGE_MIME: Record<'jpg' | 'jpeg' | 'png' | 'webp', string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

const EMAIL_PATTERN = /\b([a-zA-Z0-9._%+-]+)@([a-zA-Z0-9.-]+\.[a-zA-Z]{2,})\b/g;
const PHONE_PATTERN = /(?:\+?\d[\d\s().-]{7,}\d)/g;

function redactSensitiveText(raw: string): string {
  return raw
    .replace(EMAIL_PATTERN, '[redacted]@$2')
    .replace(PHONE_PATTERN, '[phone redacted]')
    .slice(0, MAX_TEXT_CHARS);
}

function clampString(val: unknown, max: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, max);
}

function sanitizeFileName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/^.*[/\\]/, '')
    .replace(/[\x00-\x1f\x7f<>:"|?*]/g, '')
    .trim()
    .slice(0, 255);
}

function asBoundedStrings(val: unknown, maxItems = 6, maxLen = 300): string[] {
  if (!Array.isArray(val)) return [];
  return val
    .map((item) => clampString(String(item ?? ''), maxLen))
    .filter(Boolean)
    .slice(0, maxItems);
}

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

function getExtension(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  if (dot < 0) return '';
  return fileName.slice(dot + 1).toLowerCase();
}

function isPdfBuffer(buf: Buffer): boolean {
  const search = buf.subarray(0, Math.min(buf.length, 1024));
  return search.includes(Buffer.from('%PDF-'));
}

function isZipBuffer(buf: Buffer): boolean {
  return (
    buf.length >= 4 &&
    buf[0] === 0x50 &&
    buf[1] === 0x4b &&
    buf[2] === 0x03 &&
    buf[3] === 0x04
  );
}

function isOle2Buffer(buf: Buffer): boolean {
  return (
    buf.length >= 8 &&
    buf[0] === 0xd0 &&
    buf[1] === 0xcf &&
    buf[2] === 0x11 &&
    buf[3] === 0xe0 &&
    buf[4] === 0xa1 &&
    buf[5] === 0xb1 &&
    buf[6] === 0x1a &&
    buf[7] === 0xe1
  );
}

function isRtfBuffer(buf: Buffer): boolean {
  const head = buf.subarray(0, Math.min(buf.length, 64)).toString('utf8').trimStart();
  return head.startsWith('{\\rtf');
}

function isPlainTextBuffer(buf: Buffer): boolean {
  const sample = buf.subarray(0, Math.min(buf.length, 4096));
  for (let i = 0; i < sample.length; i++) {
    if (sample[i] === 0x00) return false;
  }
  return true;
}

function isJpegBuffer(buf: Buffer): boolean {
  return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
}

function isPngBuffer(buf: Buffer): boolean {
  return (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  );
}

function isWebpBuffer(buf: Buffer): boolean {
  return (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  );
}

function decodeBase64Strict(base64Raw: string): Buffer | null {
  const cleaned = base64Raw.replace(/\s+/g, '');
  if (!cleaned || !/^[A-Za-z0-9+/=]+$/.test(cleaned)) return null;
  try {
    return Buffer.from(cleaned, 'base64');
  } catch {
    return null;
  }
}

function verifyFormatSignature(format: SupportedFormat, buf: Buffer): boolean {
  switch (format) {
    case 'pdf':
      return isPdfBuffer(buf);
    case 'docx':
      return isZipBuffer(buf);
    case 'doc':
      // Real legacy Word (.doc) uses OLE2 compound binary; some tools export RTF with .doc extension
      return isOle2Buffer(buf) || isRtfBuffer(buf);
    case 'rtf':
      return isRtfBuffer(buf);
    case 'txt':
      return isPlainTextBuffer(buf);
    case 'jpg':
    case 'jpeg':
      return isJpegBuffer(buf);
    case 'png':
      return isPngBuffer(buf);
    case 'webp':
      return isWebpBuffer(buf);
  }
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) return null;
  return new GoogleGenAI({
    apiKey: apiKey.trim(),
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

const BASE_ANALYSIS_PROPERTIES = {
  fraudLikelihoodScore: {
    type: 'integer',
    description: 'Estimated fraud risk score from 0 to 100 based on provided signals.',
  },
  predictionLabel: {
    type: 'string',
    enum: ['Lower Risk', 'Needs Caution', 'High Risk'],
  },
  confidence: {
    type: 'string',
    enum: ['low', 'moderate', 'high'],
  },
  summary: {
    type: 'string',
    description:
      'Concise 2-3 sentence fraud assessment clearly distinguishing visible facts, suspicious indicators, missing info, and what cannot be verified.',
  },
  keyWarningSigns: {
    type: 'array',
    items: { type: 'string' },
    description: 'Up to 6 concrete warning signs, missing items, or positive checks observed.',
  },
  verificationSteps: {
    type: 'array',
    items: { type: 'string' },
    description: 'Up to 6 specific recommended verification actions for the candidate.',
  },
};

const AUTHENTICITY_SCHEMA_PROPERTY = {
  type: 'object',
  description: 'Include when document text or an image is provided; cautious estimate only.',
  properties: {
    likelihoodLevel: {
      type: 'string',
      enum: ['lower', 'mixed', 'elevated', 'inconclusive'],
    },
    confidence: {
      type: 'string',
      enum: ['low', 'moderate', 'high', 'insufficient_data'],
    },
    summary: { type: 'string' },
    aiIndicators: { type: 'array', items: { type: 'string' } },
    humanIndicators: { type: 'array', items: { type: 'string' } },
    consistencyFindings: { type: 'array', items: { type: 'string' } },
    metadataObservations: { type: 'array', items: { type: 'string' } },
    supportingEvidence: { type: 'array', items: { type: 'string' } },
  },
};

const IMAGE_EXTRACTION_PROPERTIES = {
  extractedText: {
    type: 'string',
    description:
      'For uploaded images only: readable visible text extracted from the offer letter image, with personal email usernames and phone numbers redacted.',
  },
  extractedDetails: {
    type: 'object',
    description: 'For uploaded images only: structured offer fields visibly present in the image.',
    properties: {
      companyName: { type: 'string' },
      roleTitle: { type: 'string' },
      compensation: { type: 'string' },
      joiningDate: { type: 'string' },
      recruiterDomain: { type: 'string' },
      companyAddress: { type: 'string' },
      workMode: {
        type: 'string',
        enum: ['Remote', 'Hybrid', 'On-site', 'Not specified'],
      },
      contactChannel: {
        type: 'string',
        enum: [
          'Corporate Email',
          'Free Webmail (e.g., Gmail/Yahoo)',
          'Messaging App (WhatsApp/Telegram)',
          'Job Portal Message',
          'Not provided',
        ],
      },
      interviewProcess: {
        type: 'string',
        enum: [
          'Multiple Structured Rounds',
          'Single Video/Phone Call',
          'Text/Chat Only',
          'No Interview Held',
          'Not yet scheduled',
        ],
      },
      paymentMentioned: {
        type: 'string',
        enum: [
          'None mentioned',
          'Registration or training fee',
          'Security deposit / refundable fee',
          'Equipment / software purchase request',
        ],
      },
      offerUrgency: {
        type: 'string',
        enum: ['Standard timeline', 'Same-day pressure (< 24 hours)', 'Not specified'],
      },
    },
  },
};

const REQUIRED_ANALYSIS_FIELDS = [
  'fraudLikelihoodScore',
  'predictionLabel',
  'confidence',
  'summary',
  'keyWarningSigns',
  'verificationSteps',
];

function buildResponseSchema(options: { includeDocument: boolean; includeImage: boolean }) {
  return {
    type: 'object',
    properties: {
      ...BASE_ANALYSIS_PROPERTIES,
      ...(options.includeImage ? IMAGE_EXTRACTION_PROPERTIES : {}),
      ...(options.includeDocument ? { authenticity: AUTHENTICITY_SCHEMA_PROPERTY } : {}),
    },
    required: REQUIRED_ANALYSIS_FIELDS,
  };
}

function getErrorStatus(err: unknown): number | null {
  if (typeof err === 'object' && err !== null && 'status' in err) {
    const status = Number((err as { status: unknown }).status);
    if (Number.isInteger(status) && status >= 100 && status <= 599) {
      return status;
    }
  }
  return null;
}

function isTimeoutError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  return (
    err.name === 'AbortError' ||
    err.name === 'TimeoutError' ||
    /timeout|timed out|aborted/i.test(err.message)
  );
}

function isDailyQuotaError(err: unknown): boolean {
  const status = getErrorStatus(err);
  if (status !== 429) return false;
  const msg = err instanceof Error ? err.message : '';
  return /per day|daily|requests per day/i.test(msg);
}

function isOverloadError(err: unknown): boolean {
  const status = getErrorStatus(err);
  return status === 503 || status === 504 || isTimeoutError(err);
}

function shouldFailoverToNextModel(err: unknown): boolean {
  const status = getErrorStatus(err);
  if (status !== null) {
    return status === 429 || status >= 500 || status === 404;
  }
  if (err instanceof Error) {
    return /timeout|timed out|abort|network|fetch|econnreset|socket|temporar|rate.?limit|quota|high demand/i.test(
      err.message
    );
  }
  return false;
}

function getOrderedModelCandidates(): ModelCandidate[] {
  const now = Date.now();
  const ready = MODEL_CANDIDATES.filter((m) => (modelCooldownUntil.get(m.id) ?? 0) <= now);
  if (ready.length > 0) {
    const cooling = MODEL_CANDIDATES.filter(
      (m) => (modelCooldownUntil.get(m.id) ?? 0) > now
    );
    return [...ready, ...cooling];
  }
  return [...MODEL_CANDIDATES];
}

function withAttemptTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  modelId: string
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      const timeoutErr = new Error(`Gemini model ${modelId} timed out after ${timeoutMs}ms`);
      timeoutErr.name = 'TimeoutError';
      reject(timeoutErr);
    }, timeoutMs);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function parseJsonObjectSafely(raw: string): Record<string, unknown> {
  const trimmed = raw.trim();
  try {
    return JSON.parse(trimmed) as Record<string, unknown>;
  } catch {
    const fenced = trimmed.match(/```json\s*([\s\S]*?)\s*```/i);
    if (fenced?.[1]) {
      return JSON.parse(fenced[1].trim()) as Record<string, unknown>;
    }
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(trimmed.slice(start, end + 1)) as Record<string, unknown>;
    }
    throw new Error('Invalid JSON response from Gemini');
  }
}

const SYSTEM_INSTRUCTION = `You are SCAMERN's careful job and internship fraud analysis engine.
Analyze the provided redacted opportunity details, document text, or offer-letter image objectively.
Rules:
1. Never claim definitive proof of fraud or employer legitimacy based on text or visual appearance alone; frame all findings as estimated risk indicators.
2. Never invent company facts, registrations, or verification evidence not present in the input.
3. Explicitly distinguish between: (a) visible/stated details, (b) suspicious indicators, (c) missing information, and (d) items unable to verify from the document alone.
4. Flag upfront fees, refundable deposits, equipment purchase requests, free webmail or chat-only recruiting, skipped/chat-only interviews, unrealistic compensation, high-urgency pressure, vague roles, mismatched logos/domains, and missing company details.
5. For document authenticity (when document text or an image is included): NEVER claim AI-generated content or visual forgery can be conclusively proven from style, layout, or metadata. Use cautious likelihood wording (lower, mixed, elevated, or inconclusive). If fewer than 120 words are visible or signals conflict, output "inconclusive".
6. Keep every output free of personal email usernames and phone numbers (use domain-only, e.g., "gmail.com", and "[phone redacted]").
7. Keep responses concise, factual, and professional.`;

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '15mb' }));

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    status: 'ok',
    aiEngine: 'gemini',
    configured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    model: MODEL_ID,
    fallbackModel: FALLBACK_MODEL_ID,
    fallbackModels: MODEL_CANDIDATES.slice(1).map((m) => m.id),
    supportedFormats: Array.from([...DOC_FORMATS, ...IMAGE_FORMATS]),
  });
});

/**
 * Server-side validation & extraction endpoint for uploaded document formats
 * that require server parsing (especially legacy binary .doc OLE2 files) and
 * strict magic-byte validation for .doc, .docx, .txt, and .rtf.
 */
app.post('/api/documents/extract', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const fileName = sanitizeFileName(body.fileName);
  const declaredMime = clampString(body.mimeType, 120).toLowerCase();
  const base64Data = typeof body.dataBase64 === 'string' ? body.dataBase64 : '';

  if (!fileName || !base64Data) {
    res.status(400).json({
      error: 'invalid_request',
      message: 'Missing file name or file payload.',
    });
    return;
  }

  const ext = getExtension(fileName) as SupportedFormat;
  if (!DOC_FORMATS.has(ext) && !IMAGE_FORMATS.has(ext)) {
    res.status(415).json({
      error: 'unsupported_format',
      message:
        'Unsupported file format. Allowed formats: PDF, DOC, DOCX, TXT, RTF, JPG, JPEG, PNG, and WEBP.',
    });
    return;
  }

  if (!ALLOWED_MIME_MAP[ext].has(declaredMime)) {
    res.status(415).json({
      error: 'mime_mismatch',
      message: `The file MIME type does not match the .${ext} extension.`,
    });
    return;
  }

  const buffer = decodeBase64Strict(base64Data);
  if (!buffer || buffer.length === 0) {
    res.status(400).json({
      error: 'empty_file',
      message: 'The uploaded file appears empty or corrupted.',
    });
    return;
  }

  const maxBytes = IMAGE_FORMATS.has(ext) ? MAX_IMAGE_BYTES : MAX_DOC_BYTES;
  if (buffer.length > maxBytes) {
    res.status(413).json({
      error: 'file_too_large',
      message: `File exceeds the ${IMAGE_FORMATS.has(ext) ? '6 MB' : '10 MB'} limit.`,
    });
    return;
  }

  if (!verifyFormatSignature(ext, buffer)) {
    res.status(415).json({
      error: 'invalid_signature',
      message: `The file contents do not match a valid .${ext.toUpperCase()} file. Renamed or corrupted files cannot be processed.`,
    });
    return;
  }

  try {
    let rawText = '';

    if (ext === 'doc') {
      if (isRtfBuffer(buffer)) {
        rawText = extractTextFromRtf(buffer.toString('utf8'));
      } else {
        const extractor = new WordExtractor();
        const extracted = await extractor.extract(buffer);
        rawText = [
          extracted.getHeaders({ includeFooters: false }),
          extracted.getBody(),
          extracted.getTextboxes(),
        ]
          .filter(Boolean)
          .join('\n\n');
      }
    } else if (ext === 'rtf') {
      rawText = extractTextFromRtf(buffer.toString('utf8'));
    } else if (ext === 'txt') {
      rawText = buffer.toString('utf8');
    } else {
      res.json({
        fileName,
        fileType: ext,
        fileSize: buffer.length,
        validated: true,
        extractedText: '',
        wordCount: 0,
        truncated: false,
      });
      return;
    }

    const cleaned = rawText
      .replace(/\r\n/g, '\n')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

    if (cleaned.length < MIN_READABLE_CHARS) {
      res.status(422).json({
        error: 'no_readable_text',
        message: `No readable text could be extracted from this .${ext.toUpperCase()} file.`,
      });
      return;
    }

    const truncated = cleaned.length > MAX_TEXT_CHARS;
    const extractedText = truncated ? cleaned.slice(0, MAX_TEXT_CHARS) : cleaned;

    res.json({
      fileName,
      fileType: ext,
      fileSize: buffer.length,
      validated: true,
      extractedText,
      wordCount: countWords(extractedText),
      truncated,
    });
  } catch (err) {
    const safeName = err instanceof Error ? err.name : 'DocumentExtractError';
    console.error(`Document extraction failed (${ext}):`, safeName);
    res.status(422).json({
      error: 'extraction_failed',
      message: `Unable to read this .${ext.toUpperCase()} file. It may be password-protected or corrupted.`,
    });
  }
});

app.post('/api/ai/analyze', async (req: Request, res: Response) => {
  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'ai_not_configured',
      message: 'Gemini AI service is not configured on the server.',
    });
    return;
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  const input = (body.input ?? {}) as Record<string, unknown>;
  const documentTextRaw = clampString(body.documentText, MAX_TEXT_CHARS);
  const rawFileType = clampString(body.fileType, 12).toLowerCase() as SupportedFormat;
  const fileType: SupportedFormat | null =
    DOC_FORMATS.has(rawFileType) || IMAGE_FORMATS.has(rawFileType)
      ? rawFileType
      : null;
  const metadata = (body.metadata ?? {}) as Record<string, unknown>;
  const imageObj = (body.imageData ?? null) as Record<string, unknown> | null;

  let validatedImageBuffer: Buffer | null = null;
  let validatedImageMime: string | null = null;
  let validatedImageFormat: 'jpg' | 'jpeg' | 'png' | 'webp' | null = null;

  if (imageObj && typeof imageObj === 'object') {
    const imgFormat = clampString(imageObj.fileType, 12).toLowerCase() as
      | 'jpg'
      | 'jpeg'
      | 'png'
      | 'webp';
    const imgMime = clampString(imageObj.mimeType, 80).toLowerCase();
    const imgBase64 = typeof imageObj.base64 === 'string' ? imageObj.base64 : '';
    const imgName = sanitizeFileName(imageObj.fileName);

    if (!IMAGE_FORMATS.has(imgFormat) || !ALLOWED_MIME_MAP[imgFormat].has(imgMime)) {
      res.status(415).json({
        error: 'unsupported_image_format',
        message: 'Only JPG, JPEG, PNG, and WEBP images are supported.',
      });
      return;
    }

    const nameExt = getExtension(imgName);
    if (imgName && !IMAGE_FORMATS.has(nameExt as SupportedFormat)) {
      res.status(415).json({
        error: 'invalid_image_extension',
        message: 'Image file extension does not match an allowed image format.',
      });
      return;
    }

    const imgBuf = decodeBase64Strict(imgBase64);
    if (!imgBuf || imgBuf.length === 0) {
      res.status(400).json({
        error: 'empty_image',
        message: 'The uploaded image is empty or unreadable.',
      });
      return;
    }

    if (imgBuf.length > MAX_IMAGE_BYTES) {
      res.status(413).json({
        error: 'image_too_large',
        message: 'Image exceeds the 6 MB maximum size limit.',
      });
      return;
    }

    if (!verifyFormatSignature(imgFormat, imgBuf)) {
      res.status(415).json({
        error: 'invalid_image_signature',
        message: `The uploaded file bytes do not match a valid ${imgFormat.toUpperCase()} image.`,
      });
      return;
    }

    validatedImageBuffer = imgBuf;
    validatedImageFormat = imgFormat;
    validatedImageMime = CANONICAL_IMAGE_MIME[imgFormat];
  }

  const safeDocText = documentTextRaw ? redactSensitiveText(documentTextRaw) : '';
  const initialWordCount = safeDocText ? countWords(safeDocText) : 0;

  const safeInput = {
    kind: input.kind === 'job' ? 'job' : 'internship',
    companyName: clampString(input.companyName, 200),
    roleTitle: clampString(input.roleTitle, 200),
    compensation: clampString(input.compensation, 200),
    workMode: clampString(input.workMode, 40),
    recruiterDomain: clampString(input.recruiterDomain, 200)
      .replace(/^.*@/, '')
      .replace(/\s+/g, ''),
    contactChannel: clampString(input.contactChannel, 80),
    interviewProcess: clampString(input.interviewProcess, 80),
    paymentMentioned: clampString(input.paymentMentioned, 100),
    offerUrgency: clampString(input.offerUrgency, 80),
    sourcePlatform: clampString(input.sourcePlatform, 200),
    offerSummary: redactSensitiveText(clampString(input.offerSummary, 4000)),
  };

  if (
    !safeInput.companyName &&
    !safeInput.roleTitle &&
    !safeDocText &&
    !validatedImageBuffer
  ) {
    res.status(400).json({
      error: 'invalid_request',
      message:
        'Please provide opportunity details, document text, or an offer-letter image to analyze.',
    });
    return;
  }

  const safeMeta =
    fileType === 'pdf'
      ? {
          creator: clampString(metadata.creator, 140),
          producer: clampString(metadata.producer, 140),
          title: clampString(metadata.title, 140),
          subject: clampString(metadata.subject, 140),
          creationDate: clampString(metadata.creationDate, 60),
          modDate: clampString(metadata.modDate, 60),
          pdfVersion: clampString(metadata.pdfVersion, 20),
          pageCount:
            typeof metadata.pageCount === 'number' ? metadata.pageCount : undefined,
        }
      : undefined;

  const promptPayload = {
    opportunity: safeInput,
    hasUploadedDocument: Boolean(safeDocText || validatedImageBuffer),
    documentFileType: validatedImageFormat ?? fileType,
    documentWordCount: validatedImageBuffer ? undefined : initialWordCount,
    pdfMetadata: safeMeta,
    ruleBasedScoreHint:
      typeof body.ruleBasedScore === 'number'
        ? Math.max(0, Math.min(100, Math.round(body.ruleBasedScore)))
        : undefined,
    documentText: safeDocText || undefined,
  };

  let activeModel = MODEL_ID;

  try {
    const interactionInput =
      validatedImageBuffer && validatedImageMime
        ? [
            {
              type: 'image' as const,
              mime_type: validatedImageMime,
              data: validatedImageBuffer.toString('base64'),
            },
            {
              type: 'text' as const,
              text:
                `Carefully read this uploaded ${safeInput.kind} offer-letter image. ` +
                `Extract visible readable text into "extractedText" (redacting email usernames before @ and phone numbers), ` +
                `populate "extractedDetails" for fields visibly stated, assess fraud risk indicators, and provide a cautious "authenticity" estimate. ` +
                `Do not claim visual authenticity or fraud with certainty. Context payload:\n${JSON.stringify(promptPayload)}`,
            },
          ]
        : `Analyze this opportunity payload and return structured JSON matching the schema:\n${JSON.stringify(promptPayload)}`;

    const responseSchema = buildResponseSchema({
      includeDocument: Boolean(safeDocText || validatedImageBuffer),
      includeImage: Boolean(validatedImageBuffer),
    });

    const isImageRequest = Boolean(validatedImageBuffer);
    const totalBudgetMs = isImageRequest
      ? IMAGE_TOTAL_BUDGET_MS
      : TEXT_TOTAL_BUDGET_MS;
    const deadlineMs = Date.now() + totalBudgetMs;

    const createInteraction = async (candidate: ModelCandidate, timeoutMs: number) => {
      const controller = new AbortController();
      const callPromise = ai.interactions.create(
        {
          model: candidate.id,
          system_instruction: SYSTEM_INSTRUCTION,
          input: interactionInput,
          store: false,
          generation_config: {
            thinking_level: candidate.thinkingLevel,
          },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: responseSchema,
          },
        },
        { maxRetries: 0, timeout_ms: timeoutMs, signal: controller.signal }
      );
      try {
        return await withAttemptTimeout(callPromise, timeoutMs, candidate.id);
      } catch (err) {
        if (isTimeoutError(err)) {
          controller.abort();
        }
        throw err;
      }
    };

    const candidates = getOrderedModelCandidates();
    let interaction = null;
    let lastError: unknown = null;
    let bestRetryCandidate: { candidate: ModelCandidate; wasFastFailure: boolean } | null =
      null;

    for (let i = 0; i < candidates.length; i++) {
      const remainingMs = deadlineMs - Date.now();
      if (remainingMs < 2500) break;

      const candidate = candidates[i];
      const baseTimeoutMs = isImageRequest
        ? IMAGE_ATTEMPT_TIMEOUT_MS
        : candidate.textTimeoutMs;
      const attemptTimeoutMs = Math.min(baseTimeoutMs, remainingMs - 500);
      activeModel = candidate.id;
      const attemptStart = Date.now();
      try {
        interaction = await createInteraction(candidate, attemptTimeoutMs);
        modelCooldownUntil.delete(candidate.id);
        break;
      } catch (err) {
        lastError = err;
        const status = getErrorStatus(err);
        const elapsedMs = Date.now() - attemptStart;
        const timedOut = isTimeoutError(err);
        if (isDailyQuotaError(err)) {
          modelCooldownUntil.set(
            candidate.id,
            Date.now() + DAILY_QUOTA_COOLDOWN_MS
          );
        } else if (isOverloadError(err) || status === 429) {
          modelCooldownUntil.set(
            candidate.id,
            Date.now() + TRANSIENT_COOLDOWN_MS
          );
          const wasFastFailure = !timedOut && elapsedMs < 5000;
          if (
            !bestRetryCandidate ||
            (wasFastFailure && !bestRetryCandidate.wasFastFailure)
          ) {
            bestRetryCandidate = { candidate, wasFastFailure };
          }
        }
        const hasFallback = i + 1 < candidates.length;
        if (hasFallback && shouldFailoverToNextModel(err)) {
          console.warn(
            `Gemini model ${candidate.id} unavailable (status=${status ?? 'timeout/network'}, elapsed=${elapsedMs}ms); failing over to ${candidates[i + 1].id}`
          );
          continue;
        }
        if (status === 401 || status === 403 || status === 400) {
          throw err;
        }
      }
    }

    // One bounded backoff retry preferring a fast-failing 503/429 candidate over a timed-out model
    if (
      !interaction &&
      bestRetryCandidate &&
      !isDailyQuotaError(lastError) &&
      deadlineMs - Date.now() > RETRY_BACKOFF_MS + 3500
    ) {
      const jitterMs = Math.floor(Math.random() * 250);
      await new Promise((resolve) => setTimeout(resolve, RETRY_BACKOFF_MS + jitterMs));
      const retryBaseMs = isImageRequest
        ? IMAGE_ATTEMPT_TIMEOUT_MS
        : bestRetryCandidate.candidate.textTimeoutMs;
      const retryTimeoutMs = Math.min(retryBaseMs, deadlineMs - Date.now() - 500);
      if (retryTimeoutMs > 3000) {
        activeModel = bestRetryCandidate.candidate.id;
        console.warn(
          `Retrying Gemini model ${bestRetryCandidate.candidate.id} once after transient backoff`
        );
        interaction = await createInteraction(
          bestRetryCandidate.candidate,
          retryTimeoutMs
        );
        modelCooldownUntil.delete(bestRetryCandidate.candidate.id);
      }
    }

    if (!interaction) {
      throw lastError ?? new Error('No Gemini model succeeded');
    }

    const rawOutput = interaction.output_text;
    if (!rawOutput) {
      res.status(502).json({
        error: 'empty_ai_response',
        message: 'Gemini returned an empty analysis response.',
      });
      return;
    }

    const parsed = parseJsonObjectSafely(rawOutput);
    const score = Math.max(
      0,
      Math.min(100, Math.round(Number(parsed.fraudLikelihoodScore ?? 0)))
    );
    const predictionLabel =
      score >= 61 ? 'High Risk' : score >= 31 ? 'Needs Caution' : 'Lower Risk';
    const confidence =
      parsed.confidence === 'high' ||
      parsed.confidence === 'moderate' ||
      parsed.confidence === 'low'
        ? parsed.confidence
        : 'moderate';

    const extractedImageText =
      validatedImageBuffer && typeof parsed.extractedText === 'string'
        ? redactSensitiveText(parsed.extractedText.trim())
        : '';
    const effectiveWordCount = validatedImageBuffer
      ? countWords(extractedImageText)
      : initialWordCount;

    const extractedDetailsRaw =
      validatedImageBuffer &&
      parsed.extractedDetails &&
      typeof parsed.extractedDetails === 'object'
        ? (parsed.extractedDetails as Record<string, unknown>)
        : null;

    const authRaw =
      (safeDocText || validatedImageBuffer) &&
      parsed.authenticity &&
      typeof parsed.authenticity === 'object'
        ? (parsed.authenticity as Record<string, unknown>)
        : null;

    const authenticity = authRaw
      ? (() => {
          const forceInconclusive = effectiveWordCount < MIN_WORDS_FOR_STYLE_ANALYSIS;
          const rawLevel = authRaw.likelihoodLevel;
          const likelihoodLevel = forceInconclusive
            ? 'inconclusive'
            : rawLevel === 'lower' ||
              rawLevel === 'mixed' ||
              rawLevel === 'elevated' ||
              rawLevel === 'inconclusive'
            ? rawLevel
            : 'inconclusive';
          const rawConf = authRaw.confidence;
          const authConf = forceInconclusive
            ? 'insufficient_data'
            : rawConf === 'high' ||
              rawConf === 'moderate' ||
              rawConf === 'low' ||
              rawConf === 'insufficient_data'
            ? rawConf
            : 'low';
          return {
            likelihoodLevel,
            confidence: authConf,
            wordCount: Math.max(0, Math.min(50000, effectiveWordCount)),
            summary:
              clampString(authRaw.summary, 950) ||
              (forceInconclusive
                ? `Inconclusive: only ${effectiveWordCount} readable words were extracted (minimum ${MIN_WORDS_FOR_STYLE_ANALYSIS} words recommended).`
                : 'Cautious document authenticity estimate based on writing patterns and available details.'),
            aiIndicators: asBoundedStrings(authRaw.aiIndicators, 6, 300),
            humanIndicators: asBoundedStrings(authRaw.humanIndicators, 6, 300),
            metadataObservations: asBoundedStrings(authRaw.metadataObservations, 6, 300),
            consistencyFindings: asBoundedStrings(authRaw.consistencyFindings, 6, 300),
            supportingEvidence: asBoundedStrings(authRaw.supportingEvidence, 6, 300),
            disclaimer:
              'Authorship and authenticity likelihood is strictly an estimate based on writing style, template cues, visible layout, and available metadata. It cannot conclusively prove whether a document is AI-generated, genuine, or forged.',
            source: 'gemini_ai',
          };
        })()
      : null;

    res.json({
      aiAssessment: {
        status: 'available',
        model: activeModel,
        fraudLikelihoodScore: score,
        predictionLabel,
        confidence,
        summary:
          clampString(parsed.summary, 950) ||
          'Gemini AI evaluated the submitted signals alongside rule-based checks.',
        keyWarningSigns: asBoundedStrings(parsed.keyWarningSigns, 6, 300),
        verificationSteps: asBoundedStrings(parsed.verificationSteps, 6, 300),
      },
      authenticityAssessment: authenticity,
      extractedText: extractedImageText || undefined,
      extractedDetails: extractedDetailsRaw
        ? {
            companyName: clampString(extractedDetailsRaw.companyName, 200),
            roleTitle: clampString(extractedDetailsRaw.roleTitle, 200),
            compensation: clampString(extractedDetailsRaw.compensation, 200),
            joiningDate: clampString(extractedDetailsRaw.joiningDate, 80),
            recruiterDomain: clampString(extractedDetailsRaw.recruiterDomain, 200)
              .replace(/^.*@/, '')
              .replace(/\s+/g, ''),
            companyAddress: clampString(extractedDetailsRaw.companyAddress, 180),
            workMode: clampString(extractedDetailsRaw.workMode, 40),
            contactChannel: clampString(extractedDetailsRaw.contactChannel, 80),
            interviewProcess: clampString(extractedDetailsRaw.interviewProcess, 80),
            paymentMentioned: clampString(extractedDetailsRaw.paymentMentioned, 100),
            offerUrgency: clampString(extractedDetailsRaw.offerUrgency, 80),
          }
        : undefined,
    });
  } catch (err) {
    const safeName = err instanceof Error ? err.name : 'AIError';
    const status = getErrorStatus(err);
    const isExpectedTransient = status === 429 || isOverloadError(err);
    if (isExpectedTransient) {
      console.warn(
        `Gemini models temporarily unavailable: name=${safeName} status=${status ?? 'timeout'} model=${activeModel}`
      );
    } else {
      console.error(
        `Gemini analysis request failed: name=${safeName} status=${status ?? 'none'} model=${activeModel}`
      );
    }
    if (status === 429) {
      res.status(429).json({
        error: 'ai_quota_exceeded',
        message: 'Gemini AI quota or rate limit was reached. Please try again shortly.',
      });
      return;
    }
    if (status === 401 || status === 403) {
      res.status(502).json({
        error: 'ai_auth_error',
        message: 'Gemini AI service credentials could not be verified on the server.',
      });
      return;
    }
    if (isOverloadError(err)) {
      res.status(503).json({
        error: 'ai_temporarily_unavailable',
        message:
          'Gemini AI is temporarily experiencing high demand or took too long to respond. Please try again shortly.',
      });
      return;
    }
    res.status(502).json({
      error: 'ai_request_failed',
      message: 'Unable to complete Gemini AI analysis right now. Please try again.',
    });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const baseDir = import.meta.dirname || process.cwd();
    const distDir = path.resolve(baseDir, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    } else {
      console.error(`Production build directory not found at: ${distDir}`);
      process.exit(1);
    }
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`SCAMERN server listening on http://0.0.0.0:${PORT}`);
  });

  server.on('error', (err) => {
    console.error('Server listen error:', err);
    process.exit(1);
  });
}

startServer().catch((err) => {
  console.error('Failed to start SCAMERN server:', err);
  process.exit(1);
});
