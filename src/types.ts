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
}
