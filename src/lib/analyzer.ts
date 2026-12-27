import {
  AnalysisReport,
  CautionLevel,
  OpportunityInput,
  OpportunityKind,
  SignalFinding,
} from '../types';
import { analyzeOfferDocument } from './pdfAnalyzer';
import {
  extractOfferDetails,
  formatExtractedOfferSummary,
} from './offerDetailsExtractor';
import {
  getSourcePlatformForFormat,
  SupportedDocumentType,
} from './documentExtractor';

export interface UploadedFileMeta {
  fileName: string;
  fileFormat: SupportedDocumentType;
  fileSize: number;
}

const FREE_DOMAINS = [
  'gmail.com',
  'yahoo.com',
  'outlook.com',
  'hotmail.com',
  'icloud.com',
  'proton.me',
  'protonmail.com',
  'live.com',
];

const PAYMENT_KEYWORDS = [
  'fee',
  'deposit',
  'registration',
  'pay',
  'payment',
  'check',
  'cheque',
  'wire',
  'gift card',
  'crypto',
  'equipment',
  'vendor',
  'training charge',
  'refundable',
  'security charge',
];

const URGENCY_KEYWORDS = [
  'urgent',
  'immediately',
  'tonight',
  'today',
  '24 hours',
  'expire',
  'limited seat',
  'act now',
  'guaranteed',
  'no experience',
];

export function levelFromPercentage(percentage: number): CautionLevel {
  if (percentage >= 61) return 'high_caution';
  if (percentage >= 31) return 'needs_review';
  return 'low_concern';
}

export function getLevelLabel(level: CautionLevel): string {
  switch (level) {
    case 'high_caution':
      return 'High Risk';
    case 'needs_review':
      return 'Needs Caution';
    case 'low_concern':
      return 'Lower Risk';
  }
}

export function getShortLevelLabel(level: CautionLevel): string {
  return getLevelLabel(level);
}

function generateReportId(): string {
  const randomPart =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 14);
  return `SC-${Date.now().toString(36).toUpperCase()}-${randomPart.toUpperCase()}`;
}

/**
 * Pure heuristic analyzer producing an estimated risk indicator percentage (0–100%).
 * Clearly framed as an indicator based on entered signals, never proof of fraud.
 */
export function analyzeOpportunity(
  input: OpportunityInput,
  ownerId: string,
  documentText?: string,
  fileMeta?: UploadedFileMeta
): AnalysisReport {
  const findings: SignalFinding[] = [];
  const lowerSummary = `${input.offerSummary} ${input.compensation}`.toLowerCase();
  const cleanDomain = input.recruiterDomain
    .trim()
    .toLowerCase()
    .replace(/^.*@/, '')
    .replace(/\s+/g, '')
    .slice(0, 200);

  let riskScore = 8;

  // 1. Payment & Fee Signals
  const hasPaymentKeyword = PAYMENT_KEYWORDS.some((kw) => lowerSummary.includes(kw));
  if (input.paymentMentioned !== 'None mentioned') {
    riskScore += 34;
    findings.push({
      id: 'payment-explicit',
      category: 'Payment & Fees',
      title: `Upfront payment mentioned: ${input.paymentMentioned}`,
      level: 'high_caution',
      observation:
        'Legitimate hiring processes rarely ask candidates to pay fees, send deposits, or buy equipment before onboarding.',
      recommendedAction:
        'Pause before making any payment or depositing a check. Confirm directly through the organization’s official website.',
    });
  } else if (
    hasPaymentKeyword &&
    !lowerSummary.includes('no upfront fees') &&
    !lowerSummary.includes('no fees')
  ) {
    riskScore += 18;
    findings.push({
      id: 'payment-text',
      category: 'Payment & Fees',
      title: 'Payment-related wording in offer summary',
      level: 'needs_review',
      observation:
        'Your notes mention terms often linked with fees, deposits, or equipment transactions.',
      recommendedAction:
        'Clarify in writing whether any candidate payment is required prior to starting.',
    });
  } else {
    findings.push({
      id: 'payment-clear',
      category: 'Payment & Fees',
      title: 'No upfront payment mentioned',
      level: 'low_concern',
      observation:
        'No registration fee, security deposit, or equipment purchase request was noted.',
      recommendedAction:
        'Stay alert if any payment request appears later in the hiring process.',
    });
  }

  // 2. Recruiter Channel & Domain Signals
  const isFreeDomain =
    cleanDomain !== '' &&
    FREE_DOMAINS.some((d) => cleanDomain === d || cleanDomain.endsWith(`.${d}`));
  if (input.contactChannel === 'Messaging App (WhatsApp/Telegram)') {
    riskScore += 22;
    findings.push({
      id: 'recruiter-app',
      category: 'Recruiter Channel',
      title: 'Recruiter contact via messaging app',
      level: 'high_caution',
      observation:
        'Hiring conversations limited to consumer messaging apps make sender identity difficult to confirm.',
      recommendedAction:
        'Ask to move communication to a corporate email address and confirm the recruiter independently.',
    });
  } else if (input.contactChannel === 'Free Webmail (e.g., Gmail/Yahoo)' || isFreeDomain) {
    riskScore += 16;
    findings.push({
      id: 'recruiter-webmail',
      category: 'Recruiter Channel',
      title: 'Free webmail domain used',
      level: 'needs_review',
      observation: `The domain (${cleanDomain || 'free webmail'}) is not a dedicated organization domain.`,
      recommendedAction:
        'Check whether this address is officially listed on the company’s main website.',
    });
  } else if (cleanDomain.length > 0 && input.contactChannel === 'Corporate Email') {
    findings.push({
      id: 'recruiter-corp',
      category: 'Recruiter Channel',
      title: 'Corporate email domain format provided',
      level: 'low_concern',
      observation: `A custom domain (${cleanDomain}) was entered. Confirm DNS and domain ownership independently.`,
      recommendedAction:
        'Inspect the spelling carefully for lookalike characters or extra hyphens.',
    });
  } else {
    riskScore += 10;
    findings.push({
      id: 'recruiter-missing',
      category: 'Recruiter Channel',
      title: 'Recruiter domain not provided',
      level: 'needs_review',
      observation:
        'Without a domain, sender alignment with the organization cannot be assessed.',
      recommendedAction:
        'Request an official corporate email address before sharing documents.',
    });
  }

  // 3. Company & Interview Process Signals
  if (
    input.interviewProcess === 'No Interview Held' ||
    input.interviewProcess === 'Text/Chat Only'
  ) {
    riskScore += 22;
    findings.push({
      id: 'company-interview',
      category: 'Company Signals',
      title: `Minimal interview screening (${input.interviewProcess})`,
      level: 'high_caution',
      observation:
        'Offers extended without a live voice, video, or in-person interview are a common caution signal.',
      recommendedAction:
        'Request a live conversation with the hiring manager and verify the organization publicly.',
    });
  } else if (input.interviewProcess === 'Multiple Structured Rounds') {
    findings.push({
      id: 'company-rounds',
      category: 'Company Signals',
      title: 'Structured multi-round interview described',
      level: 'low_concern',
      observation:
        'Multiple rounds reflect a typical hiring workflow, though basic independent verification still helps.',
      recommendedAction:
        'Confirm interviewer names and roles against official company listings.',
    });
  } else {
    riskScore += 9;
    findings.push({
      id: 'company-review',
      category: 'Company Signals',
      title: 'Independent company check recommended',
      level: 'needs_review',
      observation:
        'Verify the organization’s registration and public hiring history independently.',
      recommendedAction:
        'Confirm the role listing directly on the organization’s official careers page.',
    });
  }

  // 4. Offer Letter Terms & Urgency Signals
  const hasUrgencyText = URGENCY_KEYWORDS.some((kw) => lowerSummary.includes(kw));
  if (input.offerUrgency === 'Same-day pressure (< 24 hours)') {
    riskScore += 18;
    findings.push({
      id: 'offer-urgent',
      category: 'Offer Letter Terms',
      title: 'Compressed acceptance deadline (< 24 hours)',
      level: 'high_caution',
      observation:
        'Same-day pressure reduces time to review terms carefully or consult a mentor.',
      recommendedAction:
        'Request at least several business days in writing to review the offer.',
    });
  } else if (hasUrgencyText) {
    riskScore += 10;
    findings.push({
      id: 'offer-text-urgency',
      category: 'Offer Letter Terms',
      title: 'Urgency or guarantee phrasing noted',
      level: 'needs_review',
      observation:
        'Phrases such as "guaranteed", "urgent", or "no experience" warrant closer review of actual terms.',
      recommendedAction:
        'Compare stated pay and duties with typical market ranges for similar roles.',
    });
  } else if (input.offerSummary.trim().length >= 40) {
    findings.push({
      id: 'offer-standard',
      category: 'Offer Letter Terms',
      title: 'Standard review timeline indicated',
      level: 'low_concern',
      observation: 'No extreme acceptance pressure appeared in your submission.',
      recommendedAction:
        'Review compensation schedule, scope, and notice clauses before signing.',
    });
  } else {
    riskScore += 8;
    findings.push({
      id: 'offer-sparse',
      category: 'Offer Letter Terms',
      title: 'Limited offer details entered',
      level: 'needs_review',
      observation:
        'Brief summaries make it harder to evaluate contract clarity and role expectations.',
      recommendedAction:
        'Ask for a written offer detailing responsibilities, schedule, and reporting manager.',
    });
  }

  const trimmedDocText = documentText?.trim() ?? '';
  const hasDocument = trimmedDocText.length > 0;
  const docAnalysis = hasDocument
    ? analyzeOfferDocument(trimmedDocText, input)
    : null;

  if (docAnalysis) {
    riskScore += docAnalysis.scoreDelta;
    for (const finding of docAnalysis.findings) {
      if (findings.length >= 10) break;
      findings.push(finding);
    }
  }

  const riskPercentage = Math.max(5, Math.min(96, Math.round(riskScore)));
  const overallLevel = levelFromPercentage(riskPercentage);

  let overallSummary = hasDocument
    ? 'Combining your form entries with the uploaded offer letter, fewer common warning signs were identified in the submitted details. A lower-risk estimate does not guarantee authenticity—consider independently verifying key details before proceeding.'
    : 'Fewer common warning signs were identified in the submitted details. A lower-risk estimate does not guarantee authenticity—consider independently verifying key details before proceeding.';

  if (overallLevel === 'high_caution') {
    overallSummary = hasDocument
      ? 'Combining your form entries with the uploaded offer letter, multiple potential warning signs were identified. This is an estimate based on submitted details and does not automatically mean the opportunity is fraudulent—pause and consider independently verifying through official channels.'
      : 'Multiple potential warning signs were identified in the submitted details. This is an estimate based on submitted details and does not automatically mean the opportunity is fraudulent—pause and consider independently verifying through official channels.';
  } else if (overallLevel === 'needs_review') {
    overallSummary = hasDocument
      ? 'Combining your form entries with the uploaded offer letter, some details may require further verification before proceeding. Consider independently confirming the recruiter domain, organization details, and written terms using the steps below.'
      : 'Some details in your submission may require further verification before proceeding. Consider independently confirming the recruiter domain, organization details, and written terms using the steps below.';
  }

  const baseChecklist =
    input.kind === 'internship'
      ? [
          'Confirm the internship appears on the official company website or university portal.',
          'Check that the recruiter email domain matches the organization’s primary domain.',
          'Have a mentor or campus career advisor glance over the offer before accepting.',
          'Avoid paying registration, certificate, or onboarding fees prior to independent confirmation.',
        ]
      : [
          'Verify the company’s legal name, website, and office address independently.',
          'Ensure the written offer matches the role scope, salary, and manager discussed.',
          'Do not deposit checks or pay third-party vendors for work equipment.',
          'Read notice periods, compensation terms, and confidentiality clauses thoroughly.',
        ];

  const verificationChecklist = [...baseChecklist];
  if (docAnalysis) {
    for (const step of docAnalysis.verificationSteps) {
      if (verificationChecklist.length >= 10) break;
      if (!verificationChecklist.includes(step)) {
        verificationChecklist.push(step);
      }
    }
  }

  const now = new Date();

  return {
    id: generateReportId(),
    ownerId,
    createdAt: now.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }),
    createdAtMs: now.getTime(),
    input: {
      ...input,
      companyName: input.companyName.trim() || 'Organization not stated',
      roleTitle: input.roleTitle.trim() || 'Role not stated',
      recruiterDomain: cleanDomain,
    },
    riskPercentage,
    overallLevel,
    overallSummary,
    findings,
    verificationChecklist,
    disclaimer:
      'This percentage is an estimated risk indicator based solely on the signals you entered—it is not a confirmed probability of fraud or proof that an opportunity is verified.',
    ...(fileMeta
      ? {
          fileName: fileMeta.fileName,
          fileFormat: fileMeta.fileFormat,
          fileSize: fileMeta.fileSize,
        }
      : {}),
  };
}

/**
 * Standalone direct-upload analyzer: extracts structured offer details from the
 * uploaded PDF/DOCX text, runs fraud-indicator heuristics with no manual form
 * input required, flags missing details in the report, and strictly conforms to
 * the existing Firestore report schema and email-privacy constraints.
 */
export function analyzeDirectOfferLetter(
  documentText: string,
  kind: OpportunityKind,
  ownerId: string,
  fileType: SupportedDocumentType,
  fileMeta?: UploadedFileMeta
): AnalysisReport {
  const details = extractOfferDetails(documentText, kind);
  const derivedInput: OpportunityInput = {
    kind,
    companyName: (details.companyName ?? 'Organization not stated').slice(0, 200),
    roleTitle: (details.jobRole ?? 'Role not stated').slice(0, 200),
    compensation: (details.compensation ?? '').slice(0, 200),
    workMode: details.workMode,
    recruiterDomain: details.recruiterDomain.slice(0, 200),
    contactChannel: details.contactChannel,
    interviewProcess: details.interviewProcess,
    paymentMentioned: details.paymentMentioned,
    offerUrgency: details.offerUrgency,
    sourcePlatform: getSourcePlatformForFormat(fileType),
    offerSummary: formatExtractedOfferSummary(details),
  };

  const docAnalysis = analyzeOfferDocument(documentText, derivedInput, {
    directMode: true,
    missingFields: details.missingFields,
  });

  // Build concise baseline signal summary matching the 4 existing categories
  let riskScore = 8 + docAnalysis.scoreDelta;
  if (details.companyAddress === null) riskScore += 4;
  if (details.recruiterDomain === '') riskScore += 6;
  if (details.companyName === null) riskScore += 8;

  const coreFindings: SignalFinding[] = [
    details.companyName
      ? {
          id: 'doc-company-found',
          category: 'Company Signals',
          title: `Organization identified: ${details.companyName.slice(0, 120)}`,
          level: details.companyAddress ? 'low_concern' : 'needs_review',
          observation: details.companyAddress
            ? 'Both an organization name and an office address were extracted from the uploaded offer letter. Verify independently that they match official public listings.'
            : 'An organization name was extracted, but no office address was found in the document.',
          recommendedAction:
            'Confirm the organization’s legal name, registration, and office address directly on its official website.',
        }
      : {
          id: 'doc-company-missing',
          category: 'Company Signals',
          title: 'Organization name not found in document',
          level: 'needs_review',
          observation:
            'No clear company or organization name was extracted from the uploaded offer letter text.',
          recommendedAction:
            'Ask the sender to provide an official offer letter showing the registered legal name of the employer.',
        },
    details.recruiterDomain
      ? {
          id: 'doc-recruiter-found',
          category: 'Recruiter Channel',
          title: `Recruiter domain extracted: ${details.recruiterDomain.slice(0, 120)}`,
          level:
            details.contactChannel === 'Corporate Email'
              ? 'low_concern'
              : 'needs_review',
          observation:
            details.contactChannel === 'Corporate Email'
              ? 'A custom organization domain appeared in the offer letter. Only the domain is saved—any email username before @ is removed for privacy.'
              : 'A free webmail domain appeared in the offer letter instead of a dedicated corporate domain.',
          recommendedAction:
            'Verify that the domain matches the organization’s primary website and inspect carefully for lookalike spelling.',
        }
      : {
          id: 'doc-recruiter-missing',
          category: 'Recruiter Channel',
          title: 'No recruiter contact domain found in document',
          level: 'needs_review',
          observation:
            'The uploaded offer letter did not include an email domain for verifying the sender or HR department.',
          recommendedAction:
            'Request an official corporate email contact from the organization’s careers page before responding with personal information.',
        },
  ];

  const findings: SignalFinding[] = [...coreFindings];
  for (const finding of docAnalysis.findings) {
    if (findings.length >= 10) break;
    findings.push(finding);
  }

  const riskPercentage = Math.max(5, Math.min(96, Math.round(riskScore)));
  const overallLevel = levelFromPercentage(riskPercentage);

  let overallSummary =
    'Fewer common warning signs were identified in the submitted offer letter. A lower-risk estimate does not guarantee authenticity—consider independently verifying key details before proceeding.';
  if (overallLevel === 'high_caution') {
    overallSummary =
      'Multiple potential warning signs were identified in the submitted offer letter. This is an estimate and does not automatically mean the opportunity is fraudulent—pause and consider independently verifying through official channels.';
  } else if (overallLevel === 'needs_review') {
    overallSummary =
      details.missingFields.length > 0
        ? `Some details may require further verification, including ${details.missingFields.length} missing field${details.missingFields.length === 1 ? '' : 's'} not found in the submitted document.`
        : 'Some details in the submitted offer letter may require further verification before proceeding.';
  }

  const baseChecklist =
    kind === 'internship'
      ? [
          'Confirm the internship listing appears on the official company website or university portal.',
          'Check that the recruiter domain matches the organization’s primary domain.',
          'Ask a mentor or campus career advisor to review the offer before signing.',
        ]
      : [
          'Verify the company’s legal name, website, and office address independently.',
          'Confirm the written salary, joining date, and terms match your interviews.',
          'Never pay upfront fees, security deposits, or equipment vendor charges.',
        ];

  const verificationChecklist = [...baseChecklist];
  for (const step of docAnalysis.verificationSteps) {
    if (verificationChecklist.length >= 10) break;
    if (!verificationChecklist.includes(step)) {
      verificationChecklist.push(step);
    }
  }

  const now = new Date();

  return {
    id: generateReportId(),
    ownerId,
    createdAt: now.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }),
    createdAtMs: now.getTime(),
    input: derivedInput,
    riskPercentage,
    overallLevel,
    overallSummary,
    findings,
    verificationChecklist,
    disclaimer:
      'This percentage is an estimated risk indicator based automatically on extracted document text—it is not proof of fraud or confirmation that an offer is authentic.',
    ...(fileMeta
      ? {
          fileName: fileMeta.fileName,
          fileFormat: fileMeta.fileFormat,
          fileSize: fileMeta.fileSize,
        }
      : {}),
  };
}
