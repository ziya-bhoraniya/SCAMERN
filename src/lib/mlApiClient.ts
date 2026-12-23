import {
  AnalysisReport,
  AuthenticityAssessment,
  AuthenticityConfidence,
  AuthenticityLikelihood,
  DocumentMetadata,
  MlAssessment,
} from '../types';
import { levelFromPercentage } from './analyzer';
import {
  analyzeDocumentAuthenticityLocally,
  redactDocumentText,
} from './authenticityAnalyzer';

const REQUEST_TIMEOUT_MS = 5000;

function getMlApiBaseUrl(): string {
  const raw = import.meta.env?.VITE_ML_API_URL;
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/\/+$/, '');
}

async function postJsonWithTimeout<T>(
  url: string,
  body: Record<string, unknown>
): Promise<{ ok: true; data: T } | { ok: false; status: number }> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!response.ok) {
      return { ok: false, status: response.status };
    }
    const data = (await response.json()) as T;
    return { ok: true, data };
  } catch {
    return { ok: false, status: 0 };
  } finally {
    window.clearTimeout(timer);
  }
}

interface PredictFraudApiResponse {
  model_status?: string;
  fraud_probability?: number;
  prediction_label?: string;
  model_version?: string;
  dataset_name?: string;
  top_signals?: string[];
}

interface AuthenticityApiResponse {
  likelihood_level?: string;
  confidence?: string;
  word_count?: number;
  summary?: string;
  ai_indicators?: string[];
  human_indicators?: string[];
  metadata_observations?: string[];
  consistency_findings?: string[];
  supporting_evidence?: string[];
  disclaimer?: string;
}

function clampScore(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function asStringArray(value: unknown, max = 6): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => String(item ?? '').trim().slice(0, 320))
    .filter(Boolean)
    .slice(0, max);
}

/**
 * Blend rule-based baseline score with calibrated ML fraud probability when available.
 * Explicit upfront payment requests always enforce a high-risk floor.
 */
export function computeCombinedRiskScore(
  ruleBasedScore: number,
  fraudProbability: number | null,
  hasExplicitPaymentRequest: boolean
): number {
  const rule = clampScore(ruleBasedScore);
  if (fraudProbability === null) return rule;
  const ml = clampScore(fraudProbability);
  const blended = clampScore(rule * 0.55 + ml * 0.45);
  return hasExplicitPaymentRequest ? Math.max(70, blended) : blended;
}

export async function runMlFraudAssessment(params: {
  report: AnalysisReport;
  documentText?: string;
}): Promise<MlAssessment> {
  const { report, documentText } = params;
  const ruleBasedScore = clampScore(report.riskPercentage);
  const baseUrl = getMlApiBaseUrl();

  if (!baseUrl) {
    return {
      status: 'unavailable',
      fraudProbability: null,
      ruleBasedScore,
      combinedScore: ruleBasedScore,
      predictionLabel: 'Unavailable',
      modelVersion: 'none',
      datasetName: 'EMSCAD',
      topSignals: [],
      note: 'Python ML service URL (VITE_ML_API_URL) is not configured. Showing deterministic rule-based assessment only.',
    };
  }

  const hasExplicitPaymentRequest =
    report.input.paymentMentioned !== 'None mentioned';

  const result = await postJsonWithTimeout<PredictFraudApiResponse>(
    `${baseUrl}/api/predict-fraud`,
    {
      kind: report.input.kind,
      title: report.input.roleTitle.slice(0, 300),
      company_name: report.input.companyName.slice(0, 300),
      company_profile: report.input.companyName.slice(0, 300),
      description: redactDocumentText(
        `${report.input.offerSummary}\n\n${documentText ?? ''}`
      ).slice(0, 30000),
      requirements: '',
      benefits: report.input.compensation.slice(0, 300),
      salary_range: report.input.compensation.slice(0, 200),
      employment_type:
        report.input.kind === 'internship' ? 'Internship' : 'Full-time',
      telecommuting: report.input.workMode === 'Remote',
      has_company_logo: false,
      has_questions: report.input.interviewProcess === 'Multiple Structured Rounds',
    }
  );

  if (!result.ok) {
    if (result.status === 503) {
      return {
        status: 'untrained',
        fraudProbability: null,
        ruleBasedScore,
        combinedScore: ruleBasedScore,
        predictionLabel: 'Untrained',
        modelVersion: 'untrained',
        datasetName: 'EMSCAD',
        topSignals: [],
        note: 'ML service is reachable, but no trained model artifact is loaded yet. Run train_model.py on EMSCAD to enable predictions.',
      };
    }

    return {
      status: 'unavailable',
      fraudProbability: null,
      ruleBasedScore,
      combinedScore: ruleBasedScore,
      predictionLabel: 'Unavailable',
      modelVersion: 'none',
      datasetName: 'EMSCAD',
      topSignals: [],
      note: 'Could not reach the Python ML service right now. Showing deterministic rule-based assessment instead.',
    };
  }

  const data = result.data;
  if (
    typeof data.fraud_probability !== 'number' ||
    Number.isNaN(data.fraud_probability)
  ) {
    return {
      status: 'unavailable',
      fraudProbability: null,
      ruleBasedScore,
      combinedScore: ruleBasedScore,
      predictionLabel: 'Unavailable',
      modelVersion: 'none',
      datasetName: 'EMSCAD',
      topSignals: [],
      note: 'ML service returned an unexpected response format. Showing deterministic rule-based assessment instead.',
    };
  }

  const prob = clampScore(data.fraud_probability);
  const combinedScore = computeCombinedRiskScore(
    ruleBasedScore,
    prob,
    hasExplicitPaymentRequest
  );

  return {
    status: 'available',
    fraudProbability: prob,
    ruleBasedScore,
    combinedScore,
    predictionLabel:
      typeof data.prediction_label === 'string' && data.prediction_label.trim()
        ? data.prediction_label.trim().slice(0, 40)
        : combinedScore >= 61
        ? 'High Risk'
        : combinedScore >= 31
        ? 'Needs Caution'
        : 'Lower Risk',
    modelVersion:
      typeof data.model_version === 'string' && data.model_version.trim()
        ? data.model_version.trim().slice(0, 64)
        : 'scamern-ml-v1',
    datasetName:
      typeof data.dataset_name === 'string' && data.dataset_name.trim()
        ? data.dataset_name.trim().slice(0, 100)
        : 'EMSCAD',
    topSignals: asStringArray(data.top_signals, 6),
    note: hasExplicitPaymentRequest
      ? 'Combined score blends rule-based signals (55%) with ML probability (45%) and applies a high-risk floor due to explicit payment request.'
      : 'Combined score blends deterministic rule-based signals (55%) with calibrated ML fraud probability (45%).',
  };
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

export async function runAuthenticityAssessment(params: {
  text: string;
  fileType: 'pdf' | 'docx';
  metadata?: DocumentMetadata;
  companyName?: string;
  recruiterDomain?: string;
}): Promise<AuthenticityAssessment> {
  const baseUrl = getMlApiBaseUrl();
  if (baseUrl) {
    const result = await postJsonWithTimeout<AuthenticityApiResponse>(
      `${baseUrl}/api/analyze-authenticity`,
      {
        text: redactDocumentText(params.text).slice(0, 30000),
        file_type: params.fileType,
        metadata: params.metadata ?? {},
        company_name: params.companyName?.slice(0, 200) ?? null,
        recruiter_domain: params.recruiterDomain?.slice(0, 200) ?? null,
      }
    );

    if (result.ok) {
      const d = result.data;
      const likelihood = VALID_LIKELIHOODS.includes(
        d.likelihood_level as AuthenticityLikelihood
      )
        ? (d.likelihood_level as AuthenticityLikelihood)
        : 'inconclusive';
      const confidence = VALID_CONFIDENCES.includes(
        d.confidence as AuthenticityConfidence
      )
        ? (d.confidence as AuthenticityConfidence)
        : 'low';

      if (typeof d.summary === 'string' && d.summary.trim().length > 0) {
        return {
          likelihoodLevel: likelihood,
          confidence,
          wordCount: Math.max(0, Math.round(Number(d.word_count ?? 0))),
          summary: d.summary.trim().slice(0, 1000),
          aiIndicators: asStringArray(d.ai_indicators, 6),
          humanIndicators: asStringArray(d.human_indicators, 6),
          metadataObservations: asStringArray(d.metadata_observations, 6),
          consistencyFindings: asStringArray(d.consistency_findings, 6),
          supportingEvidence: asStringArray(d.supporting_evidence, 6),
          disclaimer: (
            d.disclaimer ||
            'Authorship likelihood is strictly an estimate based on writing style, template cues, and available metadata. It cannot conclusively prove whether text was AI-generated or human-written.'
          ).slice(0, 500),
          source: 'python_fastapi',
        };
      }
    }
  }

  return analyzeDocumentAuthenticityLocally(params);
}

/**
 * Enrich a baseline rule-based report with ML fraud assessment and (for uploaded documents)
 * cautious AI-generated document authenticity analysis. Never throws on ML service errors.
 */
export async function enrichReportWithIntelligence(params: {
  baseReport: AnalysisReport;
  documentText?: string;
  fileType?: 'pdf' | 'docx';
  metadata?: DocumentMetadata;
}): Promise<AnalysisReport> {
  const { baseReport, documentText, fileType, metadata } = params;

  const [mlAssessment, authenticityAssessment] = await Promise.all([
    runMlFraudAssessment({ report: baseReport, documentText }),
    documentText && fileType
      ? runAuthenticityAssessment({
          text: documentText,
          fileType,
          metadata,
          companyName: baseReport.input.companyName,
          recruiterDomain: baseReport.input.recruiterDomain,
        })
      : Promise.resolve(undefined),
  ]);

  const finalScore = mlAssessment.combinedScore;
  const finalLevel = levelFromPercentage(finalScore);

  return {
    ...baseReport,
    riskPercentage: finalScore,
    overallLevel: finalLevel,
    mlAssessment,
    ...(authenticityAssessment ? { authenticityAssessment } : {}),
  };
}
