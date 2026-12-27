import { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  FileSearch,
  FileText,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  AnalysisReport,
  AuthenticityLikelihood,
  CautionLevel,
} from '../types';
import { getLevelLabel } from '../lib/analyzer';
import {
  getAuthenticityLabel,
  getConfidenceLabel,
} from '../lib/authenticityAnalyzer';
import { parseStoredOfferDetails } from '../lib/offerDetailsExtractor';
import { downloadReportPdf } from '../lib/pdfReportExporter';
import { AI_WRITING_NOTICE } from '../lib/aiWritingIndicator';
import { RiskAssessmentDisclaimer } from './RiskAssessmentDisclaimer';

interface ReportViewProps {
  report: AnalysisReport;
  backLabel?: string;
  onBack: () => void;
  onRunAnother: () => void;
  onDelete?: (id: string) => Promise<void> | void;
  deleting?: boolean;
}

function getTierStyles(level: CautionLevel) {
  if (level === 'high_caution') {
    return {
      text: 'text-[#9B1C1C]',
      bar: 'bg-[#DC2626]',
      surface: 'bg-[#FEF2F2] border-[#F5C7C7]',
      icon: AlertTriangle,
    };
  }
  if (level === 'needs_review') {
    return {
      text: 'text-[#9A5B0A]',
      bar: 'bg-[#D97706]',
      surface: 'bg-[#FFF8EB] border-[#F0D9AD]',
      icon: Eye,
    };
  }
  return {
    text: 'text-[#0F766E]',
    bar: 'bg-[#0D9488]',
    surface: 'bg-[#ECFDF8] border-[#B8E6DA]',
    icon: CheckCircle2,
  };
}

function getAuthenticityStyles(level: AuthenticityLikelihood) {
  if (level === 'elevated') {
    return {
      text: 'text-[#9B1C1C]',
      surface: 'bg-[#FEF2F2] border-[#F5C7C7]',
    };
  }
  if (level === 'mixed' || level === 'inconclusive') {
    return {
      text: 'text-[#9A5B0A]',
      surface: 'bg-[#FFF8EB] border-[#F0D9AD]',
    };
  }
  return {
    text: 'text-[#0F766E]',
    surface: 'bg-[#ECFDF8] border-[#B8E6DA]',
  };
}

export function ReportView({
  report,
  backLabel = 'Back',
  onBack,
  onRunAnother,
  onDelete,
  deleting = false,
}: ReportViewProps) {
  const [checkedItems, setCheckedItems] = useState<Record<number, boolean>>({});
  const [copied, setCopied] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const tier = getTierStyles(report.overallLevel);
  const TierIcon = tier.icon;
  const riskLabel = getLevelLabel(report.overallLevel);
  const isDocFinding = (id: string) => id.startsWith('pdf-') || id.startsWith('doc-');
  const formFindings = report.findings.filter((f) => !isDocFinding(f.id));
  const documentFindings = report.findings.filter((f) => isDocFinding(f.id));
  const extractedRows = parseStoredOfferDetails(report.input.offerSummary);
  const ai = report.aiAssessment;
  const authResult = report.authenticityAssessment;
  const aiWriting = report.aiWritingIndicator;
  const isPdfReport = report.fileFormat === 'pdf';

  const toggleItem = (idx: number) => {
    setCheckedItems((prev) => ({ ...prev, [idx]: !prev[idx] }));
  };

  const handleCopySummary = async () => {
    const lines = [
      `SCAMERN Risk Assessment (${report.id})`,
      `Opportunity: ${report.input.companyName} — ${report.input.roleTitle}`,
      `Estimated Risk Indicator: ${report.riskPercentage}% (${riskLabel})`,
      '',
      report.overallSummary,
      ...(extractedRows
        ? [
            '',
            'Extracted Offer Details:',
            ...extractedRows.map((row) => `- ${row.label}: ${row.value}`),
          ]
        : []),
      '',
      'Detected Signals:',
      ...formFindings.map(
        (f) => `- [${getLevelLabel(f.level)}] ${f.title}`
      ),
      ...(documentFindings.length > 0
        ? [
            '',
            'Offer Letter Document Findings:',
            ...documentFindings.map(
              (f) => `- [${getLevelLabel(f.level)}] ${f.title}`
            ),
          ]
        : []),
      ...(ai
        ? [
            '',
            `Gemini AI Analysis: ${
              ai.status === 'available' && ai.fraudLikelihoodScore !== null
                ? `${ai.fraudLikelihoodScore}% fraud likelihood (${ai.predictionLabel})`
                : `${ai.predictionLabel} — rule-based fallback active`
            }`,
          ]
        : []),
      ...(authResult
        ? [
            '',
            `Document Authenticity: ${getAuthenticityLabel(authResult.likelihoodLevel)} (${getConfidenceLabel(authResult.confidence)})`,
            authResult.summary,
          ]
        : []),
      ...(isPdfReport && aiWriting
        ? [
            '',
            `AI-Writing Indicator: ${aiWriting.label}`,
            ...(aiWriting.explanation ? [aiWriting.explanation] : []),
            aiWriting.notice,
          ]
        : []),
      '',
      report.disclaimer,
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handleDownloadPdf = async () => {
    setPdfError(null);
    setDownloadingPdf(true);
    try {
      await downloadReportPdf(report);
    } catch {
      setPdfError('Could not generate the PDF right now. Please try again.');
    } finally {
      setDownloadingPdf(false);
    }
  };

  const completedCount = Object.values(checkedItems).filter(Boolean).length;

  return (
    <div className="scamern-card overflow-hidden animate-fade-in">
      <div className="px-6 sm:px-8 py-4 border-b border-[#FFFFFF]/75 flex flex-wrap items-center justify-between gap-4 bg-[#EAF2FF]/65 backdrop-blur-md">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#254778] hover:text-[#172B4D] transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          {backLabel}
        </button>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={downloadingPdf}
            onClick={() => void handleDownloadPdf()}
            className="scamern-btn-secondary py-2 px-3.5 text-xs disabled:opacity-60"
          >
            <Download className="w-3.5 h-3.5 text-[#4169A8]" />
            {downloadingPdf ? 'Generating...' : 'Download PDF'}
          </button>

          <button
            type="button"
            onClick={handleCopySummary}
            className="scamern-btn-secondary py-2 px-3.5 text-xs"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-[#0F766E]" />
                Copied
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                Copy Summary
              </>
            )}
          </button>

          {onDelete && (
            <button
              type="button"
              disabled={deleting}
              onClick={() => setConfirmDelete((prev) => !prev)}
              className="scamern-btn-danger py-2 px-3.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete
            </button>
          )}

          <button
            type="button"
            onClick={onRunAnother}
            className="scamern-btn-primary py-2 px-4 text-xs"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Check Another
          </button>
        </div>
      </div>

      {pdfError && (
        <div
          role="alert"
          className="px-6 sm:px-8 py-3 border-b border-[#F5C7C7] bg-[#FEF2F2] text-xs sm:text-sm text-[#9B1C1C] flex items-center gap-2"
        >
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{pdfError}</span>
        </div>
      )}

      {onDelete && confirmDelete && (
        <div
          role="alertdialog"
          aria-label="Confirm report deletion"
          className="px-6 sm:px-8 py-3.5 border-b border-[#F5C7C7] bg-[#FEF2F2] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <p className="text-xs sm:text-sm text-[#9B1C1C]">
            Permanently delete this report for{' '}
            <span className="font-semibold">{report.input.companyName}</span>?
            This action cannot be undone.
          </p>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={deleting}
              onClick={() => setConfirmDelete(false)}
              className="scamern-btn-secondary py-1.5 px-3 text-xs"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={() => onDelete(report.id)}
              className="inline-flex items-center gap-1.5 py-1.5 px-3.5 text-xs font-semibold text-[#FFFFFF] bg-[#9B1C1C] hover:bg-[#7F1D1D] rounded-lg transition-colors cursor-pointer disabled:opacity-60"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {deleting ? 'Deleting...' : 'Confirm Delete'}
            </button>
          </div>
        </div>
      )}

      <div className="p-6 sm:p-10 space-y-10 bg-[#FFFFFF]/40 backdrop-blur-sm">
        <div>
          <p className="text-xs text-[#5A6B86] font-mono tabular-nums mb-2">
            {report.id} ·{' '}
            {report.input.kind === 'internship' ? 'Internship' : 'Job Offer'} ·{' '}
            {report.createdAt}
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-[#172B4D] tracking-tight">
            {report.input.companyName}
          </h2>
          <p className="mt-1 text-sm sm:text-base text-[#4A5D7A]">
            {report.input.roleTitle}
            {report.input.compensation ? ` · ${report.input.compensation}` : ''}
          </p>
          {report.fileName && (
            <p className="mt-2 text-xs text-[#4169A8] inline-flex items-center gap-1.5 break-all">
              <FileText className="w-3.5 h-3.5 shrink-0" />
              <span>
                {report.fileName}
                {report.fileFormat ? ` · ${report.fileFormat.toUpperCase()}` : ''}
                {typeof report.fileSize === 'number' && report.fileSize > 0
                  ? ` · ${
                      report.fileSize >= 1024 * 1024
                        ? `${(report.fileSize / (1024 * 1024)).toFixed(1)} MB`
                        : `${Math.max(1, Math.round(report.fileSize / 1024))} KB`
                    }`
                  : ''}
              </span>
            </p>
          )}
        </div>

        {/* SECTION A: Fraud Risk Assessment */}
        <section aria-labelledby="section-fraud-risk" className="space-y-6">
          <div className="flex items-center gap-2.5 border-b border-[#D6E3F8] pb-3">
            <span className="w-8 h-8 rounded-lg bg-[#EAF2FF] border border-[#D6E3F8] flex items-center justify-center text-[#254778]">
              <ShieldCheck className="w-4.5 h-4.5" />
            </span>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#4169A8]">
                Section A
              </p>
              <h3
                id="section-fraud-risk"
                className="font-display text-lg sm:text-xl font-bold text-[#172B4D]"
              >
                Fraud Risk Assessment
              </h3>
            </div>
          </div>

          <div className={`p-6 sm:p-8 rounded-2xl border ${tier.surface}`}>
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-5">
              <div>
                <p className="text-xs font-semibold text-[#4A5D7A] mb-1">
                  {ai?.status === 'available'
                    ? 'Combined Risk Indicator (Rule-Based + Gemini AI)'
                    : 'Estimated Risk Indicator (Rule-Based)'}
                </p>
                <div className="flex items-baseline gap-3">
                  <span
                    className={`font-display text-5xl sm:text-6xl font-extrabold tracking-tight tabular-nums ${tier.text}`}
                  >
                    {report.riskPercentage}%
                  </span>
                  <span
                    className={`inline-flex items-center gap-1.5 text-base font-bold ${tier.text}`}
                  >
                    <TierIcon className="w-5 h-5" />
                    {riskLabel}
                  </span>
                </div>
              </div>

              <div className="text-xs text-[#4A5D7A] sm:text-right">
                <div>0–30% Lower Risk</div>
                <div>31–60% Needs Caution</div>
                <div>61–100% High Risk</div>
              </div>
            </div>

            <div
              role="progressbar"
              aria-valuenow={report.riskPercentage}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`Estimated risk indicator ${report.riskPercentage}%`}
              className="w-full h-3 bg-[#FFFFFF] rounded-full overflow-hidden border border-[#D6E3F8]"
            >
              <div
                className={`h-full rounded-full transition-all duration-500 ${tier.bar}`}
                style={{ width: `${report.riskPercentage}%` }}
              />
            </div>

            <div className="flex justify-between text-[11px] font-mono text-[#5A6B86] mt-1.5 tabular-nums">
              <span>0%</span>
              <span>30%</span>
              <span>60%</span>
              <span>100%</span>
            </div>

            <p className="mt-5 text-sm leading-relaxed text-[#172B4D]">
              {report.overallSummary}
            </p>
          </div>

          <RiskAssessmentDisclaimer />

          <p className="text-xs leading-relaxed text-[#5A6B86] px-1">
            Potential warning signs are not proof of fraud. A lower-risk
            estimate does not guarantee authenticity, and a higher-risk estimate
            does not automatically mean an opportunity is fraudulent—consider
            independently verifying important details before proceeding.
          </p>

          {/* Gemini AI Analysis Card */}
          <div className="scamern-glass-subtle rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Sparkles className="w-5 h-5 text-[#4169A8] shrink-0" />
                <div>
                  <h4 className="font-display text-base font-bold text-[#172B4D]">
                    Gemini AI Analysis
                  </h4>
                  <p className="text-xs text-[#5A6B86]">
                    {ai?.status === 'available'
                      ? `Model: ${ai.model} · ${getConfidenceLabel(ai.confidence)}`
                      : 'Server-side Gemini AI fraud and context evaluation'}
                  </p>
                </div>
              </div>

              <span
                className={`inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-semibold border ${
                  ai?.status === 'available'
                    ? 'bg-[#EAF2FF] border-[#D6E3F8] text-[#254778]'
                    : 'bg-[#FFF8EB] border-[#F0D9AD] text-[#9A5B0A]'
                }`}
              >
                {ai?.status === 'available'
                  ? 'Gemini AI Connected'
                  : 'Gemini AI Unavailable — Rule-Based Active'}
              </span>
            </div>

            {ai?.status === 'available' && ai.fraudLikelihoodScore !== null ? (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="rounded-xl border border-[#D6E3F8] bg-[#F5F8FF] p-3.5">
                  <p className="text-[11px] font-semibold text-[#5A6B86] mb-1">
                    AI Fraud Likelihood
                  </p>
                  <p className="font-display text-2xl font-extrabold text-[#172B4D] tabular-nums">
                    {ai.fraudLikelihoodScore}%
                  </p>
                  <p className="text-xs text-[#4A5D7A]">{ai.predictionLabel}</p>
                </div>
                <div className="rounded-xl border border-[#D6E3F8] bg-[#F5F8FF] p-3.5">
                  <p className="text-[11px] font-semibold text-[#5A6B86] mb-1">
                    Rule-Based Score
                  </p>
                  <p className="font-display text-2xl font-extrabold text-[#172B4D] tabular-nums">
                    {ai.ruleBasedScore}%
                  </p>
                  <p className="text-xs text-[#4A5D7A]">Deterministic checks</p>
                </div>
                <div className="rounded-xl border border-[#D6E3F8] bg-[#EAF2FF] p-3.5">
                  <p className="text-[11px] font-semibold text-[#254778] mb-1">
                    Combined Score
                  </p>
                  <p className="font-display text-2xl font-extrabold text-[#254778] tabular-nums">
                    {ai.combinedScore}%
                  </p>
                  <p className="text-xs text-[#254778]">{riskLabel}</p>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-[#F0D9AD] bg-[#FFF8EB] px-4 py-3 text-xs sm:text-sm text-[#9A5B0A] leading-relaxed">
                {ai?.note ??
                  'This saved report was generated using deterministic rule-based checks only (no Gemini AI assessment was attached).'}
              </div>
            )}

            {ai?.status === 'available' && (
              <>
                <p className="text-sm text-[#172B4D] leading-relaxed">{ai.summary}</p>
                <p className="text-xs text-[#4A5D7A] leading-relaxed">{ai.note}</p>
                {ai.keyWarningSigns.length > 0 && (
                  <div>
                    <p className="text-xs font-semibold text-[#172B4D] mb-2">
                      Key AI-Detected Warning Signs
                    </p>
                    <ul className="space-y-1.5 text-xs text-[#4A5D7A] list-disc pl-5">
                      {ai.keyWarningSigns.map((sign, idx) => (
                        <li key={idx}>{sign}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </>
            )}
          </div>
        </section>

        {/* Extracted Offer Details (Direct Upload Reports) */}
        {extractedRows && (
          <div>
            <h3 className="font-display text-lg font-bold text-[#172B4D] mb-1.5 flex items-center gap-2">
              <FileText className="w-5 h-5 text-[#4169A8]" />
              Extracted Offer Details
            </h3>
            <p className="text-xs text-[#5A6B86] mb-4">
              Automatically parsed from your uploaded document. Any missing details are noted directly below—email usernames and phone numbers are redacted for privacy.
            </p>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {extractedRows.map((row) => (
                <div
                  key={row.label}
                  className={`rounded-xl border px-4 py-3 ${
                    row.missing
                      ? 'bg-[#FFF8EB] border-[#F0D9AD]'
                      : 'bg-[#FFFFFF] border-[#D6E3F8]'
                  }`}
                >
                  <dt className="text-[11px] font-semibold text-[#5A6B86] mb-1">
                    {row.label}
                  </dt>
                  <dd
                    className={`text-sm font-medium leading-snug break-words ${
                      row.missing ? 'text-[#9A5B0A]' : 'text-[#172B4D]'
                    }`}
                  >
                    {row.value}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        )}

        {/* Offer Letter Document Findings */}
        {documentFindings.length > 0 && (
          <div>
            <h3 className="font-display text-lg font-bold text-[#172B4D] mb-1.5 flex items-center gap-2">
              <FileText className="w-5 h-5 text-[#4169A8]" />
              Offer Letter Document Findings
            </h3>
            <p className="text-xs text-[#5A6B86] mb-4">
              Based on text extracted locally from your uploaded file. The original document was not stored.
            </p>
            <div className="scamern-glass-subtle rounded-2xl px-5 sm:px-6 divide-y divide-[#D6E3F8]/70">
              {documentFindings.map((finding) => {
                const fTier = getTierStyles(finding.level);
                const FIcon = fTier.icon;
                return (
                  <div
                    key={finding.id}
                    className="py-5 grid grid-cols-1 md:grid-cols-12 gap-3 items-start"
                  >
                    <div className="md:col-span-4">
                      <div className="text-xs text-[#5A6B86] mb-1">
                        {finding.category}
                      </div>
                      <span
                        className={`inline-flex items-center gap-1.5 text-xs font-semibold ${fTier.text}`}
                      >
                        <FIcon className="w-3.5 h-3.5 shrink-0" />
                        {getLevelLabel(finding.level)}
                      </span>
                    </div>
                    <div className="md:col-span-8 space-y-1.5">
                      <h4 className="font-display text-base font-semibold text-[#172B4D]">
                        {finding.title}
                      </h4>
                      <p className="text-sm leading-relaxed text-[#4A5D7A]">
                        {finding.observation}
                      </p>
                      <p className="text-xs leading-relaxed text-[#254778]">
                        <span className="font-semibold">What to check:</span>{' '}
                        {finding.recommendedAction}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Detected Signals */}
        <div>
          <h3 className="font-display text-lg font-bold text-[#172B4D] mb-4">
            Detected Signals
          </h3>
          <div className="divide-y divide-[#D6E3F8] border-y border-[#D6E3F8]">
            {formFindings.map((finding) => {
              const fTier = getTierStyles(finding.level);
              const FIcon = fTier.icon;
              return (
                <div
                  key={finding.id}
                  className="py-5 grid grid-cols-1 md:grid-cols-12 gap-3 items-start"
                >
                  <div className="md:col-span-4">
                    <div className="text-xs text-[#5A6B86] mb-1">
                      {finding.category}
                    </div>
                    <span
                      className={`inline-flex items-center gap-1.5 text-xs font-semibold ${fTier.text}`}
                    >
                      <FIcon className="w-3.5 h-3.5 shrink-0" />
                      {getLevelLabel(finding.level)}
                    </span>
                  </div>
                  <div className="md:col-span-8 space-y-1.5">
                    <h4 className="font-display text-base font-semibold text-[#172B4D]">
                      {finding.title}
                    </h4>
                    <p className="text-sm leading-relaxed text-[#4A5D7A]">
                      {finding.observation}
                    </p>
                    <p className="text-xs leading-relaxed text-[#254778]">
                      <span className="font-semibold">What to check:</span>{' '}
                      {finding.recommendedAction}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* SECTION B: Document Authenticity Assessment */}
        {authResult && (
          <section aria-labelledby="section-doc-authenticity" className="space-y-5">
            <div className="flex items-center gap-2.5 border-b border-[#D6E3F8] pb-3">
              <span className="w-8 h-8 rounded-lg bg-[#EAF2FF] border border-[#D6E3F8] flex items-center justify-center text-[#254778]">
                <FileSearch className="w-4.5 h-4.5" />
              </span>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#4169A8]">
                  Section B
                </p>
                <h3
                  id="section-doc-authenticity"
                  className="font-display text-lg sm:text-xl font-bold text-[#172B4D]"
                >
                  Document Authenticity Assessment
                </h3>
              </div>
            </div>

            {(() => {
              const authStyle = getAuthenticityStyles(authResult.likelihoodLevel);
              return (
                <div className={`rounded-2xl border p-5 sm:p-6 space-y-3 ${authStyle.surface}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-[11px] font-semibold text-[#5A6B86] mb-0.5">
                        AI-Generated Content Likelihood
                      </p>
                      <p className={`font-display text-xl font-extrabold ${authStyle.text}`}>
                        {getAuthenticityLabel(authResult.likelihoodLevel)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs font-semibold text-[#172B4D]">
                        {getConfidenceLabel(authResult.confidence)}
                      </p>
                      <p className="text-[11px] text-[#5A6B86] font-mono tabular-nums">
                        {authResult.wordCount} words ·{' '}
                        {authResult.source === 'gemini_ai'
                          ? 'Gemini AI analysis'
                          : 'Local analysis'}
                      </p>
                    </div>
                  </div>
                  <p className="text-sm leading-relaxed text-[#172B4D]">
                    {authResult.summary}
                  </p>
                  <p className="text-xs leading-relaxed text-[#5A6B86]">
                    {authResult.disclaimer}
                  </p>
                </div>
              );
            })()}

            <RiskAssessmentDisclaimer />

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="scamern-glass-subtle rounded-xl p-4 space-y-2">
                <h4 className="font-display text-sm font-bold text-[#172B4D]">
                  AI-Like Writing Indicators
                </h4>
                <ul className="space-y-1.5 text-xs text-[#4A5D7A] leading-relaxed list-disc pl-4">
                  {authResult.aiIndicators.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </div>

              <div className="scamern-glass-subtle rounded-xl p-4 space-y-2">
                <h4 className="font-display text-sm font-bold text-[#172B4D]">
                  Human-Written Indicators
                </h4>
                <ul className="space-y-1.5 text-xs text-[#4A5D7A] leading-relaxed list-disc pl-4">
                  {authResult.humanIndicators.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </div>

              <div className="scamern-glass-subtle rounded-xl p-4 space-y-2">
                <h4 className="font-display text-sm font-bold text-[#172B4D]">
                  Document Consistency Findings
                </h4>
                <ul className="space-y-1.5 text-xs text-[#4A5D7A] leading-relaxed list-disc pl-4">
                  {authResult.consistencyFindings.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </div>

              <div className="scamern-glass-subtle rounded-xl p-4 space-y-2">
                <h4 className="font-display text-sm font-bold text-[#172B4D]">
                  Document Metadata Observations
                </h4>
                <ul className="space-y-1.5 text-xs text-[#4A5D7A] leading-relaxed list-disc pl-4">
                  {authResult.metadataObservations.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </div>
            </div>

            {authResult.supportingEvidence.length > 0 && (
              <div className="rounded-xl border border-[#D6E3F8] bg-[#EAF2FF]/60 p-4 space-y-2">
                <h4 className="font-display text-sm font-bold text-[#254778]">
                  Supporting Evidence
                </h4>
                <ul className="space-y-1 text-xs text-[#172B4D] leading-relaxed list-disc pl-4">
                  {authResult.supportingEvidence.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        )}

        {/* Separate Experimental Feature: AI-Writing Indicator (PDF Offer Letters Only) */}
        {isPdfReport && (
          <section aria-labelledby="section-ai-writing-indicator" className="space-y-4">
            <div className="flex items-center gap-2.5 border-b border-[#D6E3F8] pb-3">
              <span className="w-8 h-8 rounded-lg bg-[#EAF2FF] border border-[#D6E3F8] flex items-center justify-center text-[#254778]">
                <FileText className="w-4.5 h-4.5" />
              </span>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#4169A8]">
                  Experimental · Informational Only
                </p>
                <h3
                  id="section-ai-writing-indicator"
                  className="font-display text-lg sm:text-xl font-bold text-[#172B4D]"
                >
                  AI-Writing Indicator
                </h3>
              </div>
            </div>

            {(() => {
              const badgeStyles =
                aiWriting?.category === 'high'
                  ? 'bg-[#FEF2F2] border-[#F5C7C7] text-[#9B1C1C]'
                  : aiWriting?.category === 'moderate'
                  ? 'bg-[#FFF8EB] border-[#F0D9AD] text-[#9A5B0A]'
                  : aiWriting?.category === 'low'
                  ? 'bg-[#ECFDF8] border-[#B8E6DA] text-[#0F766E]'
                  : 'bg-[#F5F8FF] border-[#D6E3F8] text-[#254778]';

              return (
                <div className="scamern-glass-subtle rounded-2xl p-5 sm:p-6 space-y-4">
                  {aiWriting ? (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <p className="text-xs font-semibold text-[#4A5D7A]">
                          Estimated AI-Writing Pattern Category
                        </p>
                        <span
                          className={`inline-flex items-center px-3 py-1 rounded-lg border text-xs sm:text-sm font-bold ${badgeStyles}`}
                        >
                          {aiWriting.label}
                        </span>
                      </div>

                      {aiWriting.explanation && (
                        <p className="text-sm leading-relaxed text-[#172B4D]">
                          {aiWriting.explanation}
                        </p>
                      )}
                    </>
                  ) : (
                    <p className="text-sm leading-relaxed text-[#4A5D7A]">
                      This PDF report was loaded without cached extracted-text
                      results. Because SCAMERN does not store uploaded PDF
                      files for privacy, the experimental AI-Writing Indicator
                      is generated when a PDF is uploaded and analysed.
                    </p>
                  )}

                  <div
                    role="note"
                    aria-label="AI-writing indicator notice"
                    className="rounded-xl border border-[#AFC6E9] bg-[#EAF2FF]/80 px-4 py-3 text-xs sm:text-[13px] leading-relaxed text-[#254778]"
                  >
                    {AI_WRITING_NOTICE}
                  </div>
                </div>
              );
            })()}
          </section>
        )}

        {/* SECTION C: Final Assessment */}
        <section aria-labelledby="section-final-assessment" className="space-y-5">
          <div className="flex items-center gap-2.5 border-b border-[#D6E3F8] pb-3">
            <span className="w-8 h-8 rounded-lg bg-[#EAF2FF] border border-[#D6E3F8] flex items-center justify-center text-[#254778]">
              <CheckCircle2 className="w-4.5 h-4.5" />
            </span>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#4169A8]">
                Section C
              </p>
              <h3
                id="section-final-assessment"
                className="font-display text-lg sm:text-xl font-bold text-[#172B4D]"
              >
                Final Assessment & Verification Steps
              </h3>
            </div>
          </div>

          <div className="scamern-glass-subtle rounded-2xl p-5 sm:p-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-[#172B4D]">
                Combined Findings Summary
              </p>
              <span className={`text-xs font-bold ${tier.text}`}>
                {report.riskPercentage}% · {riskLabel}
              </span>
            </div>
            <p className="text-sm leading-relaxed text-[#4A5D7A]">
              {report.overallSummary}
            </p>
            <p className="text-xs leading-relaxed text-[#5A6B86]">
              {report.disclaimer}
            </p>
          </div>

          <div>
            <div className="flex items-baseline justify-between gap-4 mb-4">
              <h4 className="font-display text-base font-bold text-[#172B4D]">
                Recommended Verification Steps
              </h4>
              <span className="text-xs font-mono text-[#5A6B86] tabular-nums">
                {completedCount}/{report.verificationChecklist.length} done
              </span>
            </div>
            <ul className="space-y-3">
              {report.verificationChecklist.map((step, idx) => {
                const checked = Boolean(checkedItems[idx]);
                return (
                  <li key={idx}>
                    <label className="flex items-start gap-3 cursor-pointer group">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleItem(idx)}
                        className="mt-0.5 w-4 h-4 rounded border-[#B7CAE8] text-[#4169A8] accent-[#4169A8] cursor-pointer"
                      />
                      <span
                        className={`text-sm leading-relaxed transition-colors ${
                          checked
                            ? 'text-[#7A8BA6] line-through'
                            : 'text-[#172B4D] group-hover:text-[#254778]'
                        }`}
                      >
                        {step}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </div>
        </section>
      </div>
    </div>
  );
}
