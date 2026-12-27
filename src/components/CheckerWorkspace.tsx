import { FormEvent, useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import { AlertTriangle, CheckCircle2, FileText, PenLine } from 'lucide-react';
import { AnalysisReport, OpportunityInput, OpportunityKind } from '../types';
import { analyzeDirectOfferLetter, analyzeOpportunity } from '../lib/analyzer';
import { deleteUserAnalysis, saveUserAnalysis } from '../lib/analysesService';
import { auth, FirestoreOperationError } from '../lib/firebase';
import {
  DocumentExtractionResult,
  getSourcePlatformForFormat,
  isImageDocumentType,
} from '../lib/documentExtractor';
import { enrichReportWithGeminiAI } from '../lib/aiApiClient';
import {
  analyzePdfAiWritingIndicator,
  removeAiWritingIndicatorCache,
  saveAiWritingIndicatorCache,
} from '../lib/aiWritingIndicator';
import { OfferLetterUpload } from './OfferLetterUpload';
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
  const [mode, setMode] = useState<'upload' | 'manual'>('upload');
  const [formData, setFormData] = useState<OpportunityInput>(() => emptyInput(kind));
  const [uploadedDoc, setUploadedDoc] = useState<DocumentExtractionResult | null>(null);
  const [isExtractingDoc, setIsExtractingDoc] = useState(false);
  const [currentReport, setCurrentReport] = useState<AnalysisReport | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const revokeDocPreview = (doc: DocumentExtractionResult | null) => {
    if (doc?.imagePreviewUrl && typeof URL !== 'undefined') {
      try {
        URL.revokeObjectURL(doc.imagePreviewUrl);
      } catch {
        // Ignore cleanup errors
      }
    }
  };

  useEffect(() => {
    setFormData(emptyInput(kind));
    setUploadedDoc((prev) => {
      revokeDocPreview(prev);
      return null;
    });
    setIsExtractingDoc(false);
    setCurrentReport(null);
    setErrorMessage(null);
  }, [kind]);

  const handleReset = () => {
    setFormData(emptyInput(kind));
    revokeDocPreview(uploadedDoc);
    setUploadedDoc(null);
    setIsExtractingDoc(false);
    setCurrentReport(null);
    setErrorMessage(null);
  };

  const handleDeleteCurrent = async (id: string) => {
    setIsDeleting(true);
    setErrorMessage(null);
    try {
      await deleteUserAnalysis(id);
      removeAiWritingIndicatorCache(user.uid, id);
      onReportDeleted(id);
      handleReset();
    } catch {
      setErrorMessage('Could not delete this report. Please try again.');
    } finally {
      setIsDeleting(false);
    }
  };

  const handleAnalysisError = (error: unknown) => {
    if (error instanceof FirestoreOperationError) {
      switch (error.code) {
        case 'resource-exhausted':
          setErrorMessage(
            'Daily database quota has been reached. Quota resets at midnight Pacific time.'
          );
          break;
        case 'unauthenticated':
          setErrorMessage(
            'Your sign-in session expired. Please sign out, sign back in, and try again.'
          );
          break;
        case 'permission-denied':
          setErrorMessage(
            error.diagnosticSummary
              ? `Permission was denied when saving this report. Please sign out, sign back in, and try again. (${error.diagnosticSummary})`
              : 'Permission was denied when saving this report. Please sign out, sign back in, and try again.'
          );
          break;
        case 'unavailable':
        case 'deadline-exceeded':
          setErrorMessage(
            'Could not reach the database right now. Please verify your internet connection and try again.'
          );
          break;
        default:
          setErrorMessage(
            'Could not save your analysis right now. Please verify your connection and try again.'
          );
      }
    } else {
      setErrorMessage(
        'Could not save your analysis right now. Please verify your connection and try again.'
      );
    }
  };

  const handleDirectAnalyze = async () => {
    if (!uploadedDoc) {
      setErrorMessage('Please upload an offer letter document or image first.');
      return;
    }

    setErrorMessage(null);
    setIsAnalyzing(true);

    try {
      const fileMeta = {
        fileName: uploadedDoc.fileName,
        fileFormat: uploadedDoc.fileType,
        fileSize: uploadedDoc.fileSize,
      };
      const isImg = isImageDocumentType(uploadedDoc.fileType);
      const baseReport = isImg
        ? analyzeOpportunity(
            {
              ...emptyInput(kind),
              companyName: 'Organization not stated',
              roleTitle: 'Role not stated',
              sourcePlatform: getSourcePlatformForFormat(uploadedDoc.fileType),
              offerSummary:
                'Uploaded offer letter image queued for Gemini AI multimodal text extraction and risk review.',
            },
            user.uid,
            undefined,
            fileMeta
          )
        : analyzeDirectOfferLetter(
            uploadedDoc.extractedText,
            kind,
            user.uid,
            uploadedDoc.fileType,
            fileMeta
          );
      const report = await enrichReportWithGeminiAI({
        baseReport,
        docResult: uploadedDoc,
        isDirectUpload: true,
      });
      const savedReport = await saveUserAnalysis(report);
      if (auth.currentUser?.uid !== user.uid) return;
      const reportWithIndicator =
        uploadedDoc.fileType === 'pdf'
          ? (() => {
              const indicator = analyzePdfAiWritingIndicator(
                uploadedDoc.extractedText
              );
              saveAiWritingIndicatorCache(user.uid, savedReport.id, indicator);
              return { ...savedReport, aiWritingIndicator: indicator };
            })()
          : savedReport;
      onReportSaved(reportWithIndicator);
      setCurrentReport(reportWithIndicator);
    } catch (error) {
      if (auth.currentUser?.uid !== user.uid) return;
      handleAnalysisError(error);
    } finally {
      setIsAnalyzing(false);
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
      const fileMeta = uploadedDoc
        ? {
            fileName: uploadedDoc.fileName,
            fileFormat: uploadedDoc.fileType,
            fileSize: uploadedDoc.fileSize,
          }
        : undefined;
      const baseReport = analyzeOpportunity(
        { ...formData, kind },
        user.uid,
        uploadedDoc && !uploadedDoc.isImage ? uploadedDoc.extractedText : undefined,
        fileMeta
      );
      const report = await enrichReportWithGeminiAI({
        baseReport,
        docResult: uploadedDoc,
        isDirectUpload: false,
      });
      const savedReport = await saveUserAnalysis(report);
      if (auth.currentUser?.uid !== user.uid) return;
      const reportWithIndicator =
        uploadedDoc?.fileType === 'pdf'
          ? (() => {
              const indicator = analyzePdfAiWritingIndicator(
                uploadedDoc.extractedText
              );
              saveAiWritingIndicatorCache(user.uid, savedReport.id, indicator);
              return { ...savedReport, aiWritingIndicator: indicator };
            })()
          : savedReport;
      onReportSaved(reportWithIndicator);
      setCurrentReport(reportWithIndicator);
    } catch (error) {
      if (auth.currentUser?.uid !== user.uid) return;
      handleAnalysisError(error);
    } finally {
      setIsAnalyzing(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] py-12 lg:py-16">
      <div className="max-w-3xl mx-auto px-5 sm:px-8 space-y-8">
        <div className="text-center max-w-xl mx-auto">
          <p className="text-sm font-semibold text-[#4169A8] mb-2">
            {kind === 'internship'
              ? 'Internship Opportunity Checker'
              : 'Job Opportunity Checker'}
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-[#172B4D] tracking-tight">
            {kind === 'internship'
              ? 'Review internship details'
              : 'Review job offer details'}
          </h1>
          <p className="mt-3 text-sm sm:text-base text-[#4A5D7A] leading-relaxed">
            {mode === 'upload'
              ? 'Upload your offer letter document (PDF, DOC, DOCX, TXT, RTF) or screenshot (JPG, PNG, WEBP) to review submitted details for potential warning signs.'
              : 'Enter the available details of your opportunity below, with an optional offer letter document or image upload.'}
          </p>
        </div>

        {isAnalyzing ? (
          <div
            aria-live="polite"
            className="scamern-card p-12 text-center space-y-4"
          >
            <div className="w-10 h-10 border-3 border-[#D6E3F8] border-t-[#254778] rounded-full animate-spin mx-auto" />
            <p className="font-display text-base font-semibold text-[#172B4D]">
              {uploadedDoc?.isImage
                ? 'Reading image with Gemini AI and saving report...'
                : 'Analysing and saving to your private history...'}
            </p>
          </div>
        ) : currentReport ? (
          <div className="space-y-4">
            <div
              role="status"
              className="p-3.5 rounded-2xl bg-[#ECFDF8]/85 backdrop-blur-md border border-[#B8E6DA] text-sm text-[#0F766E] flex items-center gap-2.5 shadow-sm"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Automatically saved to your private Analysis History.</span>
            </div>
            {errorMessage && (
              <div
                role="alert"
                className="p-3.5 rounded-2xl bg-[#FEF2F2]/90 backdrop-blur-md border border-[#F5C7C7] text-sm text-[#9B1C1C] flex items-start gap-2.5"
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
          <div className="space-y-5 animate-fade-in">
            <div className="flex justify-center">
              <div
                role="tablist"
                aria-label="Analysis mode"
                className="scamern-segment inline-flex items-center gap-1 p-1 rounded-2xl"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'upload'}
                  onClick={() => {
                    setMode('upload');
                    setErrorMessage(null);
                  }}
                  className={`inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold rounded-xl transition-all cursor-pointer whitespace-nowrap ${
                    mode === 'upload'
                      ? 'bg-gradient-to-b from-[#4B74B5] to-[#254778] text-[#FFFFFF] shadow-[0_6px_14px_-6px_rgba(37,71,120,0.6),inset_0_1px_0_rgba(255,255,255,0.28)]'
                      : 'text-[#4A5D7A] hover:text-[#172B4D]'
                  }`}
                >
                  <FileText className="w-4 h-4" />
                  Upload Offer Letter
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'manual'}
                  onClick={() => {
                    setMode('manual');
                    setErrorMessage(null);
                  }}
                  className={`inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold rounded-xl transition-all cursor-pointer whitespace-nowrap ${
                    mode === 'manual'
                      ? 'bg-gradient-to-b from-[#4B74B5] to-[#254778] text-[#FFFFFF] shadow-[0_6px_14px_-6px_rgba(37,71,120,0.6),inset_0_1px_0_rgba(255,255,255,0.28)]'
                      : 'text-[#4A5D7A] hover:text-[#172B4D]'
                  }`}
                >
                  <PenLine className="w-4 h-4" />
                  Enter Details Manually
                </button>
              </div>
            </div>

            {mode === 'upload' ? (
              <div className="scamern-card p-6 sm:p-8 space-y-6">
                {errorMessage && (
                  <div
                    role="alert"
                    className="p-3.5 rounded-xl bg-[#FEF2F2] border border-[#F5C7C7] text-sm text-[#9B1C1C] flex items-start gap-2.5"
                  >
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{errorMessage}</span>
                  </div>
                )}

                <OfferLetterUpload
                  value={uploadedDoc}
                  onChange={(doc) => {
                    setUploadedDoc(doc);
                    setErrorMessage(null);
                  }}
                  onExtractingChange={setIsExtractingDoc}
                  disabled={isAnalyzing}
                />

                <div className="pt-4 border-t border-[#D6E3F8] flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs text-[#5A6B86]">
                    Missing details in the document are noted automatically in the report.
                  </p>
                  <div className="flex items-center gap-3 ml-auto">
                    {uploadedDoc && (
                      <button
                        type="button"
                        onClick={handleReset}
                        className="scamern-btn-secondary"
                      >
                        Clear
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={!uploadedDoc || isExtractingDoc || isAnalyzing}
                      onClick={() => void handleDirectAnalyze()}
                      className="scamern-btn-primary disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                      {isExtractingDoc ? 'Reading Document...' : 'Analyse Offer Letter'}
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="scamern-card overflow-hidden">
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

                  <OfferLetterUpload
                    value={uploadedDoc}
                    onChange={setUploadedDoc}
                    onExtractingChange={setIsExtractingDoc}
                    disabled={isAnalyzing}
                    optional
                    description="attach your PDF, DOC, DOCX, TXT, RTF, or offer-letter image to combine findings with the details entered below."
                  />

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
                <button
                  type="submit"
                  disabled={isExtractingDoc}
                  className="scamern-btn-primary disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {isExtractingDoc ? 'Reading Document...' : 'Analyze Opportunity'}
                </button>
              </div>
            </form>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
