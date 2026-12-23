import 'dotenv/config';
import express, { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { GoogleGenAI } from '@google/genai';

const PORT = Number(process.env.PORT || 3000);
const MODEL_ID = 'gemini-helium';
const MAX_TEXT_CHARS = 24000;
const MIN_WORDS_FOR_STYLE_ANALYSIS = 120;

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

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) return null;
  return new GoogleGenAI({
    apiKey: apiKey.trim(),
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

const ANALYSIS_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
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
      description: 'Concise, balanced 2-3 sentence fraud assessment explaining key reasoning.',
    },
    keyWarningSigns: {
      type: 'array',
      items: { type: 'string' },
      description: 'Up to 6 concrete warning signs or positive checks observed.',
    },
    verificationSteps: {
      type: 'array',
      items: { type: 'string' },
      description: 'Up to 6 specific recommended verification actions for the candidate.',
    },
    authenticity: {
      type: 'object',
      description: 'Include when documentText is provided; cautious estimate only.',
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
    },
  },
  required: [
    'fraudLikelihoodScore',
    'predictionLabel',
    'confidence',
    'summary',
    'keyWarningSigns',
    'verificationSteps',
  ],
};

const SYSTEM_INSTRUCTION = `You are SCAMERN's careful job and internship fraud analysis engine.
Analyze the provided redacted opportunity details and optional offer letter text objectively.
Rules:
1. Never claim definitive proof of fraud or employer legitimacy; frame findings as estimated risk indicators.
2. Flag upfront fees, refundable deposits, equipment purchase requests, free webmail or chat-only recruiting, skipped/chat-only interviews, unrealistic compensation, high-urgency pressure, vague roles, and missing company details.
3. For document authenticity (when document text is included): NEVER claim that AI-generated content can be conclusively detected from writing style or metadata. Use cautious likelihood wording (lower, mixed, elevated, or inconclusive). If fewer than 120 words are present or signals conflict, output "inconclusive".
4. Keep every response concise, factual, professional, and free of any email usernames or phone numbers.
5. Do not invent facts or company history not present in the input.`;

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '512kb' }));

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    status: 'ok',
    aiEngine: 'gemini',
    configured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    model: MODEL_ID,
  });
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
  const fileType = body.fileType === 'docx' ? 'docx' : body.fileType === 'pdf' ? 'pdf' : null;
  const metadata = (body.metadata ?? {}) as Record<string, unknown>;

  const safeDocText = documentTextRaw ? redactSensitiveText(documentTextRaw) : '';
  const wordCount = safeDocText ? countWords(safeDocText) : 0;

  const safeInput = {
    kind: input.kind === 'job' ? 'job' : 'internship',
    companyName: clampString(input.companyName, 200),
    roleTitle: clampString(input.roleTitle, 200),
    compensation: clampString(input.compensation, 200),
    workMode: clampString(input.workMode, 40),
    recruiterDomain: clampString(input.recruiterDomain, 200).replace(/^.*@/, '').replace(/\s+/g, ''),
    contactChannel: clampString(input.contactChannel, 80),
    interviewProcess: clampString(input.interviewProcess, 80),
    paymentMentioned: clampString(input.paymentMentioned, 100),
    offerUrgency: clampString(input.offerUrgency, 80),
    sourcePlatform: clampString(input.sourcePlatform, 200),
    offerSummary: redactSensitiveText(clampString(input.offerSummary, 4000)),
  };

  if (!safeInput.companyName && !safeInput.roleTitle && !safeDocText) {
    res.status(400).json({
      error: 'invalid_request',
      message: 'Please provide opportunity details or document text to analyze.',
    });
    return;
  }

  const safeMeta = fileType === 'pdf'
    ? {
        creator: clampString(metadata.creator, 140),
        producer: clampString(metadata.producer, 140),
        title: clampString(metadata.title, 140),
        subject: clampString(metadata.subject, 140),
        creationDate: clampString(metadata.creationDate, 60),
        modDate: clampString(metadata.modDate, 60),
        pdfVersion: clampString(metadata.pdfVersion, 20),
        pageCount: typeof metadata.pageCount === 'number' ? metadata.pageCount : undefined,
      }
    : undefined;

  const promptPayload = {
    opportunity: safeInput,
    hasUploadedDocument: Boolean(safeDocText),
    documentFileType: fileType,
    documentWordCount: wordCount,
    pdfMetadata: safeMeta,
    ruleBasedScoreHint:
      typeof body.ruleBasedScore === 'number'
        ? Math.max(0, Math.min(100, Math.round(body.ruleBasedScore)))
        : undefined,
    documentText: safeDocText || undefined,
  };

  try {
    const interaction = await ai.interactions.create({
      model: MODEL_ID,
      system_instruction: SYSTEM_INSTRUCTION,
      input: `Analyze this opportunity payload and return structured JSON matching the schema:\n${JSON.stringify(promptPayload)}`,
      store: false,
      generation_config: {
        thinking_level: 'low',
      },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: ANALYSIS_RESPONSE_SCHEMA,
      },
    });

    const rawOutput = interaction.output_text;
    if (!rawOutput) {
      res.status(502).json({
        error: 'empty_ai_response',
        message: 'Gemini returned an empty analysis response.',
      });
      return;
    }

    const parsed = JSON.parse(rawOutput) as Record<string, unknown>;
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

    const authRaw =
      safeDocText && parsed.authenticity && typeof parsed.authenticity === 'object'
        ? (parsed.authenticity as Record<string, unknown>)
        : null;

    const authenticity = authRaw
      ? (() => {
          const forceInconclusive = wordCount < MIN_WORDS_FOR_STYLE_ANALYSIS;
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
            wordCount,
            summary:
              clampString(authRaw.summary, 950) ||
              (forceInconclusive
                ? `Inconclusive: only ${wordCount} readable words were extracted (minimum ${MIN_WORDS_FOR_STYLE_ANALYSIS} words recommended).`
                : 'Cautious document authenticity estimate based on writing patterns and available metadata.'),
            aiIndicators: asBoundedStrings(authRaw.aiIndicators, 6, 300),
            humanIndicators: asBoundedStrings(authRaw.humanIndicators, 6, 300),
            metadataObservations: asBoundedStrings(authRaw.metadataObservations, 6, 300),
            consistencyFindings: asBoundedStrings(authRaw.consistencyFindings, 6, 300),
            supportingEvidence: asBoundedStrings(authRaw.supportingEvidence, 6, 300),
            disclaimer:
              'Authorship likelihood is strictly an estimate based on writing style, template cues, and available metadata. It cannot conclusively prove whether text was AI-generated or human-written.',
            source: 'gemini_ai',
          };
        })()
      : null;

    res.json({
      aiAssessment: {
        status: 'available',
        model: MODEL_ID,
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
    });
  } catch (err) {
    const safeName = err instanceof Error ? err.name : 'AIError';
    console.error('Gemini analysis request failed:', safeName);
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
    const distDir = path.resolve(import.meta.dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SCAMERN server listening on port ${PORT}`);
  });
}

void startServer();
