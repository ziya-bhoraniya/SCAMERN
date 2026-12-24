/**
 * TEMPORARY SAFE DIAGNOSTIC HELPER (diag-v1)
 *
 * Inspects outgoing Firestore AnalysisReport payloads against every condition in
 * firestore.rules to diagnose permission-denied errors on document uploads.
 *
 * PRIVACY & SECURITY GUARANTEE:
 * Never records API keys, auth tokens, UIDs, emails, filenames, company names,
 * role titles, offer text, AI summaries, or any other personal/document content.
 * Only logs key names, JS types, character/array lengths, enums, booleans, and
 * bounded numeric metadata.
 */

export const DIAGNOSTIC_BUILD_TAG = 'diag-v2';

const SAFE_ID_RE = /^[a-zA-Z0-9_-]+$/;

const REQUIRED_TOP_LEVEL_KEYS = [
  'id',
  'ownerId',
  'kind',
  'companyName',
  'roleTitle',
  'compensation',
  'workMode',
  'recruiterDomain',
  'contactChannel',
  'interviewProcess',
  'paymentMentioned',
  'offerUrgency',
  'sourcePlatform',
  'offerSummary',
  'riskPercentage',
  'overallLevel',
  'overallSummary',
  'findings',
  'verificationChecklist',
  'disclaimer',
  'createdAt',
] as const;

const ALLOWED_TOP_LEVEL_KEYS = [
  ...REQUIRED_TOP_LEVEL_KEYS,
  'fileName',
  'fileFormat',
  'fileSize',
  'aiAssessment',
  'authenticityAssessment',
] as const;

const AI_KEYS = [
  'status',
  'model',
  'fraudLikelihoodScore',
  'ruleBasedScore',
  'combinedScore',
  'predictionLabel',
  'summary',
  'keyWarningSigns',
  'verificationSteps',
  'confidence',
  'note',
] as const;

const AUTH_KEYS = [
  'likelihoodLevel',
  'confidence',
  'wordCount',
  'summary',
  'aiIndicators',
  'humanIndicators',
  'metadataObservations',
  'consistencyFindings',
  'supportingEvidence',
  'disclaimer',
  'source',
] as const;

const VALID_KINDS = new Set(['internship', 'job']);
const VALID_WORK_MODES = new Set(['Remote', 'Hybrid', 'On-site', 'Not specified']);
const VALID_CONTACT_CHANNELS = new Set([
  'Corporate Email',
  'Free Webmail (e.g., Gmail/Yahoo)',
  'Messaging App (WhatsApp/Telegram)',
  'Job Portal Message',
  'Not provided',
]);
const VALID_INTERVIEW_PROCESSES = new Set([
  'Multiple Structured Rounds',
  'Single Video/Phone Call',
  'Text/Chat Only',
  'No Interview Held',
  'Not yet scheduled',
]);
const VALID_PAYMENTS = new Set([
  'None mentioned',
  'Registration or training fee',
  'Security deposit / refundable fee',
  'Equipment / software purchase request',
]);
const VALID_URGENCY = new Set([
  'Standard timeline',
  'Same-day pressure (< 24 hours)',
  'Not specified',
]);
const VALID_CATEGORIES = new Set([
  'Company Signals',
  'Recruiter Channel',
  'Offer Letter Terms',
  'Payment & Fees',
]);
const VALID_LEVELS = new Set(['low_concern', 'needs_review', 'high_caution']);
const VALID_LIKELIHOODS = new Set(['lower', 'mixed', 'elevated', 'inconclusive']);
const VALID_CONFIDENCES = new Set([
  'low',
  'moderate',
  'high',
  'insufficient_data',
]);
const VALID_FORMATS = new Set([
  'pdf',
  'doc',
  'docx',
  'txt',
  'rtf',
  'jpg',
  'jpeg',
  'png',
  'webp',
]);

function jsTypeDescriptor(value: unknown): string {
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  if (Array.isArray(value)) return `array(${value.length})`;
  if (typeof value === 'string') return `string(${value.length})`;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return 'number(non-finite)';
    return Number.isInteger(value) ? 'int' : 'float';
  }
  if (typeof value === 'boolean') return 'boolean';
  if (typeof value === 'object') {
    const keys = Object.keys(value as Record<string, unknown>);
    if (keys.includes('_methodName')) return 'fieldValue-sentinel';
    return `map(${keys.length})`;
  }
  return typeof value;
}

function isServerTimestampSentinel(value: unknown): boolean {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const rec = value as Record<string, unknown>;
  return rec._methodName === 'serverTimestamp';
}

function isFiniteInRange(value: unknown, min: number, max: number): boolean {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= min &&
    value <= max
  );
}

export interface SafeCreateDiagnostics {
  buildTag: string;
  reportMode: 'upload' | 'manual';
  docPath: string;
  authState: {
    hasCurrentUser: boolean;
    isAnonymous: boolean | null;
    emailVerified: boolean | null;
    signInProvider: string | null;
    providerIds: string[];
    tokenReady: boolean;
    uidLen: number;
    uidValid: boolean;
    uidMatchesPath: boolean;
    uidMatchesOwnerId: boolean;
    idLen: number;
    idValid: boolean;
    idMatchesDocId: boolean;
  };
  keySummary: {
    keyCount: number;
    topLevelKeys: string[];
    missingRequired: string[];
    unexpectedKeys: string[];
    undefinedOrNullKeys: string[];
    approxJsonBytes: number;
  };
  fieldTypes: Record<string, string>;
  checks: {
    recruiterDomain: {
      length: number;
      hasAt: boolean;
      hasSpace: boolean;
      hasAnyWhitespace: boolean;
      passesRulesRegex: boolean;
    };
    riskBand: {
      riskPercentageType: string;
      riskPercentageValue: number | null;
      overallLevel: string | null;
      matchesBand: boolean;
    };
    createdAtIsSentinel: boolean;
    findings: {
      count: number;
      firstKeyCount: number;
      firstIdLen: number;
      firstCategory: string | null;
      firstTitleLen: number;
      firstLevel: string | null;
      firstObservationLen: number;
      firstRecommendedActionLen: number;
    };
    verificationChecklist: {
      count: number;
      firstType: string;
      firstLen: number;
    };
    fileMeta: {
      hasFileName: boolean;
      fileNameLen: number | null;
      hasFileFormat: boolean;
      fileFormat: string | null;
      hasFileSize: boolean;
      fileSizeType: string | null;
      fileSizeValue: number | null;
      fileSizeInRange: boolean | null;
    };
    aiAssessment: {
      present: boolean;
      keyCount: number;
      missingKeys: string[];
      extraKeys: string[];
      status: string | null;
      modelLen: number;
      fraudScoreType: string;
      fraudScoreIsNull: boolean;
      fraudScoreValue: number | null;
      ruleScoreType: string;
      combinedScoreType: string;
      predictionLabelLen: number;
      summaryLen: number;
      keyWarningSignsLen: number;
      verificationStepsLen: number;
      confidence: string | null;
      noteLen: number;
    };
    authenticityAssessment: {
      present: boolean;
      keyCount: number;
      missingKeys: string[];
      extraKeys: string[];
      likelihoodLevel: string | null;
      confidence: string | null;
      wordCountType: string;
      wordCountValue: number | null;
      summaryLen: number;
      aiIndicatorsLen: number;
      humanIndicatorsLen: number;
      metadataObservationsLen: number;
      consistencyFindingsLen: number;
      supportingEvidenceLen: number;
      disclaimerLen: number;
      source: string | null;
    };
  };
  ruleFailures: string[];
}

export function buildFirestoreCreateDiagnostics(params: {
  payload: Record<string, unknown>;
  pathUid: string;
  docId: string;
  hasCurrentUser: boolean;
  currentUid: string | null;
  isAnonymous: boolean | null;
  emailVerified: boolean | null;
  providerIds: string[];
  signInProvider: string | null;
  tokenReady: boolean;
}): SafeCreateDiagnostics {
  const { payload, pathUid, docId } = params;
  const failures: string[] = [];

  const uidValid =
    typeof pathUid === 'string' &&
    pathUid.length >= 1 &&
    pathUid.length <= 128 &&
    SAFE_ID_RE.test(pathUid);
  const idValid =
    typeof docId === 'string' &&
    docId.length >= 4 &&
    docId.length <= 64 &&
    SAFE_ID_RE.test(docId);

  const uidMatchesPath = Boolean(params.currentUid && params.currentUid === pathUid);
  const uidMatchesOwnerId = Boolean(
    params.currentUid && payload.ownerId === params.currentUid && payload.ownerId === pathUid
  );
  const idMatchesDocId = typeof payload.id === 'string' && payload.id === docId;

  if (!params.hasCurrentUser) failures.push('auth.missing');
  if (params.isAnonymous === true || params.signInProvider === 'anonymous') {
    failures.push('auth.anonymous');
  }
  if (!uidValid) failures.push('uid.invalid');
  if (!idValid) failures.push('docId.invalid');
  if (!uidMatchesPath) failures.push('uid.pathMismatch');
  if (!uidMatchesOwnerId) failures.push('ownerId.mismatch');
  if (!idMatchesDocId) failures.push('id.docIdMismatch');

  const topLevelKeys = Object.keys(payload).sort();
  const allowedSet = new Set<string>(ALLOWED_TOP_LEVEL_KEYS);
  const missingRequired = REQUIRED_TOP_LEVEL_KEYS.filter((k) => !(k in payload));
  const unexpectedKeys = topLevelKeys.filter((k) => !allowedSet.has(k));
  const undefinedOrNullKeys = topLevelKeys.filter(
    (k) => payload[k] === undefined || payload[k] === null
  );

  for (const k of missingRequired) failures.push(`missing:${k}`);
  for (const k of unexpectedKeys) failures.push(`unexpected:${k}`);
  for (const k of topLevelKeys) {
    if (payload[k] === undefined) failures.push(`undefined:${k}`);
  }

  const fieldTypes: Record<string, string> = {};
  for (const k of topLevelKeys) {
    fieldTypes[k] = jsTypeDescriptor(payload[k]);
  }

  let approxJsonBytes = 0;
  try {
    approxJsonBytes = JSON.stringify(payload).length;
  } catch {
    approxJsonBytes = -1;
  }

  // Domain check (no domain value logged)
  const rawDomain = typeof payload.recruiterDomain === 'string' ? payload.recruiterDomain : '';
  const hasAt = rawDomain.includes('@');
  const hasSpace = rawDomain.includes(' ');
  const hasAnyWhitespace = /\s/.test(rawDomain);
  const passesRulesRegex = !/.*[@ ].*/.test(rawDomain);
  if (typeof payload.recruiterDomain !== 'string' || rawDomain.length > 200) {
    failures.push('recruiterDomain.typeOrSize');
  }
  if (!passesRulesRegex) failures.push('recruiterDomain.regex');

  // Scalar checks
  if (typeof payload.kind !== 'string' || !VALID_KINDS.has(payload.kind)) {
    failures.push('kind.enum');
  }
  if (
    typeof payload.companyName !== 'string' ||
    payload.companyName.length < 1 ||
    payload.companyName.length > 200
  ) {
    failures.push('companyName.bounds');
  }
  if (
    typeof payload.roleTitle !== 'string' ||
    payload.roleTitle.length < 1 ||
    payload.roleTitle.length > 200
  ) {
    failures.push('roleTitle.bounds');
  }
  if (typeof payload.compensation !== 'string' || payload.compensation.length > 200) {
    failures.push('compensation.bounds');
  }
  if (
    typeof payload.workMode !== 'string' ||
    !VALID_WORK_MODES.has(payload.workMode)
  ) {
    failures.push('workMode.enum');
  }
  if (
    typeof payload.contactChannel !== 'string' ||
    !VALID_CONTACT_CHANNELS.has(payload.contactChannel)
  ) {
    failures.push('contactChannel.enum');
  }
  if (
    typeof payload.interviewProcess !== 'string' ||
    !VALID_INTERVIEW_PROCESSES.has(payload.interviewProcess)
  ) {
    failures.push('interviewProcess.enum');
  }
  if (
    typeof payload.paymentMentioned !== 'string' ||
    !VALID_PAYMENTS.has(payload.paymentMentioned)
  ) {
    failures.push('paymentMentioned.enum');
  }
  if (
    typeof payload.offerUrgency !== 'string' ||
    !VALID_URGENCY.has(payload.offerUrgency)
  ) {
    failures.push('offerUrgency.enum');
  }
  if (
    typeof payload.sourcePlatform !== 'string' ||
    payload.sourcePlatform.length > 200
  ) {
    failures.push('sourcePlatform.bounds');
  }
  if (
    typeof payload.offerSummary !== 'string' ||
    payload.offerSummary.length > 4000
  ) {
    failures.push('offerSummary.bounds');
  }
  if (
    typeof payload.overallSummary !== 'string' ||
    payload.overallSummary.length < 1 ||
    payload.overallSummary.length > 2000
  ) {
    failures.push('overallSummary.bounds');
  }
  if (
    typeof payload.disclaimer !== 'string' ||
    payload.disclaimer.length < 1 ||
    payload.disclaimer.length > 1000
  ) {
    failures.push('disclaimer.bounds');
  }

  // Risk band check
  const riskPct =
    typeof payload.riskPercentage === 'number' && Number.isFinite(payload.riskPercentage)
      ? payload.riskPercentage
      : null;
  const overallLevel =
    typeof payload.overallLevel === 'string' ? payload.overallLevel : null;
  const matchesBand =
    riskPct !== null &&
    overallLevel !== null &&
    ((overallLevel === 'low_concern' && riskPct <= 30) ||
      (overallLevel === 'needs_review' && riskPct > 30 && riskPct <= 60) ||
      (overallLevel === 'high_caution' && riskPct > 60));
  if (!isFiniteInRange(payload.riskPercentage, 0, 100)) {
    failures.push('riskPercentage.range');
  }
  if (!overallLevel || !VALID_LEVELS.has(overallLevel)) {
    failures.push('overallLevel.enum');
  }
  if (!matchesBand) failures.push('riskBand.mismatch');

  // createdAt sentinel check
  const createdAtIsSentinel = isServerTimestampSentinel(payload.createdAt);
  if (!createdAtIsSentinel) failures.push('createdAt.notSentinel');

  // findings[0] check
  const findingsArr = Array.isArray(payload.findings) ? payload.findings : [];
  const firstFinding =
    findingsArr.length > 0 &&
    typeof findingsArr[0] === 'object' &&
    findingsArr[0] !== null &&
    !Array.isArray(findingsArr[0])
      ? (findingsArr[0] as Record<string, unknown>)
      : null;
  const firstFindingKeys = firstFinding ? Object.keys(firstFinding) : [];
  if (!Array.isArray(payload.findings) || findingsArr.length < 1 || findingsArr.length > 10) {
    failures.push('findings.size');
  }
  if (!firstFinding || firstFindingKeys.length !== 6) {
    failures.push('findings[0].keyCount');
  } else {
    if (
      typeof firstFinding.id !== 'string' ||
      firstFinding.id.length < 1 ||
      firstFinding.id.length > 64
    ) {
      failures.push('findings[0].id');
    }
    if (
      typeof firstFinding.category !== 'string' ||
      !VALID_CATEGORIES.has(firstFinding.category)
    ) {
      failures.push('findings[0].category');
    }
    if (
      typeof firstFinding.title !== 'string' ||
      firstFinding.title.length < 1 ||
      firstFinding.title.length > 300
    ) {
      failures.push('findings[0].title');
    }
    if (
      typeof firstFinding.level !== 'string' ||
      !VALID_LEVELS.has(firstFinding.level)
    ) {
      failures.push('findings[0].level');
    }
    if (
      typeof firstFinding.observation !== 'string' ||
      firstFinding.observation.length < 1 ||
      firstFinding.observation.length > 1000
    ) {
      failures.push('findings[0].observation');
    }
    if (
      typeof firstFinding.recommendedAction !== 'string' ||
      firstFinding.recommendedAction.length < 1 ||
      firstFinding.recommendedAction.length > 1000
    ) {
      failures.push('findings[0].recommendedAction');
    }
  }

  // verificationChecklist[0] check
  const checklistArr = Array.isArray(payload.verificationChecklist)
    ? payload.verificationChecklist
    : [];
  const firstCheck = checklistArr.length > 0 ? checklistArr[0] : undefined;
  if (
    !Array.isArray(payload.verificationChecklist) ||
    checklistArr.length < 1 ||
    checklistArr.length > 10
  ) {
    failures.push('verificationChecklist.size');
  }
  if (
    typeof firstCheck !== 'string' ||
    firstCheck.length < 1 ||
    firstCheck.length > 400
  ) {
    failures.push('verificationChecklist[0].bounds');
  }

  // Optional file fields
  const hasFileName = 'fileName' in payload;
  const fileNameLen =
    typeof payload.fileName === 'string' ? payload.fileName.length : null;
  if (
    hasFileName &&
    (typeof payload.fileName !== 'string' ||
      payload.fileName.length < 1 ||
      payload.fileName.length > 255)
  ) {
    failures.push('fileName.bounds');
  }

  const hasFileFormat = 'fileFormat' in payload;
  const fileFormat =
    typeof payload.fileFormat === 'string' ? payload.fileFormat : null;
  if (hasFileFormat && (!fileFormat || !VALID_FORMATS.has(fileFormat))) {
    failures.push('fileFormat.enum');
  }

  const hasFileSize = 'fileSize' in payload;
  const fileSizeType = hasFileSize ? jsTypeDescriptor(payload.fileSize) : null;
  const fileSizeValue =
    typeof payload.fileSize === 'number' && Number.isFinite(payload.fileSize)
      ? payload.fileSize
      : null;
  const fileSizeInRange = hasFileSize
    ? isFiniteInRange(payload.fileSize, 0, 10485760)
    : null;
  if (hasFileSize && !fileSizeInRange) {
    failures.push('fileSize.bounds');
  }

  // Optional aiAssessment
  const hasAi = 'aiAssessment' in payload;
  const aiObj =
    hasAi &&
    typeof payload.aiAssessment === 'object' &&
    payload.aiAssessment !== null &&
    !Array.isArray(payload.aiAssessment)
      ? (payload.aiAssessment as Record<string, unknown>)
      : null;
  const aiKeys = aiObj ? Object.keys(aiObj) : [];
  const aiAllowedSet = new Set<string>(AI_KEYS);
  const aiMissingKeys = aiObj ? AI_KEYS.filter((k) => !(k in aiObj)) : [];
  const aiExtraKeys = aiObj ? aiKeys.filter((k) => !aiAllowedSet.has(k)) : [];
  if (hasAi) {
    if (!aiObj) {
      failures.push('ai.notMap');
    } else {
      for (const k of aiMissingKeys) failures.push(`ai.missing:${k}`);
      for (const k of aiExtraKeys) failures.push(`ai.extra:${k}`);
      if (aiObj.status !== 'available' && aiObj.status !== 'unavailable') {
        failures.push('ai.status');
      }
      if (
        typeof aiObj.model !== 'string' ||
        aiObj.model.length < 1 ||
        aiObj.model.length > 64
      ) {
        failures.push('ai.model');
      }
      if (
        aiObj.fraudLikelihoodScore !== null &&
        !isFiniteInRange(aiObj.fraudLikelihoodScore, 0, 100)
      ) {
        failures.push('ai.fraudLikelihoodScore');
      }
      if (!isFiniteInRange(aiObj.ruleBasedScore, 0, 100)) {
        failures.push('ai.ruleBasedScore');
      }
      if (!isFiniteInRange(aiObj.combinedScore, 0, 100)) {
        failures.push('ai.combinedScore');
      }
      if (
        typeof aiObj.predictionLabel !== 'string' ||
        aiObj.predictionLabel.length < 1 ||
        aiObj.predictionLabel.length > 40
      ) {
        failures.push('ai.predictionLabel');
      }
      if (
        typeof aiObj.summary !== 'string' ||
        aiObj.summary.length < 1 ||
        aiObj.summary.length > 1000
      ) {
        failures.push('ai.summary');
      }
      if (!Array.isArray(aiObj.keyWarningSigns) || aiObj.keyWarningSigns.length > 6) {
        failures.push('ai.keyWarningSigns');
      }
      if (
        !Array.isArray(aiObj.verificationSteps) ||
        aiObj.verificationSteps.length > 6
      ) {
        failures.push('ai.verificationSteps');
      }
      if (
        typeof aiObj.confidence !== 'string' ||
        !VALID_CONFIDENCES.has(aiObj.confidence)
      ) {
        failures.push('ai.confidence');
      }
      if (
        typeof aiObj.note !== 'string' ||
        aiObj.note.length < 1 ||
        aiObj.note.length > 500
      ) {
        failures.push('ai.note');
      }
    }
  }

  // Optional authenticityAssessment
  const hasAuth = 'authenticityAssessment' in payload;
  const authObj =
    hasAuth &&
    typeof payload.authenticityAssessment === 'object' &&
    payload.authenticityAssessment !== null &&
    !Array.isArray(payload.authenticityAssessment)
      ? (payload.authenticityAssessment as Record<string, unknown>)
      : null;
  const authKeys = authObj ? Object.keys(authObj) : [];
  const authAllowedSet = new Set<string>(AUTH_KEYS);
  const authMissingKeys = authObj ? AUTH_KEYS.filter((k) => !(k in authObj)) : [];
  const authExtraKeys = authObj ? authKeys.filter((k) => !authAllowedSet.has(k)) : [];
  if (hasAuth) {
    if (!authObj) {
      failures.push('auth.notMap');
    } else {
      for (const k of authMissingKeys) failures.push(`auth.missing:${k}`);
      for (const k of authExtraKeys) failures.push(`auth.extra:${k}`);
      if (
        typeof authObj.likelihoodLevel !== 'string' ||
        !VALID_LIKELIHOODS.has(authObj.likelihoodLevel)
      ) {
        failures.push('auth.likelihoodLevel');
      }
      if (
        typeof authObj.confidence !== 'string' ||
        !VALID_CONFIDENCES.has(authObj.confidence)
      ) {
        failures.push('auth.confidence');
      }
      if (!isFiniteInRange(authObj.wordCount, 0, 50000)) {
        failures.push('auth.wordCount');
      }
      if (
        typeof authObj.summary !== 'string' ||
        authObj.summary.length < 1 ||
        authObj.summary.length > 1000
      ) {
        failures.push('auth.summary');
      }
      if (!Array.isArray(authObj.aiIndicators) || authObj.aiIndicators.length > 6) {
        failures.push('auth.aiIndicators');
      }
      if (
        !Array.isArray(authObj.humanIndicators) ||
        authObj.humanIndicators.length > 6
      ) {
        failures.push('auth.humanIndicators');
      }
      if (
        !Array.isArray(authObj.metadataObservations) ||
        authObj.metadataObservations.length > 6
      ) {
        failures.push('auth.metadataObservations');
      }
      if (
        !Array.isArray(authObj.consistencyFindings) ||
        authObj.consistencyFindings.length > 6
      ) {
        failures.push('auth.consistencyFindings');
      }
      if (
        !Array.isArray(authObj.supportingEvidence) ||
        authObj.supportingEvidence.length > 6
      ) {
        failures.push('auth.supportingEvidence');
      }
      if (
        typeof authObj.disclaimer !== 'string' ||
        authObj.disclaimer.length < 1 ||
        authObj.disclaimer.length > 500
      ) {
        failures.push('auth.disclaimer');
      }
      if (authObj.source !== 'gemini_ai' && authObj.source !== 'local_fallback') {
        failures.push('auth.source');
      }
    }
  }

  const reportMode: 'upload' | 'manual' =
    hasFileFormat || hasAuth ? 'upload' : 'manual';

  return {
    buildTag: DIAGNOSTIC_BUILD_TAG,
    reportMode,
    ruleFailures: failures,
    docPath: `users/[redacted]/analyses/${idValid ? '<valid-id>' : '<invalid-id>'}`,
    authState: {
      hasCurrentUser: params.hasCurrentUser,
      isAnonymous: params.isAnonymous,
      emailVerified: params.emailVerified,
      signInProvider: params.signInProvider,
      providerIds: params.providerIds,
      tokenReady: params.tokenReady,
      uidLen: pathUid.length,
      uidValid,
      uidMatchesPath,
      uidMatchesOwnerId,
      idLen: docId.length,
      idValid,
      idMatchesDocId,
    },
    keySummary: {
      keyCount: topLevelKeys.length,
      topLevelKeys,
      missingRequired: [...missingRequired],
      unexpectedKeys,
      undefinedOrNullKeys,
      approxJsonBytes,
    },
    fieldTypes,
    checks: {
      recruiterDomain: {
        length: rawDomain.length,
        hasAt,
        hasSpace,
        hasAnyWhitespace,
        passesRulesRegex,
      },
      riskBand: {
        riskPercentageType: jsTypeDescriptor(payload.riskPercentage),
        riskPercentageValue: riskPct,
        overallLevel,
        matchesBand,
      },
      createdAtIsSentinel,
      findings: {
        count: findingsArr.length,
        firstKeyCount: firstFindingKeys.length,
        firstIdLen: typeof firstFinding?.id === 'string' ? firstFinding.id.length : -1,
        firstCategory:
          typeof firstFinding?.category === 'string' ? firstFinding.category : null,
        firstTitleLen:
          typeof firstFinding?.title === 'string' ? firstFinding.title.length : -1,
        firstLevel:
          typeof firstFinding?.level === 'string' ? firstFinding.level : null,
        firstObservationLen:
          typeof firstFinding?.observation === 'string'
            ? firstFinding.observation.length
            : -1,
        firstRecommendedActionLen:
          typeof firstFinding?.recommendedAction === 'string'
            ? firstFinding.recommendedAction.length
            : -1,
      },
      verificationChecklist: {
        count: checklistArr.length,
        firstType: jsTypeDescriptor(firstCheck),
        firstLen: typeof firstCheck === 'string' ? firstCheck.length : -1,
      },
      fileMeta: {
        hasFileName,
        fileNameLen,
        hasFileFormat,
        fileFormat,
        hasFileSize,
        fileSizeType,
        fileSizeValue,
        fileSizeInRange,
      },
      aiAssessment: {
        present: hasAi,
        keyCount: aiKeys.length,
        missingKeys: aiMissingKeys,
        extraKeys: aiExtraKeys,
        status: typeof aiObj?.status === 'string' ? aiObj.status : null,
        modelLen: typeof aiObj?.model === 'string' ? aiObj.model.length : -1,
        fraudScoreType: aiObj ? jsTypeDescriptor(aiObj.fraudLikelihoodScore) : 'absent',
        fraudScoreIsNull: aiObj ? aiObj.fraudLikelihoodScore === null : false,
        fraudScoreValue:
          aiObj && typeof aiObj.fraudLikelihoodScore === 'number'
            ? aiObj.fraudLikelihoodScore
            : null,
        ruleScoreType: aiObj ? jsTypeDescriptor(aiObj.ruleBasedScore) : 'absent',
        combinedScoreType: aiObj ? jsTypeDescriptor(aiObj.combinedScore) : 'absent',
        predictionLabelLen:
          typeof aiObj?.predictionLabel === 'string'
            ? aiObj.predictionLabel.length
            : -1,
        summaryLen: typeof aiObj?.summary === 'string' ? aiObj.summary.length : -1,
        keyWarningSignsLen: Array.isArray(aiObj?.keyWarningSigns)
          ? aiObj.keyWarningSigns.length
          : -1,
        verificationStepsLen: Array.isArray(aiObj?.verificationSteps)
          ? aiObj.verificationSteps.length
          : -1,
        confidence: typeof aiObj?.confidence === 'string' ? aiObj.confidence : null,
        noteLen: typeof aiObj?.note === 'string' ? aiObj.note.length : -1,
      },
      authenticityAssessment: {
        present: hasAuth,
        keyCount: authKeys.length,
        missingKeys: authMissingKeys,
        extraKeys: authExtraKeys,
        likelihoodLevel:
          typeof authObj?.likelihoodLevel === 'string' ? authObj.likelihoodLevel : null,
        confidence: typeof authObj?.confidence === 'string' ? authObj.confidence : null,
        wordCountType: authObj ? jsTypeDescriptor(authObj.wordCount) : 'absent',
        wordCountValue:
          authObj && typeof authObj.wordCount === 'number' ? authObj.wordCount : null,
        summaryLen: typeof authObj?.summary === 'string' ? authObj.summary.length : -1,
        aiIndicatorsLen: Array.isArray(authObj?.aiIndicators)
          ? authObj.aiIndicators.length
          : -1,
        humanIndicatorsLen: Array.isArray(authObj?.humanIndicators)
          ? authObj.humanIndicators.length
          : -1,
        metadataObservationsLen: Array.isArray(authObj?.metadataObservations)
          ? authObj.metadataObservations.length
          : -1,
        consistencyFindingsLen: Array.isArray(authObj?.consistencyFindings)
          ? authObj.consistencyFindings.length
          : -1,
        supportingEvidenceLen: Array.isArray(authObj?.supportingEvidence)
          ? authObj.supportingEvidence.length
          : -1,
        disclaimerLen:
          typeof authObj?.disclaimer === 'string' ? authObj.disclaimer.length : -1,
        source: typeof authObj?.source === 'string' ? authObj.source : null,
      },
    },
  };
}

export function formatDiagnosticSummary(
  diag: SafeCreateDiagnostics,
  errorCode: string
): string {
  const failText =
    diag.ruleFailures.length > 0 ? diag.ruleFailures.join('|') : 'none';
  const aiStatus = diag.checks.aiAssessment.present
    ? `${diag.checks.aiAssessment.status ?? 'unknown'}(fraud=${diag.checks.aiAssessment.fraudScoreType})`
    : 'absent';
  const authStatus = diag.checks.authenticityAssessment.present
    ? `${diag.checks.authenticityAssessment.source ?? 'unknown'}(words=${diag.checks.authenticityAssessment.wordCountValue ?? 'na'})`
    : 'absent';
  const filePart = diag.checks.fileMeta.hasFileFormat
    ? `${diag.checks.fileMeta.fileFormat ?? 'na'}/${diag.checks.fileMeta.fileSizeType ?? 'na'}`
    : 'none';
  const authParity =
    diag.authState.hasCurrentUser &&
    diag.authState.uidMatchesPath &&
    diag.authState.uidMatchesOwnerId &&
    diag.authState.idMatchesDocId
      ? 'ok'
      : 'mismatch';

  return (
    `[${diag.buildTag}] code=${errorCode} mode=${diag.reportMode} keys=${diag.keySummary.keyCount} ` +
    `auth=${authParity} provider=${diag.authState.signInProvider ?? 'none'} ` +
    `ai=${aiStatus} authenticity=${authStatus} file=${filePart} ` +
    `bytes=${diag.keySummary.approxJsonBytes} localRuleFailures=${failText}`
  );
}
