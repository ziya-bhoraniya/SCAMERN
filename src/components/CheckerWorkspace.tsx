import { FormEvent, useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import { AlertTriangle } from 'lucide-react';
import { AnalysisReport, OpportunityInput, OpportunityKind } from '../types';
import { analyzeOpportunity } from '../lib/analyzer';
import { deleteUserAnalysis, saveUserAnalysis } from '../lib/analysesService';
import { ReportView } from './ReportView';

interface CheckerWorkspaceProps {
  kind: OpportunityKind;
  user: User;
  onReportSaved: (report: AnalysisReport) => void;
  onReportDeleted: (id: string) => void;
}

function emptyInput(kind: OpportunityKind): OpportunityInput {
  return {
    kind,
    companyName: '',
    roleTitle: '',
    compensation: '',
    workMode: 'Not specified',
    recruiterDomain: '',
    contactChannel: 'Not provided',
    interviewProcess: 'Not yet scheduled',
    paymentMentioned: 'None mentioned',
    offerUrgency: 'Not specified',
    sourcePlatform: '',
    offerSummary: '',
  };
}

export function CheckerWorkspace({
  kind,
  user,
  onReportSaved,
  onReportDeleted,
}: CheckerWorkspaceProps) {
  const [formData, setFormData] = useState<OpportunityInput>(() => emptyInput(kind));
  const [currentReport, setCurrentReport] = useState<AnalysisReport | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    setFormData(emptyInput(kind));
    setCurrentReport(null);
    setErrorMessage(null);
  }, [kind]);

  const handleReset = () => {
    setFormData(emptyInput(kind));
    setCurrentReport(null);
    setErrorMessage(null);
  };

  const handleDeleteCurrent = async (id: string) => {
    setIsDeleting(true);
    setErrorMessage(null);
    try {
      await deleteUserAnalysis(id);
      onReportDeleted(id);
      handleReset();
    } catch {
      setErrorMessage('Could not delete this report. Please try again.');
    } finally {
      setIsDeleting(false);
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!formData.companyName.trim() || !formData.roleTitle.trim()) {
      setErrorMessage('Please enter both an organization name and a role title.');
      return;
    }

    setErrorMessage(null);
    setIsAnalyzing(true);

    try {
      const report = analyzeOpportunity({ ...formData, kind }, user.uid);
      const savedReport = await saveUserAnalysis(report);
      onReportSaved(savedReport);
      setCurrentReport(savedReport);
    } catch {
      setErrorMessage(
        'Could not save your analysis right now. Please verify your connection and try again.'
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  return (
    <div className="bg-[#FFFFFF] min-h-[calc(100vh-4rem)] py-12 lg:py-16">
      <div className="max-w-3xl mx-auto px-5 sm:px-8 space-y-8">
        <div className="text-center max-w-xl mx-auto">
          <p className="text-sm font-semibold text-[#4169A8] mb-2">
            {kind === 'internship' ? 'Internship Checker' : 'Job Offer Checker'}
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-[#172B4D] tracking-tight">
            {kind === 'internship'
              ? 'Check an internship offer'
              : 'Check a job offer'}
          </h1>
          <p className="mt-3 text-sm sm:text-base text-[#4A5D7A] leading-relaxed">
            Enter your opportunity details below. Your analysis is saved to your
            private account history.
          </p>
        </div>

        {isAnalyzing ? (
          <div
            aria-live="polite"
            className="scamern-card p-12 text-center space-y-4"
          >
            <div className="w-10 h-10 border-3 border-[#D6E3F8] border-t-[#4169A8] rounded-full animate-spin mx-auto" />
            <p className="font-display text-base font-semibold text-[#172B4D]">
              Analysing and saving to your private history...
            </p>
          </div>
        ) : currentReport ? (
          <div className="space-y-4">
            {errorMessage && (
              <div
                role="alert"
                className="p-3.5 rounded-xl bg-[#FEF2F2] border border-[#F5C7C7] text-sm text-[#9B1C1C] flex items-start gap-2.5"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMessage}</span>
              </div>
            )}
            <ReportView
              report={currentReport}
              backLabel="Edit Details"
              onBack={() => setCurrentReport(null)}
              onRunAnother={handleReset}
              onDelete={handleDeleteCurrent}
              deleting={isDeleting}
            />
          </div>
        ) : (
          <div className="scamern-card overflow-hidden animate-fade-in">
            <form onSubmit={handleSubmit} className="p-6 sm:p-8 space-y-6">
              {errorMessage && (
                <div
                  role="alert"
                  className="p-3.5 rounded-xl bg-[#FEF2F2] border border-[#F5C7C7] text-sm text-[#9B1C1C] flex items-start gap-2.5"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorMessage}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div>
                  <label
                    htmlFor="companyName"
                    className="block text-xs font-semibold text-[#172B4D] mb-1.5"
                  >
                    Organization Name *
                  </label>
                  <input
                    id="companyName"
                    type="text"
                    maxLength={200}
                    required
                    value={formData.companyName}
                    onChange={(e) =>
                      setFormData((prev) => ({
                        ...prev,
                        companyName: e.target.value,
                      }))
                    }
                    className="scamern-input"
                  />
                </div>

                <div>
                  <label
                    htmlFor="roleTitle"
                    className="block text-xs font-semibold text-[#172B4D] mb-1.5"
                  >
                    {kind === 'internship' ? 'Internship Role *' : 'Job Title *'}
                  </label>
                  <input
                    id="roleTitle"
                    type="text"
                    maxLength={200}
                    required
                    value={formData.roleTitle}
                    onChange={(e) =>
                      setFormData((prev) => ({
                        ...prev,
                        roleTitle: e.target.value,
                      }))
                    }
                    className="scamern-input"
                  />
                </div>

                <div>
                  <label
                    htmlFor="compensation"
                    className="block text-xs font-semibold text-[#172B4D] mb-1.5"
                  >
                    {kind === 'internship' ? 'Stipend & Duration' : 'Compensation'}
                  </label>
                  <input
                    id="compensation"
                    type="text"
                    maxLength={200}
                    value={formData.compensation}
                    onChange={(e) =>
                      setFormData((prev) => ({
                        ...prev,
                        compensation: e.target.value,
                      }))
                    }
                    className="scamern-input"
                  />
                </div>

                <div>
                  <label
                    htmlFor="recruiterDomain"
                    className="block text-xs font-semibold text-[#172B4D] mb-1.5"
                  >
                    Recruiter Email Domain
                  </label>
                  <input
                    id="recruiterDomain"
                    type="text"
                    maxLength={200}
                    value={formData.recruiterDomain}
                    onChange={(e) =>
                      setFormData((prev) => ({
                        ...prev,
                        recruiterDomain: e.target.value,
                      }))
                    }
                    className="scamern-input font-mono"
                  />
                  <p className="mt-1 text-[11px] text-[#5A6B86]">
                    Domain only — any name before @ is removed before saving.
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="contactChannel"
                    className="block text-xs font-semibold text-[#172B4D] mb-1.5"
                  >
                    Contact Channel
                  </label>
                  <select
                    id="contactChannel"
                    value={formData.contactChannel}
                    onChange={(e) =>
                      setFormData((prev) => ({
                        ...prev,
                        contactChannel: e.target
                          .value as OpportunityInput['contactChannel'],
                      }))
                    }
                    className="scamern-input"
                  >
                    <option>Not provided</option>
                    <option>Corporate Email</option>
                    <option>Free Webmail (e.g., Gmail/Yahoo)</option>
                    <option>Messaging App (WhatsApp/Telegram)</option>
                    <option>Job Portal Message</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="interviewProcess"
                    className="block text-xs font-semibold text-[#172B4D] mb-1.5"
                  >
                    Interview Process
                  </label>
                  <select
                    id="interviewProcess"
                    value={formData.interviewProcess}
                    onChange={(e) =>
                      setFormData((prev) => ({
                        ...prev,
                        interviewProcess: e.target
                          .value as OpportunityInput['interviewProcess'],
                      }))
                    }
                    className="scamern-input"
                  >
                    <option>Not yet scheduled</option>
                    <option>Multiple Structured Rounds</option>
                    <option>Single Video/Phone Call</option>
                    <option>Text/Chat Only</option>
                    <option>No Interview Held</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="paymentMentioned"
                    className="block text-xs font-semibold text-[#172B4D] mb-1.5"
                  >
                    Any Payment Requested?
                  </label>
                  <select
                    id="paymentMentioned"
                    value={formData.paymentMentioned}
                    onChange={(e) =>
                      setFormData((prev) => ({
                        ...prev,
                        paymentMentioned: e.target
                          .value as OpportunityInput['paymentMentioned'],
                      }))
                    }
                    className="scamern-input"
                  >
                    <option>None mentioned</option>
                    <option>Registration or training fee</option>
                    <option>Security deposit / refundable fee</option>
                    <option>Equipment / software purchase request</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="offerUrgency"
                    className="block text-xs font-semibold text-[#172B4D] mb-1.5"
                  >
                    Decision Timeline
                  </label>
                  <select
                    id="offerUrgency"
                    value={formData.offerUrgency}
                    onChange={(e) =>
                      setFormData((prev) => ({
                        ...prev,
                        offerUrgency: e.target
                          .value as OpportunityInput['offerUrgency'],
                      }))
                    }
                    className="scamern-input"
                  >
                    <option>Not specified</option>
                    <option>Standard timeline</option>
                    <option>Same-day pressure (&lt; 24 hours)</option>
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="offerSummary"
                  className="block text-xs font-semibold text-[#172B4D] mb-1.5"
                >
                  Offer Summary
                </label>
                <textarea
                  id="offerSummary"
                  rows={4}
                  maxLength={4000}
                  value={formData.offerSummary}
                  onChange={(e) =>
                    setFormData((prev) => ({
                      ...prev,
                      offerSummary: e.target.value,
                    }))
                  }
                  className="scamern-input resize-y"
                />
              </div>

              <div className="pt-4 border-t border-[#D6E3F8] flex flex-wrap items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={handleReset}
                  className="scamern-btn-secondary"
                >
                  Reset
                </button>
                <button type="submit" className="scamern-btn-primary">
                  Analyze Opportunity
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
