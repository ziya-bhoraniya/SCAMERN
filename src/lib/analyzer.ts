import { AnalysisReport, CautionLevel, OpportunityInput, SignalFinding } from '../types';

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
  ownerId: string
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

  const riskPercentage = Math.max(5, Math.min(96, Math.round(riskScore)));
  const overallLevel = levelFromPercentage(riskPercentage);

  let overallSummary =
    'Fewer common warning signs appeared in the submitted details. Continue with routine independent verification before signing or sharing personal information.';

  if (overallLevel === 'high_caution') {
    overallSummary =
      'Multiple notable warning signs appear in the entered details. Pause before paying fees, signing agreements, or sharing sensitive information, and verify independently through official channels.';
  } else if (overallLevel === 'needs_review') {
    overallSummary =
      'Several details warrant closer review before proceeding. Confirm the recruiter domain, organization identity, and written offer terms using the steps below.';
  }

  const verificationChecklist =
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
      recruiterDomain: cleanDomain,
    },
    riskPercentage,
    overallLevel,
    overallSummary,
    findings,
    verificationChecklist,
    disclaimer:
      'This percentage is an estimated risk indicator based solely on the signals you entered—it is not a confirmed probability of fraud or proof that an opportunity is verified.',
  };
}
