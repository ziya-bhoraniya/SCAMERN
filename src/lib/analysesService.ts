import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
} from 'firebase/firestore';
import {
  AiAssessment,
  AnalysisReport,
  AuthenticityAssessment,
  AuthenticityConfidence,
  AuthenticityLikelihood,
  CautionLevel,
  OpportunityInput,
  SignalFinding,
  SupportedDocumentType,
} from '../types';
import { levelFromPercentage } from './analyzer';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import {
  buildFirestoreCreateDiagnostics,
  formatDiagnosticSummary,
  SafeCreateDiagnostics,
} from './firestoreDiagnostics';

const SAFE_ID_PATTERN = /^[a-zA-Z0-9_-]+$/;

const VALID_KINDS: OpportunityInput['kind'][] = ['internship', 'job'];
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
const VALID_CATEGORIES: SignalFinding['category'][] = [
  'Company Signals',
  'Recruiter Channel',
  'Offer Letter Terms',
  'Payment & Fees',
];
const VALID_CAUTION_LEVELS: CautionLevel[] = [
  'low_concern',
  'needs_review',
  'high_caution',
];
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
const VALID_FILE_FORMATS: SupportedDocumentType[] = [
  'pdf',
  'doc',
  'docx',
  'txt',
  'rtf',
  'jpg',
  'jpeg',
  'png',
  'webp',
];

function formatTimestamp(ts: unknown): { label: string; ms: number } {
  if (ts instanceof Timestamp) {
    const date = ts.toDate();
    return {
      label: date.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      }),
      ms: date.getTime(),
    };
  }
  const now = new Date();
  return {
    label: now.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }),
    ms: now.getTime(),
  };
}

function clampString(value: unknown, max: number): string {
  return String(value ?? '').trim().slice(0, max);
}

function clampNonEmpty(value: unknown, max: number, fallback: string): string {
  const cleaned = clampString(value, max);
  return cleaned.length > 0 ? cleaned : fallback.slice(0, max);
}

function clampInt(value: unknown, min: number, max: number, fallback = min): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

function pickEnum<T extends string>(
  value: unknown,
  allowed: readonly T[],
  fallback: T
): T {
  return typeof value === 'string' && allowed.includes(value as T)
    ? (value as T)
    : fallback;
}

function sanitizeDomainOnly(value: unknown): string {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/^.*@/, '')
    .replace(/[@\s\u00A0]+/g, '')
    .slice(0, 200);
}

function safeStringList(items: unknown, maxItems = 6, maxLen = 320): string[] {
  if (!Array.isArray(items)) return [];
  return items
    .map((s) => clampString(s, maxLen))
    .filter((s) => s.length > 0)
    .slice(0, maxItems);
}

function sanitizeFileName(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const cleaned = value
    .replace(/^.*[/\\]/, '')
    .replace(/[\x00-\x1f\x7f]/g, '')
    .trim()
    .slice(0, 255);
  return cleaned.length >= 1 ? cleaned : undefined;
}

function assertValidAnalysisId(analysisId: string): string {
  const trimmed = analysisId.trim();
  if (trimmed.length < 4 || trimmed.length > 64 || !SAFE_ID_PATTERN.test(trimmed)) {
    throw new Error('Invalid analysis report identifier.');
  }
  return trimmed;
}

function requireCurrentUid(): string {
  const uid = auth.currentUser?.uid;
  if (!uid || uid.length > 128 || !SAFE_ID_PATTERN.test(uid)) {
    throw new Error('You must be signed in to access analysis records.');
  }
  return uid;
}

export interface NormalizedFirestorePayload {
  id: string;
  ownerId: string;
  kind: OpportunityInput['kind'];
  companyName: string;
  roleTitle: string;
  compensation: string;
  workMode: OpportunityInput['workMode'];
  recruiterDomain: string;
  contactChannel: OpportunityInput['contactChannel'];
  interviewProcess: OpportunityInput['interviewProcess'];
  paymentMentioned: OpportunityInput['paymentMentioned'];
  offerUrgency: OpportunityInput['offerUrgency'];
  sourcePlatform: string;
  offerSummary: string;
  riskPercentage: number;
  overallLevel: CautionLevel;
  overallSummary: string;
  findings: SignalFinding[];
  verificationChecklist: string[];
  disclaimer: string;
  fileName?: string;
  fileFormat?: SupportedDocumentType;
  fileSize?: number;
  aiAssessment?: AiAssessment;
  authenticityAssessment?: AuthenticityAssessment;
}

/**
 * Unified normalizer used by BOTH manual analysis and document/image upload analysis.
 * Guarantees exact parity with firestore.rules validation constraints without weakening rules.
 */
export function normalizeReportForFirestore(
  report: AnalysisReport,
  uid: string
): NormalizedFirestorePayload {
  const safeId = assertValidAnalysisId(report.id);
  const safeUid = uid.trim();
  if (!safeUid || safeUid.length > 128 || !SAFE_ID_PATTERN.test(safeUid)) {
    throw new Error('Invalid authenticated user identifier.');
  }

  const safeDomain = sanitizeDomainOnly(report.input.recruiterDomain);
  const riskPercentage = clampInt(report.riskPercentage, 0, 100, 0);
  // Always derive band AFTER rounding riskPercentage so rule bounds can never drift
  const overallLevel = levelFromPercentage(riskPercentage);

  const normalizedFindings: SignalFinding[] = Array.isArray(report.findings)
    ? report.findings.slice(0, 10).map((f, index) => ({
        id: clampNonEmpty(f.id, 64, `finding-${index + 1}`),
        category: pickEnum(f.category, VALID_CATEGORIES, 'Offer Letter Terms'),
        title: clampNonEmpty(f.title, 300, 'Opportunity signal observed'),
        level: pickEnum(f.level, VALID_CAUTION_LEVELS, 'needs_review'),
        observation: clampNonEmpty(
          f.observation,
          1000,
          'Review this detail independently before proceeding.'
        ),
        recommendedAction: clampNonEmpty(
          f.recommendedAction,
          1000,
          'Verify directly through official organization channels.'
        ),
      }))
    : [];

  const safeFindings: SignalFinding[] =
    normalizedFindings.length > 0
      ? normalizedFindings
      : [
          {
            id: 'general-check',
            category: 'Company Signals',
            title: 'Independent verification recommended',
            level: overallLevel,
            observation: 'No specific findings were supplied for this record.',
            recommendedAction:
              'Confirm the organization and recruiter identity through official public channels.',
          },
        ];

  const cleanedChecklist = safeStringList(report.verificationChecklist, 10, 400);
  const safeChecklist =
    cleanedChecklist.length > 0
      ? cleanedChecklist
      : ['Verify the organization and recruiter domain through official channels.'];

  const safeAi: AiAssessment | undefined = report.aiAssessment
    ? {
        status:
          report.aiAssessment.status === 'available' ? 'available' : 'unavailable',
        model: clampNonEmpty(report.aiAssessment.model, 64, 'gemini-helium'),
        fraudLikelihoodScore:
          report.aiAssessment.fraudLikelihoodScore === null ||
          report.aiAssessment.fraudLikelihoodScore === undefined
            ? null
            : clampInt(report.aiAssessment.fraudLikelihoodScore, 0, 100, 0),
        ruleBasedScore: clampInt(
          report.aiAssessment.ruleBasedScore,
          0,
          100,
          riskPercentage
        ),
        combinedScore: clampInt(
          report.aiAssessment.combinedScore,
          0,
          100,
          riskPercentage
        ),
        predictionLabel: clampNonEmpty(
          report.aiAssessment.predictionLabel,
          40,
          'Needs Caution'
        ),
        summary: clampNonEmpty(
          report.aiAssessment.summary,
          1000,
          'Assessment generated from available opportunity signals.'
        ),
        keyWarningSigns: safeStringList(report.aiAssessment.keyWarningSigns, 6, 320),
        verificationSteps: safeStringList(
          report.aiAssessment.verificationSteps,
          6,
          320
        ),
        confidence: pickEnum(
          report.aiAssessment.confidence,
          VALID_CONFIDENCES,
          'insufficient_data'
        ),
        note: clampNonEmpty(
          report.aiAssessment.note,
          500,
          'Combined risk indicator blends rule-based checks with AI review.'
        ),
      }
    : undefined;

  const safeAuthenticity: AuthenticityAssessment | undefined =
    report.authenticityAssessment
      ? {
          likelihoodLevel: pickEnum(
            report.authenticityAssessment.likelihoodLevel,
            VALID_LIKELIHOODS,
            'inconclusive'
          ),
          confidence: pickEnum(
            report.authenticityAssessment.confidence,
            VALID_CONFIDENCES,
            'insufficient_data'
          ),
          wordCount: clampInt(report.authenticityAssessment.wordCount, 0, 50000, 0),
          summary: clampNonEmpty(
            report.authenticityAssessment.summary,
            1000,
            'Inconclusive document authenticity estimate based on available signals.'
          ),
          aiIndicators: safeStringList(
            report.authenticityAssessment.aiIndicators,
            6,
            320
          ),
          humanIndicators: safeStringList(
            report.authenticityAssessment.humanIndicators,
            6,
            320
          ),
          metadataObservations: safeStringList(
            report.authenticityAssessment.metadataObservations,
            6,
            320
          ),
          consistencyFindings: safeStringList(
            report.authenticityAssessment.consistencyFindings,
            6,
            320
          ),
          supportingEvidence: safeStringList(
            report.authenticityAssessment.supportingEvidence,
            6,
            320
          ),
          disclaimer: clampNonEmpty(
            report.authenticityAssessment.disclaimer,
            500,
            'Authorship likelihood is strictly an estimate and cannot conclusively prove whether content was AI-generated or human-written.'
          ),
          source:
            report.authenticityAssessment.source === 'gemini_ai'
              ? 'gemini_ai'
              : 'local_fallback',
        }
      : undefined;

  const safeFileName = sanitizeFileName(report.fileName);
  const safeFileFormat = VALID_FILE_FORMATS.includes(
    report.fileFormat as SupportedDocumentType
  )
    ? (report.fileFormat as SupportedDocumentType)
    : undefined;
  const safeFileSize =
    typeof report.fileSize === 'number' &&
    Number.isFinite(report.fileSize) &&
    report.fileSize >= 0
      ? clampInt(report.fileSize, 0, 10485760, 0)
      : undefined;

  const normalized: NormalizedFirestorePayload = {
    id: safeId,
    ownerId: safeUid,
    kind: pickEnum(report.input.kind, VALID_KINDS, 'internship'),
    companyName: clampNonEmpty(
      report.input.companyName,
      200,
      'Organization not stated'
    ),
    roleTitle: clampNonEmpty(report.input.roleTitle, 200, 'Role not stated'),
    compensation: clampString(report.input.compensation, 200),
    workMode: pickEnum(report.input.workMode, VALID_WORK_MODES, 'Not specified'),
    recruiterDomain: safeDomain,
    contactChannel: pickEnum(
      report.input.contactChannel,
      VALID_CONTACT_CHANNELS,
      'Not provided'
    ),
    interviewProcess: pickEnum(
      report.input.interviewProcess,
      VALID_INTERVIEW_PROCESSES,
      'Not yet scheduled'
    ),
    paymentMentioned: pickEnum(
      report.input.paymentMentioned,
      VALID_PAYMENTS,
      'None mentioned'
    ),
    offerUrgency: pickEnum(
      report.input.offerUrgency,
      VALID_URGENCY,
      'Not specified'
    ),
    sourcePlatform: clampString(report.input.sourcePlatform, 200),
    offerSummary: clampString(report.input.offerSummary, 4000),
    riskPercentage,
    overallLevel,
    overallSummary: clampNonEmpty(
      report.overallSummary,
      2000,
      'Review all opportunity details independently before proceeding.'
    ),
    findings: safeFindings,
    verificationChecklist: safeChecklist,
    disclaimer: clampNonEmpty(
      report.disclaimer,
      1000,
      'This percentage is an estimated risk indicator—not confirmed proof of fraud or legitimacy.'
    ),
    ...(safeFileName ? { fileName: safeFileName } : {}),
    ...(safeFileFormat ? { fileFormat: safeFileFormat } : {}),
    ...(safeFileSize !== undefined ? { fileSize: safeFileSize } : {}),
    ...(safeAi ? { aiAssessment: safeAi } : {}),
    ...(safeAuthenticity ? { authenticityAssessment: safeAuthenticity } : {}),
  };

  return normalized;
}

function docToReport(id: string, data: Record<string, unknown>): AnalysisReport {
  const { label, ms } = formatTimestamp(data.createdAt);
  const input: OpportunityInput = {
    kind: pickEnum(data.kind, VALID_KINDS, 'internship'),
    companyName: String(data.companyName ?? ''),
    roleTitle: String(data.roleTitle ?? ''),
    compensation: String(data.compensation ?? ''),
    workMode: pickEnum(data.workMode, VALID_WORK_MODES, 'Not specified'),
    recruiterDomain: sanitizeDomainOnly(data.recruiterDomain),
    contactChannel: pickEnum(
      data.contactChannel,
      VALID_CONTACT_CHANNELS,
      'Not provided'
    ),
    interviewProcess: pickEnum(
      data.interviewProcess,
      VALID_INTERVIEW_PROCESSES,
      'Not yet scheduled'
    ),
    paymentMentioned: pickEnum(
      data.paymentMentioned,
      VALID_PAYMENTS,
      'None mentioned'
    ),
    offerUrgency: pickEnum(data.offerUrgency, VALID_URGENCY, 'Not specified'),
    sourcePlatform: String(data.sourcePlatform ?? ''),
    offerSummary: String(data.offerSummary ?? ''),
  };

  const fileName = sanitizeFileName(data.fileName);
  const fileFormat = VALID_FILE_FORMATS.includes(
    data.fileFormat as SupportedDocumentType
  )
    ? (data.fileFormat as SupportedDocumentType)
    : undefined;
  const fileSize =
    typeof data.fileSize === 'number' && Number.isFinite(data.fileSize)
      ? clampInt(data.fileSize, 0, 10485760, 0)
      : undefined;

  return {
    id: String(data.id ?? id),
    ownerId: String(data.ownerId ?? ''),
    createdAt: label,
    createdAtMs: ms,
    input,
    riskPercentage: Number(data.riskPercentage ?? 0),
    overallLevel: pickEnum(data.overallLevel, VALID_CAUTION_LEVELS, 'needs_review'),
    overallSummary: String(data.overallSummary ?? ''),
    findings: Array.isArray(data.findings)
      ? (data.findings as SignalFinding[])
      : [],
    verificationChecklist: Array.isArray(data.verificationChecklist)
      ? (data.verificationChecklist as string[])
      : [],
    disclaimer: String(data.disclaimer ?? ''),
    ...(fileName ? { fileName } : {}),
    ...(fileFormat ? { fileFormat } : {}),
    ...(fileSize !== undefined ? { fileSize } : {}),
    ...(data.aiAssessment && typeof data.aiAssessment === 'object'
      ? { aiAssessment: data.aiAssessment as AiAssessment }
      : {}),
    ...(data.authenticityAssessment &&
    typeof data.authenticityAssessment === 'object'
      ? {
          authenticityAssessment: {
            ...(data.authenticityAssessment as AuthenticityAssessment),
            source:
              (data.authenticityAssessment as { source?: string }).source ===
              'gemini_ai'
                ? 'gemini_ai'
                : 'local_fallback',
          },
        }
      : {}),
  };
}

export async function saveUserAnalysis(
  report: AnalysisReport
): Promise<AnalysisReport> {
  const uid = requireCurrentUid();
  const normalized = normalizeReportForFirestore(report, uid);
  const path = `users/${uid}/analyses/${normalized.id}`;

  const payload = {
    ...normalized,
    createdAt: serverTimestamp(),
  };

  let preWriteDiagnostics: SafeCreateDiagnostics | null = null;
  let signInProvider: string | null = null;
  let tokenReady = false;

  try {
    // Refresh auth token only if expired and inspect provider claim safely (no token logged)
    const tokenResult = await auth.currentUser?.getIdTokenResult(false);
    tokenReady = Boolean(tokenResult);
    signInProvider = tokenResult?.signInProvider ?? null;

    preWriteDiagnostics = buildFirestoreCreateDiagnostics({
      payload: payload as unknown as Record<string, unknown>,
      pathUid: uid,
      docId: normalized.id,
      hasCurrentUser: Boolean(auth.currentUser),
      currentUid: auth.currentUser?.uid ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      providerIds:
        auth.currentUser?.providerData?.map((provider) => provider.providerId) ||
        [],
      signInProvider,
      tokenReady,
    });
    // TEMPORARY SAFE DIAGNOSTIC LOG (no keys, tokens, UIDs, filenames, or document text)
    console.info(
      '[SCAMERN DIAG] Firestore create payload check:',
      JSON.stringify(preWriteDiagnostics)
    );

    if (auth.currentUser?.uid !== uid || normalized.ownerId !== uid) {
      throw new Error('Authentication session changed. Please sign in and retry.');
    }
    await setDoc(doc(db, 'users', uid, 'analyses', normalized.id), payload);
    return {
      ...report,
      id: normalized.id,
      ownerId: uid,
      riskPercentage: normalized.riskPercentage,
      overallLevel: normalized.overallLevel,
      overallSummary: normalized.overallSummary,
      disclaimer: normalized.disclaimer,
      input: {
        ...report.input,
        companyName: normalized.companyName,
        roleTitle: normalized.roleTitle,
        compensation: normalized.compensation,
        workMode: normalized.workMode,
        recruiterDomain: normalized.recruiterDomain,
        contactChannel: normalized.contactChannel,
        interviewProcess: normalized.interviewProcess,
        paymentMentioned: normalized.paymentMentioned,
        offerUrgency: normalized.offerUrgency,
        sourcePlatform: normalized.sourcePlatform,
        offerSummary: normalized.offerSummary,
      },
      findings: normalized.findings,
      verificationChecklist: normalized.verificationChecklist,
      ...(normalized.fileName ? { fileName: normalized.fileName } : {}),
      ...(normalized.fileFormat ? { fileFormat: normalized.fileFormat } : {}),
      ...(normalized.fileSize !== undefined
        ? { fileSize: normalized.fileSize }
        : {}),
      ...(normalized.aiAssessment
        ? { aiAssessment: normalized.aiAssessment }
        : {}),
      ...(normalized.authenticityAssessment
        ? { authenticityAssessment: normalized.authenticityAssessment }
        : {}),
    };
  } catch (error) {
    const failureDiag = buildFirestoreCreateDiagnostics({
      payload: payload as unknown as Record<string, unknown>,
      pathUid: uid,
      docId: normalized.id,
      hasCurrentUser: Boolean(auth.currentUser),
      currentUid: auth.currentUser?.uid ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      providerIds:
        auth.currentUser?.providerData?.map((provider) => provider.providerId) ||
        [],
      signInProvider,
      tokenReady,
    });
    const rawCode =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code: unknown }).code)
            .replace(/^firestore\//i, '')
            .replace(/[^a-z0-9/_-]/gi, '')
            .slice(0, 64)
        : 'unknown';
    const diagSummary = formatDiagnosticSummary(failureDiag, rawCode || 'unknown');
    handleFirestoreError(error, OperationType.CREATE, path, {
      diagnostics: {
        ...(failureDiag as unknown as Record<string, unknown>),
        hadPreWriteDiag: Boolean(preWriteDiagnostics),
      },
      diagnosticSummary: diagSummary,
    });
  }
}

export async function listUserAnalyses(): Promise<AnalysisReport[]> {
  const uid = requireCurrentUid();
  const colPath = `users/${uid}/analyses`;

  try {
    const q = query(
      collection(db, 'users', uid, 'analyses'),
      where('ownerId', '==', uid),
      limit(100)
    );
    const snapshot = await getDocs(q);
    const items = snapshot.docs.map((snap) =>
      docToReport(snap.id, snap.data() as Record<string, unknown>)
    );
    items.sort((a, b) => b.createdAtMs - a.createdAtMs);
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function getUserAnalysisById(
  analysisId: string
): Promise<AnalysisReport | null> {
  const uid = requireCurrentUid();
  const safeId = assertValidAnalysisId(analysisId);
  const path = `users/${uid}/analyses/${safeId}`;

  try {
    const snap = await getDoc(doc(db, 'users', uid, 'analyses', safeId));
    if (!snap.exists()) return null;
    const data = snap.data() as Record<string, unknown>;
    if (data.ownerId !== uid) return null;
    return docToReport(snap.id, data);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function deleteUserAnalysis(analysisId: string): Promise<void> {
  const uid = requireCurrentUid();
  const safeId = assertValidAnalysisId(analysisId);
  const path = `users/${uid}/analyses/${safeId}`;

  try {
    await deleteDoc(doc(db, 'users', uid, 'analyses', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
