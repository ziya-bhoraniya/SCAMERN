import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Download,
  Eye,
  Trash2,
} from 'lucide-react';
import { AnalysisReport, OpportunityKind, PageRoute } from '../types';
import { getLevelLabel } from '../lib/analyzer';
import { deleteUserAnalysis } from '../lib/analysesService';
import { auth } from '../lib/firebase';
import { downloadReportPdf } from '../lib/pdfReportExporter';
import {
  loadAiWritingIndicatorCache,
  removeAiWritingIndicatorCache,
} from '../lib/aiWritingIndicator';
import { ReportView } from './ReportView';

interface AnalysisHistoryPageProps {
  reports: AnalysisReport[];
  loading: boolean;
  error: string | null;
  onReportDeleted: (id: string) => void;
  onNavigate: (route: PageRoute) => void;
}

function isOfferLetterReport(report: AnalysisReport): boolean {
  return (
    Boolean(report.fileFormat) ||
    report.input.sourcePlatform.toLowerCase().includes('offer letter') ||
    report.findings.some((f) => f.id.startsWith('pdf-') || f.id.startsWith('doc-'))
  );
}

export function AnalysisHistoryPage({
  reports,
  loading,
  error,
  onReportDeleted,
  onNavigate,
}: AnalysisHistoryPageProps) {
  const [filter, setFilter] = useState<'all' | 'offer-letters' | OpportunityKind>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [deletedNotice, setDeletedNotice] = useState<string | null>(null);

  const selectedReport = useMemo(() => {
    const found = reports.find((r) => r.id === selectedId) ?? null;
    if (!found || found.fileFormat !== 'pdf' || found.aiWritingIndicator) {
      return found;
    }
    const cached = loadAiWritingIndicatorCache(found.ownerId, found.id);
    return cached ? { ...found, aiWritingIndicator: cached } : found;
  }, [reports, selectedId]);

  const filtered = useMemo(() => {
    if (filter === 'all') return reports;
    if (filter === 'offer-letters') return reports.filter(isOfferLetterReport);
    return reports.filter((r) => r.input.kind === filter);
  }, [reports, filter]);

  const handleDownload = async (report: AnalysisReport) => {
    setDownloadingId(report.id);
    setActionError(null);
    try {
      await downloadReportPdf(report);
    } catch {
      setActionError('Unable to generate the PDF right now. Please try again.');
    } finally {
      setDownloadingId(null);
    }
  };

  const handleDelete = async (id: string) => {
    const activeUid = auth.currentUser?.uid;
    setDeletingId(id);
    setActionError(null);
    setDeletedNotice(null);
    try {
      await deleteUserAnalysis(id);
      if (auth.currentUser?.uid !== activeUid) return;
      if (activeUid) {
        removeAiWritingIndicatorCache(activeUid, id);
      }
      onReportDeleted(id);
      setConfirmDeleteId(null);
      if (selectedId === id) setSelectedId(null);
      setDeletedNotice('Report permanently deleted from your history.');
    } catch {
      if (auth.currentUser?.uid !== activeUid) return;
      setActionError('Unable to delete this analysis. Please try again.');
    } finally {
      if (auth.currentUser?.uid === activeUid) {
        setDeletingId(null);
      }
    }
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] py-12 lg:py-16">
      <div className="max-w-4xl mx-auto px-5 sm:px-8 space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-[#4169A8] mb-2">
              Private Analysis History
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-[#172B4D] tracking-tight">
              Your reviewed opportunities
            </h1>
            <p className="mt-2 text-sm sm:text-base text-[#4A5D7A]">
              Only you can view or delete opportunity risk assessments saved to
              your account.
            </p>
          </div>

          {!selectedReport && reports.length > 0 && (
            <div className="scamern-segment inline-flex items-center gap-1 p-1 rounded-2xl self-start sm:self-auto">
              {(
                [
                  { value: 'all', label: 'All' },
                  { value: 'offer-letters', label: 'Offer Letters' },
                  { value: 'internship', label: 'Internships' },
                  { value: 'job', label: 'Job Offers' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.value}
                  type="button"
                  onClick={() => setFilter(tab.value)}
                  className={`px-3.5 py-1.5 text-xs font-semibold rounded-xl transition-all cursor-pointer whitespace-nowrap ${
                    filter === tab.value
                      ? 'bg-gradient-to-b from-[#4B74B5] to-[#254778] text-[#FFFFFF] shadow-sm'
                      : 'text-[#4A5D7A] hover:text-[#172B4D]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {(error || actionError) && (
          <div
            role="alert"
            className="p-4 rounded-xl bg-[#FEF2F2] border border-[#F5C7C7] text-sm text-[#9B1C1C] flex items-start gap-2.5"
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{actionError || error}</span>
          </div>
        )}

        {deletedNotice && !error && !actionError && (
          <div
            role="status"
            className="p-3.5 rounded-xl bg-[#ECFDF8] border border-[#B8E6DA] text-sm text-[#0F766E] flex items-center gap-2.5"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{deletedNotice}</span>
          </div>
        )}

        {loading ? (
          <div className="scamern-card p-12 text-center space-y-3">
            <div className="w-9 h-9 border-3 border-[#D6E3F8] border-t-[#4169A8] rounded-full animate-spin mx-auto" />
            <p className="text-sm text-[#4A5D7A]">
              Loading your private analysis history...
            </p>
          </div>
        ) : selectedReport ? (
          <ReportView
            report={selectedReport}
            backLabel="Back to History"
            onBack={() => setSelectedId(null)}
            onRunAnother={() =>
              onNavigate(
                selectedReport.input.kind === 'internship'
                  ? 'internship-checker'
                  : 'job-checker'
              )
            }
            onDelete={handleDelete}
            deleting={deletingId === selectedReport.id}
          />
        ) : reports.length === 0 ? (
          <div className="scamern-card p-12 text-center space-y-5">
            <p className="text-base font-medium text-[#172B4D]">
              No analysis yet. Your reviewed opportunities will appear here.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate('internship-checker')}
                className="scamern-btn-primary"
              >
                Review Internship Details
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('job-checker')}
                className="scamern-btn-primary"
              >
                Review Job Details
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        ) : filtered.length === 0 ? (
          <div className="scamern-card p-12 text-center space-y-4">
            <p className="text-sm text-[#4A5D7A]">
              No analyses in this category yet.
            </p>
            <button
              type="button"
              onClick={() => setFilter('all')}
              className="scamern-btn-secondary"
            >
              Show All
            </button>
          </div>
        ) : (
          <div className="space-y-4 animate-fade-in">
            {filtered.map((report) => {
              const isHigh = report.overallLevel === 'high_caution';
              const isReview = report.overallLevel === 'needs_review';
              const colorClass = isHigh
                ? 'text-[#9B1C1C]'
                : isReview
                ? 'text-[#9A5B0A]'
                : 'text-[#0F766E]';
              const barColor = isHigh
                ? 'bg-[#DC2626]'
                : isReview
                ? 'bg-[#D97706]'
                : 'bg-[#0D9488]';
              const isConfirming = confirmDeleteId === report.id;
              const isDeletingThis = deletingId === report.id;

              return (
                <article
                  key={report.id}
                  className="scamern-card scamern-card-interactive p-6 space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#5A6B86]">
                        <span className="font-mono tabular-nums">{report.id}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {report.input.kind === 'internship'
                            ? 'Internship'
                            : 'Job Offer'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{report.createdAt}</span>
                        {isOfferLetterReport(report) && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-medium text-[#4169A8]">
                              {report.fileFormat
                                ? `${report.fileFormat.toUpperCase()} Offer Letter`
                                : 'Offer Letter'}
                            </span>
                          </>
                        )}
                      </div>
                      <h2 className="font-display text-lg font-bold text-[#172B4D] truncate">
                        {report.input.companyName}
                      </h2>
                      <p className="text-sm text-[#4A5D7A] truncate">
                        {report.input.roleTitle}
                        {report.fileName ? ` · ${report.fileName}` : ''}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-4 shrink-0">
                      <div className="w-32">
                        <div className="flex items-baseline justify-between gap-2 mb-1">
                          <span
                            className={`font-display text-lg font-extrabold tabular-nums ${colorClass}`}
                          >
                            {report.riskPercentage}%
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 text-[11px] font-semibold ${colorClass}`}
                          >
                            {isHigh ? (
                              <AlertTriangle className="w-3 h-3" />
                            ) : isReview ? (
                              <Eye className="w-3 h-3" />
                            ) : (
                              <CheckCircle2 className="w-3 h-3" />
                            )}
                            {getLevelLabel(report.overallLevel)}
                          </span>
                        </div>
                        <div className="w-full h-1.5 bg-[#EAF2FF] border border-[#D6E3F8] rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${barColor}`}
                            style={{ width: `${report.riskPercentage}%` }}
                          />
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setDeletedNotice(null);
                            setConfirmDeleteId(null);
                            setSelectedId(report.id);
                          }}
                          className="scamern-btn-primary py-2 px-4 text-xs"
                        >
                          View Report
                        </button>

                        <button
                          type="button"
                          disabled={downloadingId === report.id}
                          aria-label={`Download PDF report for ${report.input.companyName}`}
                          title="Download PDF"
                          onClick={() => void handleDownload(report)}
                          className="p-2 rounded-lg text-[#4169A8] hover:text-[#254778] hover:bg-[#EAF2FF] transition-colors cursor-pointer disabled:opacity-50"
                        >
                          <Download className="w-4 h-4" />
                        </button>

                        <button
                          type="button"
                          disabled={isDeletingThis}
                          aria-label={`Delete report for ${report.input.companyName}`}
                          onClick={() => {
                            setDeletedNotice(null);
                            setConfirmDeleteId(
                              isConfirming ? null : report.id
                            );
                          }}
                          className={`p-2 rounded-lg transition-colors cursor-pointer disabled:opacity-60 ${
                            isConfirming
                              ? 'text-[#9B1C1C] bg-[#FEF2F2]'
                              : 'text-[#5A6B86] hover:text-[#9B1C1C] hover:bg-[#FEF2F2]'
                          }`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>

                  {isConfirming && (
                    <div
                      role="alertdialog"
                      aria-label="Confirm report deletion"
                      className="rounded-xl border border-[#F5C7C7] bg-[#FEF2F2] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <p className="text-xs sm:text-sm text-[#9B1C1C]">
                        Permanently delete this report for{' '}
                        <span className="font-semibold">
                          {report.input.companyName}
                        </span>
                        ? This action cannot be undone.
                      </p>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={isDeletingThis}
                          onClick={() => setConfirmDeleteId(null)}
                          className="scamern-btn-secondary py-1.5 px-3 text-xs"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={isDeletingThis}
                          onClick={() => void handleDelete(report.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#FFFFFF] bg-[#9B1C1C] hover:bg-[#7F1D1D] rounded-lg transition-colors cursor-pointer disabled:opacity-60"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          {isDeletingThis ? 'Deleting...' : 'Confirm Delete'}
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
