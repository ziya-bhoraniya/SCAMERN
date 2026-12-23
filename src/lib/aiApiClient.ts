import {
  AiAssessment,
  AnalysisReport,
  AuthenticityAssessment,
  AuthenticityConfidence,
  AuthenticityLikelihood,
  DocumentMetadata,
} from '../types';
import { levelFromPercentage } from './analyzer';
import {
  analyzeDocumentAuthenticityLocally,
  redactDocumentText,
} from './authenticityAnalyzer';

const AI_REQUEST_TIMEOUT_MS = 18000;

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

/**
 * Calls SCAMERN's server-side Gemini AI endpoint (/api/ai/analyze) with redacted inputs.
 * Gracefully falls back to deterministic rule-based and local authenticity analysis if unreachable.
 */
export async function enrichReportWithGeminiAI(params: {
  baseReport: AnalysisReport;
  documentText?: string;
  fileType?: 'pdf' | 'docx';
  metadata?: DocumentMetadata;
}): Promise<AnalysisReport> {
  const { baseReport, documentText, fileType, metadata } = params;
  const ruleBasedScore = clampScore(baseReport.riskPercentage);
  const hasExplicitPaymentRequest =
    baseReport.input.paymentMentioned !== 'None mentioned';

  let aiAssessment: AiAssessment | null = null;
  let authenticityAssessment: AuthenticityAssessment | undefined;

  const controller = new AbortController();
  const timer =
    typeof window !== 'undefined'
      ? window.setTimeout(() => controller.abort(), AI_REQUEST_TIMEOUT_MS)
      : setTimeout(() => controller.abort(), AI_REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch('/api/ai/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        input: {
          ...baseReport.input,
          offerSummary: redactDocumentText(baseReport.input.offerSummary),
        },
        ruleBasedScore,
        documentText: documentText
          ? redactDocumentText(documentText).slice(0, 24000)
          : undefined,
        fileType,
        metadata,
      }),
      signal: controller.signal,
    });

    if (response.ok) {
      const data = (await response.json()) as ServerAiResponse;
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
            : 'Combined score blends deterministic rule-based checks (45%) with Gemini AI assessment (55%).',
        };
      }

      const auth = data.authenticityAssessment;
      if (documentText && fileType && auth && typeof auth.summary === 'string' && auth.summary.trim()) {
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
          wordCount: Math.max(0, Math.round(Number(auth.wordCount ?? 0))),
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
    }
  } catch {
    // Graceful fallback below
  } finally {
    clearTimeout(timer);
  }

  if (!aiAssessment) {
    aiAssessment = unavailableFallback(
      ruleBasedScore,
      'Gemini AI analysis is temporarily unavailable right now. Showing deterministic rule-based assessment instead.'
    );
  }

  if (documentText && fileType && !authenticityAssessment) {
    authenticityAssessment = analyzeDocumentAuthenticityLocally({
      text: documentText,
      fileType,
      metadata,
      companyName: baseReport.input.companyName,
      recruiterDomain: baseReport.input.recruiterDomain,
    });
  }

  const finalScore = aiAssessment.combinedScore;
  const finalLevel = levelFromPercentage(finalScore);

  const mergedChecklist =
    aiAssessment.status === 'available' && aiAssessment.verificationSteps.length > 0
      ? Array.from(
          new Set([...baseReport.verificationChecklist, ...aiAssessment.verificationSteps])
        ).slice(0, 10)
      : baseReport.verificationChecklist;

  return {
    ...baseReport,
    riskPercentage: finalScore,
    overallLevel: finalLevel,
    overallSummary:
      aiAssessment.status === 'available' && aiAssessment.summary
        ? `${aiAssessment.summary} ${baseReport.overallSummary}`.slice(0, 1950)
        : baseReport.overallSummary,
    verificationChecklist: mergedChecklist,
    aiAssessment,
    ...(authenticityAssessment ? { authenticityAssessment } : {}),
  };
}
