export type PageRoute =
  | 'home'
  | 'internship-checker'
  | 'job-checker'
  | 'history'
  | 'about'
  | 'auth';

export type ProtectedRoute = 'internship-checker' | 'job-checker' | 'history';

export type OpportunityKind = 'internship' | 'job';

export type CautionLevel = 'low_concern' | 'needs_review' | 'high_caution';

export type SupportedDocumentType =
  | 'pdf'
  | 'doc'
  | 'docx'
  | 'txt'
  | 'rtf'
  | 'jpg'
  | 'jpeg'
  | 'png'
  | 'webp';

export type ImageDocumentType = 'jpg' | 'jpeg' | 'png' | 'webp';

export interface SignalFinding {
  id: string;
  category:
    | 'Company Signals'
    | 'Recruiter Channel'
    | 'Offer Letter Terms'
    | 'Payment & Fees';
  title: string;
  level: CautionLevel;
  observation: string;
  recommendedAction: string;
}

export interface OpportunityInput {
  kind: OpportunityKind;
  companyName: string;
  roleTitle: string;
  compensation: string;
  workMode: 'Remote' | 'Hybrid' | 'On-site' | 'Not specified';
  recruiterDomain: string;
  contactChannel:
    | 'Corporate Email'
    | 'Free Webmail (e.g., Gmail/Yahoo)'
    | 'Messaging App (WhatsApp/Telegram)'
    | 'Job Portal Message'
    | 'Not provided';
  interviewProcess:
    | 'Multiple Structured Rounds'
    | 'Single Video/Phone Call'
    | 'Text/Chat Only'
    | 'No Interview Held'
    | 'Not yet scheduled';
  paymentMentioned:
    | 'None mentioned'
    | 'Registration or training fee'
    | 'Security deposit / refundable fee'
    | 'Equipment / software purchase request';
  offerUrgency: 'Standard timeline' | 'Same-day pressure (< 24 hours)' | 'Not specified';
  sourcePlatform: string;
  offerSummary: string;
}

export interface DocumentMetadata {
  author?: string;
  creator?: string;
  producer?: string;
  title?: string;
  subject?: string;
  creationDate?: string;
  modDate?: string;
  pdfVersion?: string;
  pageCount?: number;
}

export interface AiAssessment {
  status: 'available' | 'unavailable';
  model: string;
  fraudLikelihoodScore: number | null;
  ruleBasedScore: number;
  combinedScore: number;
  predictionLabel: string;
  summary: string;
  keyWarningSigns: string[];
  verificationSteps: string[];
  confidence: 'low' | 'moderate' | 'high' | 'insufficient_data';
  note: string;
}

export type AuthenticityLikelihood =
  | 'lower'
  | 'mixed'
  | 'elevated'
  | 'inconclusive';

export type AuthenticityConfidence =
  | 'low'
  | 'moderate'
  | 'high'
  | 'insufficient_data';

export interface AuthenticityAssessment {
  likelihoodLevel: AuthenticityLikelihood;
  confidence: AuthenticityConfidence;
  wordCount: number;
  summary: string;
  aiIndicators: string[];
  humanIndicators: string[];
  metadataObservations: string[];
  consistencyFindings: string[];
  supportingEvidence: string[];
  disclaimer: string;
  source: 'gemini_ai' | 'local_fallback';
}

export type AiWritingCategory =
  | 'low'
  | 'moderate'
  | 'high'
  | 'insufficient_text';

export interface AiWritingIndicatorResult {
  category: AiWritingCategory;
  label: 'Low' | 'Moderate' | 'High' | 'Insufficient Text for Assessment';
  explanation: string | null;
  notice: string;
}

export interface AnalysisReport {
  id: string;
  ownerId: string;
  createdAt: string;
  createdAtMs: number;
  input: OpportunityInput;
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
  /** Client-only experimental indicator for PDF offer letters (not written to Firestore). */
  aiWritingIndicator?: AiWritingIndicatorResult;
}
