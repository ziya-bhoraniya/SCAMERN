import { OpportunityInput, SignalFinding } from '../types';

export interface OfferDocumentAnalysis {
  scoreDelta: number;
  findings: SignalFinding[];
  verificationSteps: string[];
}

const FREE_WEBMAIL_DOMAINS = new Set([
  'gmail.com',
  'yahoo.com',
  'outlook.com',
  'hotmail.com',
  'icloud.com',
  'proton.me',
  'protonmail.com',
  'live.com',
  'aol.com',
  'mail.com',
]);

const COMPANY_SUFFIXES = new Set([
  'inc',
  'incorporated',
  'llc',
  'llp',
  'ltd',
  'limited',
  'corp',
  'corporation',
  'co',
  'company',
  'pvt',
  'private',
  'plc',
  'gmbh',
  'technologies',
  'technology',
  'tech',
  'solutions',
  'services',
  'group',
  'international',
]);

const ROLE_STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'intern',
  'internship',
  'junior',
  'senior',
  'lead',
  'associate',
  'trainee',
  'role',
  'position',
  'full',
  'time',
  'part',
  'remote',
  'hybrid',
]);

interface PatternRule {
  label: string;
  pattern: RegExp;
}

const PAYMENT_PATTERNS: PatternRule[] = [
  {
    label: 'registration or training fee',
    pattern: /\b(registration|training|enrollment|enrolment|onboarding|certification|certificate|application|processing)\s+(fee|fees|charge|charges|cost|payment)\b/i,
  },
  {
    label: 'security deposit or refundable fee',
    pattern: /\b(security\s+deposit|refundable\s+(deposit|fee|amount|charge)|caution\s+deposit|laptop\s+deposit|bond\s+amount)\b/i,
  },
  {
    label: 'equipment or vendor purchase request',
    pattern: /\b(purchase|buy|pay\s+for)\s+(a\s+|your\s+|the\s+|own\s+)?(laptop|computer|equipment|software|starter\s+kit|uniform|materials|supplies)\b|\bapproved\s+vendor\b/i,
  },
  {
    label: 'check/cheque reimbursement or wire/crypto request',
    pattern: /\b(deposit\s+(the|this|a)\s+(check|cheque)|wire\s+transfer|gift\s+card|cryptocurrency|bitcoin|usdt|crypto\s+payment|western\s+union|moneygram)\b/i,
  },
  {
    label: 'upfront payment requirement',
    pattern: /\b(upfront\s+(fee|payment|deposit|cost)|pay\s+before\s+(joining|starting|onboarding)|payment\s+required\s+to\s+(confirm|secure|reserve))\b/i,
  },
];

const NO_FEE_PHRASE = /\b(no\s+upfront\s+(fee|fees|payment)|no\s+registration\s+fee|free\s+of\s+charge|zero\s+fee|never\s+charge\s+candidates|no\s+fees?\s+(are|is)\s+required)\b/i;

const SENSITIVE_DATA_PATTERNS: PatternRule[] = [
  {
    label: 'bank account or routing details',
    pattern: /\b(bank\s+account\s+(number|no|#)|routing\s+number|iban|swift\s+code|account\s+and\s+routing)\b/i,
  },
  {
    label: 'payment card or verification code',
    pattern: /\b(credit\s+card|debit\s+card|card\s+number|cvv|one[- ]time\s+password|\botp\b|\bpin\s+number\b)\b/i,
  },
  {
    label: 'government ID or tax number before onboarding',
    pattern: /\b(social\s+security\s+number|\bssn\b|passport\s+(copy|scan|number)|national\s+id\s+(copy|scan)|aadhaar|pan\s+card|driver'?s\s+license\s+(copy|scan))\b/i,
  },
];

const HIGH_URGENCY_PATTERNS: PatternRule[] = [
  {
    label: 'immediate or same-day acceptance pressure',
    pattern: /\b(accept\s+(immediately|today|tonight|now)|within\s+(24|12|6|4)\s+hours|offer\s+expires?\s+(today|tonight|in\s+24\s+hours)|respond\s+urgently|immediate\s+confirmation\s+required)\b/i,
  },
  {
    label: 'guaranteed placement or unrealistic promises',
    pattern: /\b(100%\s+guaranteed|guaranteed\s+(job|placement|income|salary|selection)|no\s+experience\s+required|no\s+interview\s+(required|needed)|limited\s+seats?\s+left)\b/i,
  },
  {
    label: 'secrecy clause discouraging independent review',
    pattern: /\b(do\s+not\s+(share|discuss|disclose)\s+this\s+offer\s+with\s+(anyone|family|friends|others)|keep\s+this\s+(strictly\s+)?between\s+us)\b/i,
  },
];

const MESSAGING_APP_PATTERN = /\b(whatsapp|telegram|wechat|signal\s+app|google\s+hangouts|hangouts)\b/i;

const EMAIL_DOMAIN_EXTRACTOR = /[a-zA-Z0-9._%+-]+@([a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+)/g;

const STANDARD_ELEMENTS = {
  compensation: /\b(salary|stipend|compensation|pay\s+rate|per\s+month|per\s+year|per\s+hour|ctc|remuneration|wage|annual|monthly|usd|eur|gbp|inr|\$|£|€|₹)\b/i,
  startDate: /\b(start\s+date|joining\s+date|commenc(e|ement)|begin\s+on|effective\s+date|onboarding\s+date|duration|weeks|months)\b/i,
  responsibilities: /\b(responsibilities|duties|role\s+summary|scope|reporting\s+to|reports?\s+to|supervisor|manager|department|team)\b/i,
  companyPresence: /\b(https?:\/\/|www\.|headquarters|registered\s+office|suite|street|avenue|road|boulevard|floor|llp|inc\.?|ltd\.?|llc|corp\.?|private\s+limited|website)\b/i,
};

function normalizeTokens(text: string, stopSet: Set<string>): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length >= 2 && !stopSet.has(token));
}

function extractSafeDomains(text: string): string[] {
  const domains = new Set<string>();
  EMAIL_DOMAIN_EXTRACTOR.lastIndex = 0;
  let match: RegExpExecArray | null = EMAIL_DOMAIN_EXTRACTOR.exec(text);
  while (match !== null) {
    const rawDomain = match[1].toLowerCase().replace(/[^a-z0-9.-]/g, '').slice(0, 120);
    if (rawDomain.includes('.') && !rawDomain.includes('@')) {
      domains.add(rawDomain);
    }
    if (domains.size >= 8) break;
    match = EMAIL_DOMAIN_EXTRACTOR.exec(text);
  }
  return Array.from(domains);
}

function sanitizeFormDomain(value: string): string {
  return value.trim().toLowerCase().replace(/^.*@/, '').replace(/\s+/g, '').slice(0, 120);
}

function matchLabels(text: string, rules: PatternRule[]): string[] {
  const matched: string[] = [];
  for (const rule of rules) {
    if (rule.pattern.test(text)) {
      matched.push(rule.label);
    }
  }
  return matched;
}

function domainsAlign(a: string, b: string): boolean {
  return a === b || a.endsWith(`.${b}`) || b.endsWith(`.${a}`);
}

function priorityScore(level: SignalFinding['level']): number {
  if (level === 'high_caution') return 3;
  if (level === 'needs_review') return 2;
  return 1;
}

/**
 * Analyzes extracted offer-letter text in memory without persisting raw text or
 * personal identifiers. Returns at most 5 findings (category names strictly
 * match the existing Firestore schema) plus targeted verification steps.
 */
export interface OfferDocumentAnalysisOptions {
  directMode?: boolean;
  missingFields?: string[];
}

export function analyzeOfferDocument(
  rawText: string,
  input: OpportunityInput,
  options?: OfferDocumentAnalysisOptions
): OfferDocumentAnalysis {
  const directMode = Boolean(options?.directMode);
  const missingFields = options?.missingFields ?? [];
  const text = rawText.trim();
  if (!text) {
    return { scoreDelta: 0, findings: [], verificationSteps: [] };
  }

  const lowerText = text.toLowerCase();
  const findings: SignalFinding[] = [];
  const verificationSteps: string[] = [];
  let scoreDelta = 0;

  // 1. Payment & Fee Signals inside the offer letter
  const paymentLabels = matchLabels(text, PAYMENT_PATTERNS);
  const explicitNoFee = NO_FEE_PHRASE.test(text);
  if (paymentLabels.length > 0 && !(explicitNoFee && paymentLabels.length === 1 && paymentLabels[0] === 'upfront payment requirement')) {
    scoreDelta += 30;
    const summaryList = paymentLabels.slice(0, 3).join(', ');
    findings.push({
      id: 'pdf-payment',
      category: 'Payment & Fees',
      title: 'Offer letter mentions payment, fees, or purchase terms',
      level: 'high_caution',
      observation: `The uploaded document contains wording related to: ${summaryList}. Legitimate employers generally do not ask candidates to pay fees, send deposits, or buy equipment before starting.`,
      recommendedAction:
        'Do not pay any fee, deposit a check, or purchase items through a suggested vendor until you independently confirm the offer via the organization’s official website.',
    });
    verificationSteps.push(
      'Pause any payment mentioned in the PDF and confirm directly with the company’s published HR contact.'
    );
  }

  // 2. Sensitive pre-onboarding data requests
  const sensitiveLabels = matchLabels(text, SENSITIVE_DATA_PATTERNS);
  if (sensitiveLabels.length > 0) {
    scoreDelta += 22;
    const summaryList = sensitiveLabels.slice(0, 3).join(', ');
    findings.push({
      id: 'pdf-sensitive-data',
      category: 'Offer Letter Terms',
      title: 'Document references sensitive personal or banking details',
      level: 'high_caution',
      observation: `The PDF mentions: ${summaryList}. Collecting financial or government ID information directly through an offer letter can increase identity-theft risk.`,
      recommendedAction:
        'Wait to share bank, tax, or ID documents until you have independently confirmed the employer and received access to an official onboarding portal.',
    });
    verificationSteps.push(
      'Avoid sending banking, tax, card, or ID scans until you have independently confirmed the employer through official channels.'
    );
  }

  // 3. Urgency, guarantees, or secrecy terms
  const urgencyLabels = matchLabels(text, HIGH_URGENCY_PATTERNS);
  if (urgencyLabels.length > 0) {
    const highRiskUrgency = urgencyLabels.some(
      (label) =>
        label.includes('secrecy') ||
        label.includes('immediate') ||
        label.includes('guaranteed')
    );
    scoreDelta += highRiskUrgency ? 18 : 12;
    findings.push({
      id: 'pdf-suspicious-terms',
      category: 'Offer Letter Terms',
      title: 'High-pressure or unusual acceptance terms detected',
      level: highRiskUrgency ? 'high_caution' : 'needs_review',
      observation: `The uploaded text includes phrasing associated with: ${urgencyLabels.slice(0, 3).join(', ')}. These terms can discourage careful review and warrant extra verification.`,
      recommendedAction:
        'Ask for reasonable time in writing to review the contract and share it with a trusted mentor or career advisor before signing.',
    });
    verificationSteps.push(
      'Request written clarification on any tight deadline, guaranteed-income claim, or unusual restriction in the PDF.'
    );
  }

  // 4. Recruiter channels, webmail domains & domain mismatch (domains only — no emails saved)
  const pdfDomains = extractSafeDomains(text);
  const freePdfDomains = pdfDomains.filter((d) => FREE_WEBMAIL_DOMAINS.has(d));
  const formDomain = sanitizeFormDomain(input.recruiterDomain);
  const hasMessagingApp = MESSAGING_APP_PATTERN.test(text);
  const domainMismatch =
    !directMode &&
    formDomain.length > 0 &&
    pdfDomains.length > 0 &&
    !pdfDomains.some((d) => domainsAlign(d, formDomain));

  if (hasMessagingApp || domainMismatch || freePdfDomains.length > 0) {
    const issues: string[] = [];
    let channelLevel: SignalFinding['level'] = 'needs_review';

    if (hasMessagingApp) {
      issues.push('references a consumer messaging app (e.g., WhatsApp/Telegram) for hiring contact');
      scoreDelta += 14;
      channelLevel = 'high_caution';
    }
    if (freePdfDomains.length > 0) {
      issues.push(`lists a free webmail domain (${freePdfDomains.slice(0, 2).join(', ')})`);
      scoreDelta += 12;
    }
    if (domainMismatch) {
      issues.push(
        `uses domain(s) (${pdfDomains.slice(0, 2).join(', ')}) that do not match the domain entered in the form (${formDomain})`
      );
      scoreDelta += 14;
      channelLevel = 'high_caution';
    }

    findings.push({
      id: 'pdf-recruiter-channel',
      category: 'Recruiter Channel',
      title: domainMismatch
        ? 'Domain mismatch between form and offer letter'
        : 'Unofficial contact channel found in offer letter',
      level: channelLevel,
      observation: `The document ${issues.join('; ')}. Authentic corporate offer letters typically direct replies to an official organization domain.`,
      recommendedAction:
        'Look up the organization’s official website independently and verify the sender domain and listed hiring contacts before replying.',
    });
    verificationSteps.push(
      'Cross-check every contact domain listed in the document against the organization’s official website and DNS records.'
    );
  }

  // 5. Company & role consistency (manual mode) OR missing extracted fields (direct mode)
  if (directMode) {
    if (missingFields.length > 0) {
      const missingCount = missingFields.length;
      const missingPenalty = missingCount >= 4 ? 16 : missingCount >= 2 ? 10 : 6;
      scoreDelta += missingPenalty;
      findings.push({
        id: 'pdf-missing-details',
        category: 'Offer Letter Terms',
        title: `Missing information in document (${missingCount} field${missingCount === 1 ? '' : 's'})`,
        level: 'needs_review',
        observation: `The uploaded offer letter did not clearly state: ${missingFields.join(', ')}. Standard offer letters typically include these details so candidates can review the organization and terms.`,
        recommendedAction:
          'Ask the sender for an official, complete written offer on company letterhead containing the missing information before signing or sharing documents.',
      });
      verificationSteps.push(
        `Request written confirmation for the details missing from the document: ${missingFields.slice(0, 4).join(', ')}.`
      );
    }
  } else {
    const companyTokens = normalizeTokens(input.companyName, COMPANY_SUFFIXES);
    const companyMissing =
      companyTokens.length > 0 &&
      !companyTokens.some((token) => lowerText.includes(token));

    const roleTokens = normalizeTokens(input.roleTitle, ROLE_STOP_WORDS);
    const roleMissing =
      roleTokens.length > 0 &&
      !roleTokens.some((token) => lowerText.includes(token));

    if (companyMissing || roleMissing) {
      scoreDelta += companyMissing ? 14 : 8;
      const mismatchNotes: string[] = [];
      if (companyMissing) {
        mismatchNotes.push('the organization name entered in the form was not clearly matched in the PDF text');
      }
      if (roleMissing) {
        mismatchNotes.push('the role title entered in the form was not clearly matched in the PDF text');
      }

      findings.push({
        id: 'pdf-company-consistency',
        category: 'Company Signals',
        title: companyMissing
          ? 'Organization name mismatch in uploaded document'
          : 'Role title mismatch in uploaded document',
        level: 'needs_review',
        observation: `When comparing your form entries with the PDF, ${mismatchNotes.join(' and ')}. This may indicate a generic template, typo, or wrong file.`,
        recommendedAction:
          'Confirm you uploaded the correct offer letter and check that the legal entity name and job title match what was discussed in your interviews.',
      });
      verificationSteps.push(
        'Confirm the legal company name and exact role title printed in the document match the official job posting.'
      );
    }

    // 6. Standard offer-letter completeness check (only if document is moderately long)
    const missingElements: string[] = [];
    if (text.length >= 120) {
      if (!STANDARD_ELEMENTS.compensation.test(text)) missingElements.push('compensation or stipend details');
      if (!STANDARD_ELEMENTS.startDate.test(text)) missingElements.push('start date or duration');
      if (!STANDARD_ELEMENTS.responsibilities.test(text)) missingElements.push('role scope or reporting contact');
      if (!STANDARD_ELEMENTS.companyPresence.test(text)) missingElements.push('official website or office address');
    }

    if (missingElements.length >= 2) {
      scoreDelta += 8;
      findings.push({
        id: 'pdf-missing-details',
        category: 'Offer Letter Terms',
        title: 'Standard offer letter details appear missing',
        level: 'needs_review',
        observation: `The extracted text does not clearly show: ${missingElements.join(', ')}. Incomplete letters can make it harder to verify employment terms or enforce commitments.`,
        recommendedAction:
          'Request an updated written offer on official letterhead specifying compensation, start date, duties, reporting manager, and business address.',
      });
      verificationSteps.push(
        'Ask for a revised offer letter containing clear pay, start date, reporting manager, and office details.'
      );
    }
  }

  // If no caution findings appeared in the PDF text, add a positive document check finding
  if (findings.length === 0) {
    findings.push({
      id: 'pdf-document-clear',
      category: 'Offer Letter Terms',
      title: 'No common caution phrases detected in uploaded PDF',
      level: 'low_concern',
      observation:
        'Automated review of the extracted PDF text did not detect payment demands, pre-onboarding sensitive data requests, extreme deadlines, or clear form mismatches.',
      recommendedAction:
        'Still verify the sender, company registration, letterhead details, and terms independently—automated checks cannot inspect visual forgery or confirm authenticity.',
    });
    verificationSteps.push(
      'Independently confirm the letterhead, signatory name, and role details listed in the PDF via official company channels.'
    );
  }

  // Keep at most 5 PDF findings so combined report never exceeds Firestore's 10-item cap
  findings.sort((a, b) => priorityScore(b.level) - priorityScore(a.level));

  return {
    scoreDelta,
    findings: findings.slice(0, 5),
    verificationSteps: verificationSteps.slice(0, 4),
  };
}
