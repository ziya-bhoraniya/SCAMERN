import { OpportunityInput, OpportunityKind } from '../types';

export interface ExtractedOfferDetails {
  companyName: string | null;
  candidateName: string | null;
  jobRole: string | null;
  compensation: string | null;
  joiningDate: string | null;
  recruiterDetails: string | null;
  recruiterDomain: string;
  companyAddress: string | null;
  termsAndConditions: string | null;
  workMode: OpportunityInput['workMode'];
  contactChannel: OpportunityInput['contactChannel'];
  interviewProcess: OpportunityInput['interviewProcess'];
  paymentMentioned: OpportunityInput['paymentMentioned'];
  offerUrgency: OpportunityInput['offerUrgency'];
  missingFields: string[];
}

export interface ParsedOfferDetailRow {
  label: string;
  value: string;
  missing: boolean;
}

const NOT_FOUND = 'Not found in document';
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

const SUMMARY_LABELS: Array<{ key: keyof Pick<ExtractedOfferDetails, 'companyName' | 'candidateName' | 'jobRole' | 'compensation' | 'joiningDate' | 'recruiterDetails' | 'companyAddress' | 'termsAndConditions'>; label: string }> = [
  { key: 'companyName', label: 'Company Name' },
  { key: 'candidateName', label: 'Candidate Name' },
  { key: 'jobRole', label: 'Job Role' },
  { key: 'compensation', label: 'Salary / Stipend' },
  { key: 'joiningDate', label: 'Joining Date' },
  { key: 'recruiterDetails', label: 'Recruiter Details' },
  { key: 'companyAddress', label: 'Company Address' },
  { key: 'termsAndConditions', label: 'Terms & Conditions' },
];

const EMAIL_PATTERN = /[a-zA-Z0-9._%+-]+@([a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+)/g;
const PHONE_PATTERN = /(?:\+?\d[\d\s().-]{7,}\d)/g;

function redactSensitiveInline(value: string): string {
  return value
    // Replace any full email address with its domain only
    .replace(/[a-zA-Z0-9._%+-]+@([a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+)/g, 'domain: $1')
    // Mask phone-like sequences so personal phone numbers are not persisted
    .replace(PHONE_PATTERN, '[phone redacted]')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanField(value: string | null | undefined, max = 180): string | null {
  if (!value) return null;
  const cleaned = redactSensitiveInline(value)
    .replace(/^[\s:,\-–—.;]+/, '')
    .replace(/[\s,.;]+$/, '')
    .slice(0, max)
    .trim();
  if (cleaned.length < 2) return null;
  return cleaned;
}

function extractDomains(text: string): string[] {
  const domains = new Set<string>();
  EMAIL_PATTERN.lastIndex = 0;
  let match: RegExpExecArray | null = EMAIL_PATTERN.exec(text);
  while (match !== null) {
    const domain = match[1].toLowerCase().replace(/[^a-z0-9.-]/g, '').slice(0, 120);
    if (domain.includes('.') && !domain.includes('@')) {
      domains.add(domain);
    }
    if (domains.size >= 5) break;
    match = EMAIL_PATTERN.exec(text);
  }
  return Array.from(domains);
}

function matchFirst(text: string, patterns: RegExp[], max = 160): string | null {
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match && match[1]) {
      const cleaned = cleanField(match[1], max);
      if (cleaned) return cleaned;
    }
  }
  return null;
}

function extractCompanyName(text: string, lines: string[], domains: string[]): string | null {
  const explicit = matchFirst(
    text,
    [
      /(?:company|organization|organisation|employer)\s*(?:name)?\s*[:\-]\s*([^\n.;]{2,80})/i,
      /(?:welcome to|offer (?:letter )?from|on behalf of)\s+([A-Z][A-Za-z0-9&.,'() -]{2,65}?)(?=[.,\n]| for | to | we | is | as |\s{2}|$)/,
      /(?:employment|internship)\s+(?:with|at)\s+([A-Z][A-Za-z0-9&.,'() -]{2,65}?)(?=[.,\n]| as | for | starting | commencing | we |$)/,
      /\b([A-Z][A-Za-z0-9&' -]{1,50}\s+(?:Inc\.?|LLC|LLP|Ltd\.?|Limited|Corp\.?|Corporation|Pvt\.?\s*Ltd\.?|Private\s+Limited|Technologies|Solutions|Systems|Group))\b/,
    ],
    120
  );
  if (explicit) return explicit;

  // Check first few lines for a clean letterhead name
  for (const line of lines.slice(0, 4)) {
    const trimmed = line.trim();
    if (
      trimmed.length >= 3 &&
      trimmed.length <= 60 &&
      !/offer letter|appointment|confidential|dear\s|date\s*:|subject\s*:|to\s*:|congratulations|greetings|hello|welcome|urgent|important|notice/i.test(trimmed) &&
      !/[!]$/.test(trimmed) &&
      !/\d{3,}/.test(trimmed) &&
      !/@/.test(trimmed)
    ) {
      return cleanField(trimmed, 120);
    }
  }

  // Fallback to a corporate (non-free) email domain label
  const corpDomain = domains.find((d) => !FREE_WEBMAIL_DOMAINS.has(d));
  if (corpDomain) {
    const base = corpDomain.split('.')[0];
    if (base.length >= 2) {
      return base.charAt(0).toUpperCase() + base.slice(1);
    }
  }

  return null;
}

function extractCandidateName(text: string): string | null {
  return matchFirst(
    text,
    [
      /(?:candidate|applicant|employee|intern)\s*(?:name)?\s*[:\-]\s*([A-Z][A-Za-z.' -]{2,60}?)(?=[\n,;]|$)/i,
      /\bDear\s+(?:Mr\.?|Ms\.?|Mrs\.?|Dr\.?|Mx\.?)?\s*([A-Z][A-Za-z.'-]{1,30}(?:\s+[A-Z][A-Za-z.'-]{1,30}){0,2})\s*[,:]/,
      /\bTo\s*[:\-]\s*([A-Z][A-Za-z.'-]{1,30}(?:\s+[A-Z][A-Za-z.'-]{1,30}){1,2})(?=[\n,]|$)/,
    ],
    80
  );
}

function extractJobRole(text: string): string | null {
  return matchFirst(
    text,
    [
      /(?:job\s*title|position|role|designation)\s*[:\-]\s*([^\n.;,]{2,80})/i,
      /(?:position|role|title|designation|internship)\s+(?:of|as)\s+(?:a\s+|an\s+|the\s+)?([A-Za-z][A-Za-z0-9/()&., -]{2,70}?)(?=[.,\n]| at | with | in | reporting | effective | starting | commencing | for | and |$)/i,
      /offer\s+(?:you\s+)?(?:the\s+|an?\s+)?([A-Za-z][A-Za-z0-9/()& -]{2,65}?(?:intern|internship|engineer|developer|analyst|designer|manager|associate|executive|coordinator|specialist|consultant|trainee|assistant|architect|scientist|lead))/i,
    ],
    120
  );
}

function extractCompensation(text: string): string | null {
  return matchFirst(
    text,
    [
      /(?:annual\s+)?(?:salary|stipend|compensation|remuneration|ctc|pay\s*rate|wage)\s*(?:is|of|will be|:|\-)\s*([^\n.;]{2,70})/i,
      /((?:USD|EUR|GBP|INR|CAD|AUD|SGD|Rs\.?|₹|\$|£|€)\s*\d[\d,]*(?:\.\d{1,2})?(?:\s*(?:per|\/)\s*(?:year|annum|month|hour|week|hr|mo|yr|p\.a\.|p\.m\.))?)/i,
      /(\d[\d,]*(?:\.\d{1,2})?\s*(?:LPA|lakhs?|USD|EUR|GBP|INR|per\s+month|per\s+year|per\s+annum|per\s+hour))/i,
    ],
    120
  );
}

function extractJoiningDate(text: string): string | null {
  return matchFirst(
    text,
    [
      /(?:joining\s+date|date\s+of\s+joining|start\s+date|commencement\s+date|effective\s+date)\s*(?:is|of|:|\-)\s*([^\n.;]{4,45})/i,
      /(?:commenc(?:e|ing)|begin(?:ning)?|start(?:ing)?|join(?:ing)?)\s+(?:on|from)\s+([A-Z][a-z]+\s+\d{1,2},?\s+\d{4}|\d{1,2}\s+[A-Z][a-z]+,?\s+\d{4}|\d{1,2}[/\-.]\d{1,2}[/\-.]\d{2,4}|\d{4}[/\-.]\d{1,2}[/\-.]\d{1,2})/i,
    ],
    80
  );
}

function extractAddress(text: string): string | null {
  return matchFirst(
    text,
    [
      /(?:registered\s+office|company\s+address|office\s+address|headquarters|address)\s*[:\-]\s*([^\n]{8,140})/i,
      /\b(\d{1,5}\s+[A-Za-z0-9.' -]{2,40}\s(?:Street|St\.?|Avenue|Ave\.?|Road|Rd\.?|Boulevard|Blvd\.?|Drive|Dr\.?|Lane|Ln\.?|Parkway|Way|Plaza|Sector)(?:[,\s]+[A-Za-z0-9.# -]{2,45}){0,3})/i,
    ],
    160
  );
}

function extractTermsSummary(text: string): string | null {
  const detected: string[] = [];
  const checks: Array<[string, RegExp]> = [
    ['probation period', /\bprobation(ary)?\b/i],
    ['notice period', /\bnotice\s+period\b/i],
    ['confidentiality / NDA', /\b(confidential(ity)?|non[- ]disclosure|\bnda\b)\b/i],
    ['working hours / schedule', /\b(working\s+hours|work\s+hours|hours\s+per\s+week|monday\s*(?:to|through|-)\s*friday)\b/i],
    ['at-will / termination clause', /\b(at[- ]will|termination)\b/i],
    ['benefits / leave policy', /\b(benefits?|health\s+insurance|paid\s+leave|vacation|pto)\b/i],
    ['non-compete / IP clause', /\b(non[- ]compete|intellectual\s+property)\b/i],
    ['payment or fee condition', /\b(registration\s+fee|training\s+fee|security\s+deposit|refundable\s+deposit|upfront\s+fee)\b/i],
    ['acceptance deadline', /\b(accept\s+(?:this\s+offer\s+)?(?:by|within)|offer\s+expires?|deadline)\b/i],
  ];

  for (const [label, pattern] of checks) {
    if (pattern.test(text)) detected.push(label);
  }

  if (detected.length === 0) return null;
  return detected.slice(0, 6).join(', ');
}

function detectWorkMode(text: string): OpportunityInput['workMode'] {
  if (/\bhybrid\b/i.test(text)) return 'Hybrid';
  if (/\b(remote|work\s+from\s+home|\bwfh\b)\b/i.test(text)) return 'Remote';
  if (/\b(on[- ]?site|in[- ]?office|in[- ]?person)\b/i.test(text)) return 'On-site';
  return 'Not specified';
}

function detectContactChannel(
  text: string,
  domains: string[]
): OpportunityInput['contactChannel'] {
  if (/\b(whatsapp|telegram|wechat|signal\s+app|hangouts)\b/i.test(text)) {
    return 'Messaging App (WhatsApp/Telegram)';
  }
  if (domains.some((d) => FREE_WEBMAIL_DOMAINS.has(d))) {
    return 'Free Webmail (e.g., Gmail/Yahoo)';
  }
  if (domains.length > 0) {
    return 'Corporate Email';
  }
  return 'Not provided';
}

function detectInterviewProcess(text: string): OpportunityInput['interviewProcess'] {
  if (/\b(no\s+interview\s+(required|needed|held)|without\s+(an?\s+)?interview)\b/i.test(text)) {
    return 'No Interview Held';
  }
  if (/\b(text[- ]only|chat[- ]only|telegram\s+interview|whatsapp\s+interview)\b/i.test(text)) {
    return 'Text/Chat Only';
  }
  if (/\b(multiple\s+rounds|final\s+round|technical\s+interview|panel\s+interview)\b/i.test(text)) {
    return 'Multiple Structured Rounds';
  }
  if (/\b(video\s+interview|phone\s+interview|zoom\s+interview|interview\s+call)\b/i.test(text)) {
    return 'Single Video/Phone Call';
  }
  return 'Not yet scheduled';
}

function detectPaymentMentioned(text: string): OpportunityInput['paymentMentioned'] {
  if (/\b(purchase|buy|pay\s+for)\s+(a\s+|your\s+|the\s+|own\s+)?(laptop|computer|equipment|software|starter\s+kit)\b|\bapproved\s+vendor\b/i.test(text)) {
    return 'Equipment / software purchase request';
  }
  if (/\b(security\s+deposit|refundable\s+(deposit|fee|amount)|caution\s+deposit|laptop\s+deposit)\b/i.test(text)) {
    return 'Security deposit / refundable fee';
  }
  if (/\b(registration|training|enrollment|enrolment|onboarding|certification|processing)\s+(fee|fees|charge|charges|payment)\b/i.test(text)) {
    return 'Registration or training fee';
  }
  return 'None mentioned';
}

function detectUrgency(text: string): OpportunityInput['offerUrgency'] {
  if (/\b(accept\s+(immediately|today|tonight|now)|within\s+(24|12|6|4)\s+hours|offer\s+expires?\s+(today|tonight|in\s+24\s+hours)|respond\s+urgently)\b/i.test(text)) {
    return 'Same-day pressure (< 24 hours)';
  }
  if (/\b(days?\s+to\s+review|business\s+days?|respond\s+by|accept\s+by)\b/i.test(text)) {
    return 'Standard timeline';
  }
  return 'Not specified';
}

export function extractOfferDetails(
  rawText: string,
  _kind: OpportunityKind
): ExtractedOfferDetails {
  const text = rawText.replace(/\r\n/g, '\n').trim();
  const lines = text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  const domains = extractDomains(text);
  const contactChannel = detectContactChannel(text, domains);
  const recruiterDomain = domains[0] ?? '';

  const companyName = extractCompanyName(text, lines, domains);
  const candidateName = extractCandidateName(text);
  const jobRole = extractJobRole(text);
  const compensation = extractCompensation(text);
  const joiningDate = extractJoiningDate(text);
  const companyAddress = extractAddress(text);
  const termsAndConditions = extractTermsSummary(text);

  // Recruiter details remain privacy-safe (domain only, never full email or phone number)
  const recruiterParts: string[] = [];
  if (domains.length > 0) {
    const label = domains.every((d) => FREE_WEBMAIL_DOMAINS.has(d))
      ? 'Free webmail domain'
      : 'Domain';
    recruiterParts.push(`${label}: ${domains.slice(0, 2).join(', ')}`);
  }
  if (contactChannel === 'Messaging App (WhatsApp/Telegram)') {
    recruiterParts.push('Consumer messaging app mentioned');
  }
  const recruiterDetails =
    recruiterParts.length > 0 ? recruiterParts.join(' · ').slice(0, 180) : null;

  const fieldMap: Array<[string, string | null]> = [
    ['Company Name', companyName],
    ['Candidate Name', candidateName],
    ['Job Role', jobRole],
    ['Salary / Stipend', compensation],
    ['Joining Date', joiningDate],
    ['Recruiter Details', recruiterDetails],
    ['Company Address', companyAddress],
    ['Terms & Conditions', termsAndConditions],
  ];

  const missingFields = fieldMap
    .filter(([, value]) => !value)
    .map(([label]) => label);

  return {
    companyName,
    candidateName,
    jobRole,
    compensation,
    joiningDate,
    recruiterDetails,
    recruiterDomain,
    companyAddress,
    termsAndConditions,
    workMode: detectWorkMode(text),
    contactChannel,
    interviewProcess: detectInterviewProcess(text),
    paymentMentioned: detectPaymentMentioned(text),
    offerUrgency: detectUrgency(text),
    missingFields,
  };
}

export function formatExtractedOfferSummary(details: ExtractedOfferDetails): string {
  return SUMMARY_LABELS.map(({ key, label }) => {
    const value = details[key];
    return `${label}: ${value ? redactSensitiveInline(value) : NOT_FOUND}`;
  })
    .join('\n')
    .slice(0, 3900);
}

/**
 * Parses the 8-line structured offer summary stored in direct-upload reports
 * so ReportView can render extracted and missing details cleanly even when
 * reopened from Analysis History.
 */
export function parseStoredOfferDetails(
  offerSummary: string
): ParsedOfferDetailRow[] | null {
  if (!offerSummary.includes('Company Name:') || !offerSummary.includes('Terms & Conditions:')) {
    return null;
  }

  const lineMap = new Map<string, string>();
  for (const rawLine of offerSummary.split('\n')) {
    const idx = rawLine.indexOf(':');
    if (idx <= 0) continue;
    const label = rawLine.slice(0, idx).trim();
    const value = rawLine.slice(idx + 1).trim();
    if (label && value) {
      lineMap.set(label, value);
    }
  }

  const rows: ParsedOfferDetailRow[] = SUMMARY_LABELS.map(({ label }) => {
    const value = lineMap.get(label) ?? NOT_FOUND;
    return {
      label,
      value,
      missing: value === NOT_FOUND,
    };
  });

  return rows.length > 0 ? rows : null;
}
