import {
  AiAssessment,
  AnalysisReport,
  AuthenticityAssessment,
  AuthenticityConfidence,
  AuthenticityLikelihood,
  DocumentMetadata,
  OpportunityInput,
  SupportedDocumentType,
} from '../types';
import {
  analyzeDirectOfferLetter,
  levelFromPercentage,
  UploadedFileMeta,
} from './analyzer';
import {
  analyzeDocumentAuthenticityLocally,
  redactDocumentText,
} from './authenticityAnalyzer';
import {
  DocumentExtractionResult,
  getSourcePlatformForFormat,
  isImageDocumentType,
} from './documentExtractor';

const TEXT_REQUEST_TIMEOUT_MS = 45000;
const IMAGE_REQUEST_TIMEOUT_MS = 55000;

function clampScore(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function asBoundedStrings(value: unknown, max = 6, maxLen = 300): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => String(item ?? '').trim().slice(0, maxLen))
    .filter(Boolean)
    .slice(0, max);
}

/**
 * Blend deterministic rule-based risk score (45%) with Gemini AI fraud likelihood (55%).
 * Explicit upfront payment requests always enforce a high-risk floor (>= 70%).
 */
export function computeCombinedAiRiskScore(
  ruleBasedScore: number,
  aiFraudScore: number | null,
  hasExplicitPaymentRequest: boolean
): number {
  const rule = clampScore(ruleBasedScore);
  if (aiFraudScore === null) return rule;
  const ai = clampScore(aiFraudScore);
  const blended = clampScore(rule * 0.45 + ai * 0.55);
  return hasExplicitPaymentRequest ? Math.max(70, blended) : blended;
}

interface ExtractedImageDetails {
  companyName?: string;
  roleTitle?: string;
  compensation?: string;
  joiningDate?: string;
  recruiterDomain?: string;
  companyAddress?: string;
  workMode?: string;
  contactChannel?: string;
  interviewProcess?: string;
  paymentMentioned?: string;
  offerUrgency?: string;
}

interface ServerAiResponse {
  aiAssessment?: {
    status?: string;
    model?: string;
    fraudLikelihoodScore?: number;
    predictionLabel?: string;
    confidence?: string;
    summary?: string;
    keyWarningSigns?: string[];
    verificationSteps?: string[];
  };
  authenticityAssessment?: {
    likelihoodLevel?: string;
    confidence?: string;
    wordCount?: number;
    summary?: string;
    aiIndicators?: string[];
    humanIndicators?: string[];
    metadataObservations?: string[];
    consistencyFindings?: string[];
    supportingEvidence?: string[];
    disclaimer?: string;
    source?: string;
  } | null;
  extractedText?: string;
  extractedDetails?: ExtractedImageDetails;
}

const VALID_LIKELIHOODS: AuthenticityLikelihood[] = [
  'lower',
  'mixed',
  'elevated',
  'inconclusive',
];
const VALID_CONFIDENCES: AuthenticityConfidence[] = [
  'low',
  'moderate',
  'high',
  'insufficient_data',
];
const VALID_WORK_MODES: OpportunityInput['workMode'][] = [
  'Remote',
  'Hybrid',
  'On-site',
  'Not specified',
];
const VALID_CONTACT_CHANNELS: OpportunityInput['contactChannel'][] = [
  'Corporate Email',
  'Free Webmail (e.g., Gmail/Yahoo)',
  'Messaging App (WhatsApp/Telegram)',
  'Job Portal Message',
  'Not provided',
];
const VALID_INTERVIEW_PROCESSES: OpportunityInput['interviewProcess'][] = [
  'Multiple Structured Rounds',
  'Single Video/Phone Call',
  'Text/Chat Only',
  'No Interview Held',
  'Not yet scheduled',
];
const VALID_PAYMENTS: OpportunityInput['paymentMentioned'][] = [
  'None mentioned',
  'Registration or training fee',
  'Security deposit / refundable fee',
  'Equipment / software purchase request',
];
const VALID_URGENCY: OpportunityInput['offerUrgency'][] = [
  'Standard timeline',
  'Same-day pressure (< 24 hours)',
  'Not specified',
];

function cleanDomain(raw: string | undefined): string {
  if (!raw) return '';
  return raw
    .trim()
    .toLowerCase()
    .replace(/^.*@/, '')
    .replace(/\s+/g, '')
    .slice(0, 200);
}

function unavailableFallback(ruleBasedScore: number, note: string): AiAssessment {
  return {
    status: 'unavailable',
    model: 'gemini-helium',
    fraudLikelihoodScore: null,
    ruleBasedScore,
    combinedScore: ruleBasedScore,
    predictionLabel: 'Unavailable',
    summary: note,
    keyWarningSigns: [],
    verificationSteps: [],
    confidence: 'insufficient_data',
    note,
  };
}

function buildImageFallbackAuthenticity(fileType: SupportedDocumentType): AuthenticityAssessment {
  const label = fileType.toUpperCase();
  return {
    likelihoodLevel: 'inconclusive',
    confidence: 'insufficient_data',
    wordCount: 0,
    summary: `Inconclusive: text inside this ${label} image could not be extracted automatically while Gemini AI is unavailable. Please retry shortly or upload a text-based PDF/DOCX/TXT/RTF document.`,
    aiIndicators: ['Unable to inspect writing style because image OCR was unavailable.'],
    humanIndicators: ['No reliable visual authorship indicators could be verified offline.'],
    metadataObservations: [
      `Uploaded file format is ${label}. Visual layout and EXIF metadata alone cannot prove document authenticity.`,
    ],
    consistencyFindings: [
      'Manual verification of the company name, recruiter email domain, and offer terms is required.',
    ],
    supportingEvidence: [],
    disclaimer:
      'Authorship and authenticity likelihood is strictly an estimate based on writing style, template cues, visible layout, and available metadata. It cannot conclusively prove whether a document is AI-generated, genuine, or forged.',
    source: 'local_fallback',
  };
}

function formatImageExtractedSummary(details: ExtractedImageDetails, visibleText: string): string {
  const lines = [
    'Extracted Offer Details (Direct Upload):',
    `Company Name: ${details.companyName?.trim() || 'Not found in document'}`,
    `Job Role: ${details.roleTitle?.trim() || 'Not found in document'}`,
    `Salary / Stipend: ${details.compensation?.trim() || 'Not found in document'}`,
    `Joining Date: ${details.joiningDate?.trim() || 'Not found in document'}`,
    `Recruiter Domain: ${cleanDomain(details.recruiterDomain) || 'Not found in document'}`,
    `Company Address: ${details.companyAddress?.trim() || 'Not found in document'}`,
  ];
  const note = visibleText.trim().slice(0, 600);
  if (note) {
    lines.push('', `Visible excerpt (redacted): ${note}`);
  }
  return lines.join('\n').slice(0, 3900);
}

/**
 * Calls SCAMERN's server-side Gemini AI endpoint (/api/ai/analyze) with redacted inputs
 * or validated image bytes (JPG, JPEG, PNG, WEBP). Gracefully falls back to deterministic
 * rule-based and local authenticity analysis if unreachable.
 */
export async function enrichReportWithGeminiAI(params: {
  baseReport: AnalysisReport;
  docResult?: DocumentExtractionResult | null;
  documentText?: string;
  fileType?: SupportedDocumentType;
  metadata?: DocumentMetadata;
  isDirectUpload?: boolean;
}): Promise<AnalysisReport> {
  const {
    baseReport,
    docResult,
    isDirectUpload = false,
  } = params;

  const effectiveFileType: SupportedDocumentType | undefined =
    docResult?.fileType ?? params.fileType ?? baseReport.fileFormat;
  const effectiveMetadata: DocumentMetadata | undefined =
    docResult?.metadata ?? params.metadata;
  const isImage = Boolean(
    docResult?.isImage &&
      docResult.imageBase64 &&
      effectiveFileType &&
      isImageDocumentType(effectiveFileType)
  );
  const rawDocText = !isImage
    ? (docResult?.extractedText ?? params.documentText ?? '').trim()
    : '';
  const fileMeta: UploadedFileMeta | undefined =
    docResult && effectiveFileType
      ? {
          fileName: docResult.fileName,
          fileFormat: effectiveFileType,
          fileSize: docResult.fileSize,
        }
      : baseReport.fileName && baseReport.fileFormat && typeof baseReport.fileSize === 'number'
      ? {
          fileName: baseReport.fileName,
          fileFormat: baseReport.fileFormat,
          fileSize: baseReport.fileSize,
        }
      : undefined;

  let workingReport: AnalysisReport = fileMeta
    ? {
        ...baseReport,
        fileName: fileMeta.fileName,
        fileFormat: fileMeta.fileFormat,
        fileSize: fileMeta.fileSize,
      }
    : baseReport;

  let ruleBasedScore = clampScore(workingReport.riskPercentage);
  let hasExplicitPaymentRequest =
    workingReport.input.paymentMentioned !== 'None mentioned';

  let aiAssessment: AiAssessment | null = null;
  let authenticityAssessment: AuthenticityAssessment | undefined;
  let fallbackReason =
    'Gemini AI analysis is temporarily unavailable right now. Showing deterministic rule-based assessment instead.';

  const timeoutMs = isImage ? IMAGE_REQUEST_TIMEOUT_MS : TEXT_REQUEST_TIMEOUT_MS;
  const controller = new AbortController();
  const timer =
    typeof window !== 'undefined'
      ? window.setTimeout(() => controller.abort(), timeoutMs)
      : setTimeout(() => controller.abort(), timeoutMs);

  try {
    const requestBody = isImage && docResult && effectiveFileType
      ? {
          input: {
            ...workingReport.input,
            offerSummary: redactDocumentText(workingReport.input.offerSummary),
          },
          ruleBasedScore,
          fileType: effectiveFileType,
          imageData: {
            fileName: docResult.fileName,
            fileType: effectiveFileType,
            mimeType: docResult.mimeType,
            base64: docResult.imageBase64,
          },
        }
      : {
          input: {
            ...workingReport.input,
            offerSummary: redactDocumentText(workingReport.input.offerSummary),
          },
          ruleBasedScore,
          documentText: rawDocText
            ? redactDocumentText(rawDocText).slice(0, 24000)
            : undefined,
          fileType: effectiveFileType,
          metadata: effectiveMetadata,
        };

    const response = await fetch('/api/ai/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(requestBody),
      signal: controller.signal,
    });

    if (response.ok) {
      const data = (await response.json()) as ServerAiResponse;

      // For image uploads, fold redacted extracted text & structured details back into the report
      if (isImage && effectiveFileType) {
        const visibleText = data.extractedText
          ? redactDocumentText(data.extractedText).trim()
          : '';
        const details = data.extractedDetails ?? {};

        if (isDirectUpload) {
          if (visibleText.length >= 20) {
            const enrichedDirect = analyzeDirectOfferLetter(
              visibleText,
              workingReport.input.kind,
              workingReport.ownerId,
              effectiveFileType,
              fileMeta
            );
            const mergedInput: OpportunityInput = {
              ...enrichedDirect.input,
              companyName:
                details.companyName?.trim() || enrichedDirect.input.companyName,
              roleTitle:
                details.roleTitle?.trim() || enrichedDirect.input.roleTitle,
              compensation:
                details.compensation?.trim() || enrichedDirect.input.compensation,
              recruiterDomain:
                cleanDomain(details.recruiterDomain) ||
                enrichedDirect.input.recruiterDomain,
              workMode: VALID_WORK_MODES.includes(
                details.workMode as OpportunityInput['workMode']
              )
                ? (details.workMode as OpportunityInput['workMode'])
                : enrichedDirect.input.workMode,
              contactChannel: VALID_CONTACT_CHANNELS.includes(
                details.contactChannel as OpportunityInput['contactChannel']
              )
                ? (details.contactChannel as OpportunityInput['contactChannel'])
                : enrichedDirect.input.contactChannel,
              interviewProcess: VALID_INTERVIEW_PROCESSES.includes(
                details.interviewProcess as OpportunityInput['interviewProcess']
              )
                ? (details.interviewProcess as OpportunityInput['interviewProcess'])
                : enrichedDirect.input.interviewProcess,
              paymentMentioned: VALID_PAYMENTS.includes(
                details.paymentMentioned as OpportunityInput['paymentMentioned']
              )
                ? (details.paymentMentioned as OpportunityInput['paymentMentioned'])
                : enrichedDirect.input.paymentMentioned,
              offerUrgency: VALID_URGENCY.includes(
                details.offerUrgency as OpportunityInput['offerUrgency']
              )
                ? (details.offerUrgency as OpportunityInput['offerUrgency'])
                : enrichedDirect.input.offerUrgency,
              sourcePlatform: getSourcePlatformForFormat(effectiveFileType),
              offerSummary: formatImageExtractedSummary(details, visibleText),
            };
            workingReport = {
              ...enrichedDirect,
              id: workingReport.id,
              createdAt: workingReport.createdAt,
              createdAtMs: workingReport.createdAtMs,
              input: mergedInput,
            };
          } else {
            workingReport = {
              ...workingReport,
              input: {
                ...workingReport.input,
                companyName:
                  details.companyName?.trim() || workingReport.input.companyName,
                roleTitle: details.roleTitle?.trim() || workingReport.input.roleTitle,
                compensation:
                  details.compensation?.trim() || workingReport.input.compensation,
                recruiterDomain:
                  cleanDomain(details.recruiterDomain) ||
                  workingReport.input.recruiterDomain,
                sourcePlatform: getSourcePlatformForFormat(effectiveFileType),
                offerSummary: formatImageExtractedSummary(details, visibleText),
              },
            };
          }
          ruleBasedScore = clampScore(workingReport.riskPercentage);
          hasExplicitPaymentRequest =
            workingReport.input.paymentMentioned !== 'None mentioned';
        }
      }

      const ai = data.aiAssessment;
      if (
        ai &&
        typeof ai.fraudLikelihoodScore === 'number' &&
        !Number.isNaN(ai.fraudLikelihoodScore)
      ) {
        const aiScore = clampScore(ai.fraudLikelihoodScore);
        const combinedScore = computeCombinedAiRiskScore(
          ruleBasedScore,
          aiScore,
          hasExplicitPaymentRequest
        );
        const conf =
          ai.confidence === 'high' ||
          ai.confidence === 'moderate' ||
          ai.confidence === 'low'
            ? ai.confidence
            : 'moderate';
        aiAssessment = {
          status: 'available',
          model: String(ai.model || 'gemini-helium').slice(0, 64),
          fraudLikelihoodScore: aiScore,
          ruleBasedScore,
          combinedScore,
          predictionLabel:
            typeof ai.predictionLabel === 'string' && ai.predictionLabel.trim()
              ? ai.predictionLabel.trim().slice(0, 40)
              : aiScore >= 61
              ? 'High Risk'
              : aiScore >= 31
              ? 'Needs Caution'
              : 'Lower Risk',
          summary: String(
            ai.summary ||
              'Gemini AI evaluated the submitted opportunity signals alongside deterministic rule checks.'
          ).slice(0, 950),
          keyWarningSigns: asBoundedStrings(ai.keyWarningSigns, 6, 300),
          verificationSteps: asBoundedStrings(ai.verificationSteps, 6, 300),
          confidence: conf,
          note: hasExplicitPaymentRequest
            ? 'Combined score blends rule-based checks (45%) with Gemini AI assessment (55%) and applies a high-risk floor due to explicit payment request.'
            : isImage
            ? 'Combined score blends visible-text rule checks (45%) with Gemini AI multimodal review (55%).'
            : 'Combined score blends deterministic rule-based checks (45%) with Gemini AI assessment (55%).',
        };
      }

      const auth = data.authenticityAssessment;
      if (
        (rawDocText || isImage) &&
        effectiveFileType &&
        auth &&
        typeof auth.summary === 'string' &&
        auth.summary.trim()
      ) {
        authenticityAssessment = {
          likelihoodLevel: VALID_LIKELIHOODS.includes(
            auth.likelihoodLevel as AuthenticityLikelihood
          )
            ? (auth.likelihoodLevel as AuthenticityLikelihood)
            : 'inconclusive',
          confidence: VALID_CONFIDENCES.includes(
            auth.confidence as AuthenticityConfidence
          )
            ? (auth.confidence as AuthenticityConfidence)
            : 'low',
          wordCount: Math.max(0, Math.min(50000, Math.round(Number(auth.wordCount ?? 0)))),
          summary: auth.summary.trim().slice(0, 950),
          aiIndicators: asBoundedStrings(auth.aiIndicators, 6, 300),
          humanIndicators: asBoundedStrings(auth.humanIndicators, 6, 300),
          metadataObservations: asBoundedStrings(auth.metadataObservations, 6, 300),
          consistencyFindings: asBoundedStrings(auth.consistencyFindings, 6, 300),
          supportingEvidence: asBoundedStrings(auth.supportingEvidence, 6, 300),
          disclaimer: (
            auth.disclaimer ||
            'Authorship likelihood is strictly an estimate based on writing style, template cues, and available metadata. It cannot conclusively prove whether text was AI-generated or human-written.'
          ).slice(0, 500),
          source: 'gemini_ai',
        };
      }
    } else {
      let errorCode: string | undefined;
      try {
        const errPayload = (await response.json()) as { error?: string };
        if (typeof errPayload?.error === 'string') {
          errorCode = errPayload.error;
        }
      } catch {
        // Ignore non-JSON error bodies
      }
      if (response.status === 429 || errorCode === 'ai_quota_exceeded') {
        fallbackReason =
          'Gemini AI rate limit or quota was reached. Showing deterministic rule-based assessment instead.';
      } else if (errorCode === 'ai_not_configured') {
        fallbackReason =
          'Gemini AI service is not currently configured on the server. Showing deterministic rule-based assessment instead.';
      } else if (
        response.status === 503 ||
        errorCode === 'ai_temporarily_unavailable'
      ) {
        fallbackReason =
          'Gemini AI is temporarily experiencing high demand. Showing deterministic rule-based assessment instead.';
      }
      console.warn(
        `AI analysis endpoint returned HTTP ${response.status}${errorCode ? ` (${errorCode})` : ''}`
      );
    }
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      fallbackReason =
        'Gemini AI analysis timed out before completing. Showing deterministic rule-based assessment instead.';
    }
    console.warn('AI analysis request did not complete; using rule-based fallback.');
  } finally {
    clearTimeout(timer);
  }

  if (!aiAssessment) {
    aiAssessment = unavailableFallback(ruleBasedScore, fallbackReason);
  }

  if ((rawDocText || isImage) && effectiveFileType && !authenticityAssessment) {
    authenticityAssessment = isImage
      ? buildImageFallbackAuthenticity(effectiveFileType)
      : analyzeDocumentAuthenticityLocally({
          text: rawDocText,
          fileType: effectiveFileType,
          metadata: effectiveMetadata,
          companyName: workingReport.input.companyName,
          recruiterDomain: workingReport.input.recruiterDomain,
        });
  }

  const finalScore = aiAssessment.combinedScore;
  const finalLevel = levelFromPercentage(finalScore);

  const mergedChecklist =
    aiAssessment.status === 'available' && aiAssessment.verificationSteps.length > 0
      ? Array.from(
          new Set([
            ...workingReport.verificationChecklist,
            ...aiAssessment.verificationSteps,
          ])
        ).slice(0, 10)
      : workingReport.verificationChecklist;

  return {
    ...workingReport,
    riskPercentage: finalScore,
    overallLevel: finalLevel,
    overallSummary:
      aiAssessment.status === 'available' && aiAssessment.summary
        ? `${aiAssessment.summary} ${workingReport.overallSummary}`.slice(0, 1950)
        : workingReport.overallSummary,
    verificationChecklist: mergedChecklist,
    aiAssessment,
    ...(authenticityAssessment ? { authenticityAssessment } : {}),
  };
}
