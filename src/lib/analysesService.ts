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
  CautionLevel,
  OpportunityInput,
  SignalFinding,
} from '../types';
import { auth, db, handleFirestoreError, OperationType } from './firebase';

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

function clampString(value: string, max: number): string {
  return value.trim().slice(0, max);
}

const SAFE_ID_PATTERN = /^[a-zA-Z0-9_-]+$/;

function sanitizeDomainOnly(value: string): string {
  return value.trim().toLowerCase().replace(/^.*@/, '').replace(/\s+/g, '').slice(0, 200);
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

function docToReport(id: string, data: Record<string, unknown>): AnalysisReport {
  const { label, ms } = formatTimestamp(data.createdAt);
  const input: OpportunityInput = {
    kind: (data.kind as OpportunityInput['kind']) || 'internship',
    companyName: String(data.companyName ?? ''),
    roleTitle: String(data.roleTitle ?? ''),
    compensation: String(data.compensation ?? ''),
    workMode: (data.workMode as OpportunityInput['workMode']) || 'Not specified',
    recruiterDomain: sanitizeDomainOnly(String(data.recruiterDomain ?? '')),
    contactChannel:
      (data.contactChannel as OpportunityInput['contactChannel']) || 'Not provided',
    interviewProcess:
      (data.interviewProcess as OpportunityInput['interviewProcess']) ||
      'Not yet scheduled',
    paymentMentioned:
      (data.paymentMentioned as OpportunityInput['paymentMentioned']) ||
      'None mentioned',
    offerUrgency:
      (data.offerUrgency as OpportunityInput['offerUrgency']) || 'Not specified',
    sourcePlatform: String(data.sourcePlatform ?? ''),
    offerSummary: String(data.offerSummary ?? ''),
  };

  return {
    id: String(data.id ?? id),
    ownerId: String(data.ownerId ?? ''),
    createdAt: label,
    createdAtMs: ms,
    input,
    riskPercentage: Number(data.riskPercentage ?? 0),
    overallLevel: (data.overallLevel as CautionLevel) || 'needs_review',
    overallSummary: String(data.overallSummary ?? ''),
    findings: Array.isArray(data.findings)
      ? (data.findings as SignalFinding[])
      : [],
    verificationChecklist: Array.isArray(data.verificationChecklist)
      ? (data.verificationChecklist as string[])
      : [],
    disclaimer: String(data.disclaimer ?? ''),
    ...(data.aiAssessment && typeof data.aiAssessment === 'object'
      ? { aiAssessment: data.aiAssessment as AiAssessment }
      : {}),
    ...(data.authenticityAssessment && typeof data.authenticityAssessment === 'object'
      ? {
          authenticityAssessment: {
            ...(data.authenticityAssessment as AuthenticityAssessment),
            source:
              (data.authenticityAssessment as { source?: string }).source === 'gemini_ai'
                ? 'gemini_ai'
                : 'local_fallback',
          },
        }
      : {}),
  };
}

export async function saveUserAnalysis(report: AnalysisReport): Promise<AnalysisReport> {
  const uid = requireCurrentUid();
  const safeId = assertValidAnalysisId(report.id);
  const safeDomain = sanitizeDomainOnly(report.input.recruiterDomain);
  const path = `users/${uid}/analyses/${safeId}`;

  const safeFindings = report.findings.slice(0, 10).map((f) => ({
    id: clampString(f.id, 64),
    category: f.category,
    title: clampString(f.title, 300),
    level: f.level,
    observation: clampString(f.observation, 1000),
    recommendedAction: clampString(f.recommendedAction, 1000),
  }));

  const safeStringList = (items: string[] | undefined, maxLen = 320): string[] =>
    Array.isArray(items)
      ? items
          .slice(0, 6)
          .map((s) => clampString(String(s ?? ''), maxLen))
          .filter(Boolean)
      : [];

  const safeAi: AiAssessment | undefined = report.aiAssessment
    ? {
        status: report.aiAssessment.status,
        model: clampString(report.aiAssessment.model, 64),
        fraudLikelihoodScore:
          report.aiAssessment.fraudLikelihoodScore === null
            ? null
            : Math.max(
                0,
                Math.min(100, Math.round(report.aiAssessment.fraudLikelihoodScore))
              ),
        ruleBasedScore: Math.max(
          0,
          Math.min(100, Math.round(report.aiAssessment.ruleBasedScore))
        ),
        combinedScore: Math.max(
          0,
          Math.min(100, Math.round(report.aiAssessment.combinedScore))
        ),
        predictionLabel: clampString(report.aiAssessment.predictionLabel, 40),
        summary: clampString(report.aiAssessment.summary, 1000),
        keyWarningSigns: safeStringList(report.aiAssessment.keyWarningSigns, 320),
        verificationSteps: safeStringList(report.aiAssessment.verificationSteps, 320),
        confidence: report.aiAssessment.confidence,
        note: clampString(report.aiAssessment.note, 500),
      }
    : undefined;

  const safeAuthenticity: AuthenticityAssessment | undefined =
    report.authenticityAssessment
      ? {
          likelihoodLevel: report.authenticityAssessment.likelihoodLevel,
          confidence: report.authenticityAssessment.confidence,
          wordCount: Math.max(
            0,
            Math.min(50000, Math.round(report.authenticityAssessment.wordCount))
          ),
          summary: clampString(report.authenticityAssessment.summary, 1000),
          aiIndicators: safeStringList(report.authenticityAssessment.aiIndicators),
          humanIndicators: safeStringList(
            report.authenticityAssessment.humanIndicators
          ),
          metadataObservations: safeStringList(
            report.authenticityAssessment.metadataObservations
          ),
          consistencyFindings: safeStringList(
            report.authenticityAssessment.consistencyFindings
          ),
          supportingEvidence: safeStringList(
            report.authenticityAssessment.supportingEvidence
          ),
          disclaimer: clampString(report.authenticityAssessment.disclaimer, 500),
          source: report.authenticityAssessment.source,
        }
      : undefined;

  // Strict payload sanitation matching firebase-blueprint.json verbatim
  const payload = {
    id: safeId,
    ownerId: uid,
    kind: report.input.kind,
    companyName: clampString(report.input.companyName, 200),
    roleTitle: clampString(report.input.roleTitle, 200),
    compensation: clampString(report.input.compensation, 200),
    workMode: report.input.workMode,
    recruiterDomain: safeDomain,
    contactChannel: report.input.contactChannel,
    interviewProcess: report.input.interviewProcess,
    paymentMentioned: report.input.paymentMentioned,
    offerUrgency: report.input.offerUrgency,
    sourcePlatform: clampString(report.input.sourcePlatform, 200),
    offerSummary: clampString(report.input.offerSummary, 4000),
    riskPercentage: Math.max(0, Math.min(100, Math.round(report.riskPercentage))),
    overallLevel: report.overallLevel,
    overallSummary: clampString(report.overallSummary, 2000),
    findings: safeFindings,
    verificationChecklist: report.verificationChecklist
      .slice(0, 10)
      .map((s) => clampString(s, 400)),
    disclaimer: clampString(report.disclaimer, 1000),
    createdAt: serverTimestamp(),
    ...(safeAi ? { aiAssessment: safeAi } : {}),
    ...(safeAuthenticity ? { authenticityAssessment: safeAuthenticity } : {}),
  };

  try {
    // Refresh auth token only if expired (no extra request when valid)
    await auth.currentUser?.getIdToken(false);
    await setDoc(doc(db, 'users', uid, 'analyses', safeId), payload);
    return {
      ...report,
      id: safeId,
      ownerId: uid,
      input: {
        ...report.input,
        recruiterDomain: safeDomain,
      },
      findings: safeFindings,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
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
    // Sort newest first in client memory to avoid composite index dependency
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
