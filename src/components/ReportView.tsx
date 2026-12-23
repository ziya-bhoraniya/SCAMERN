import { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { AnalysisReport, CautionLevel } from '../types';
import { getLevelLabel } from '../lib/analyzer';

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
  const [confirmDelete, setConfirmDelete] = useState(false);

  const tier = getTierStyles(report.overallLevel);
  const TierIcon = tier.icon;
  const riskLabel = getLevelLabel(report.overallLevel);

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
      '',
      'Detected Signals:',
      ...report.findings.map(
        (f) => `- [${getLevelLabel(f.level)}] ${f.title}`
      ),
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

  const completedCount = Object.values(checkedItems).filter(Boolean).length;

  return (
    <div className="scamern-card overflow-hidden animate-fade-in">
      <div className="px-6 sm:px-8 py-4 border-b border-[#D6E3F8] flex flex-wrap items-center justify-between gap-4 bg-[#EAF2FF]">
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

          {onDelete && !confirmDelete && (
            <button
              type="button"
              disabled={deleting}
              onClick={() => setConfirmDelete(true)}
              className="scamern-btn-secondary py-2 px-3.5 text-xs text-[#9B1C1C] border-[#F5C7C7] hover:bg-[#FEF2F2]"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete
            </button>
          )}

          {onDelete && confirmDelete && (
            <div className="inline-flex items-center gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => onDelete(report.id)}
                className="inline-flex items-center gap-1.5 py-2 px-3.5 text-xs font-semibold text-[#FFFFFF] bg-[#9B1C1C] hover:bg-[#7F1D1D] rounded-lg transition-colors cursor-pointer disabled:opacity-60"
              >
                {deleting ? 'Deleting...' : 'Confirm Delete'}
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => setConfirmDelete(false)}
                className="scamern-btn-secondary py-2 px-3 text-xs"
              >
                Cancel
              </button>
            </div>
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

      <div className="p-6 sm:p-10 space-y-10 bg-[#F5F8FF]">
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
        </div>

        {/* Estimated Risk Percentage */}
        <div className={`p-6 sm:p-8 rounded-2xl border ${tier.surface}`}>
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-5">
            <div>
              <p className="text-xs font-semibold text-[#4A5D7A] mb-1">
                Estimated Risk Indicator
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
          <p className="mt-3 text-xs leading-relaxed text-[#5A6B86]">
            {report.disclaimer}
          </p>
        </div>

        {/* Detected Signals */}
        <div>
          <h3 className="font-display text-lg font-bold text-[#172B4D] mb-4">
            Detected Signals
          </h3>
          <div className="divide-y divide-[#D6E3F8] border-y border-[#D6E3F8]">
            {report.findings.map((finding) => {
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
                  <div className="md:col-span-8">
                    <h4 className="font-display text-base font-semibold text-[#172B4D]">
                      {finding.title}
                    </h4>
                    <p className="mt-1 text-sm leading-relaxed text-[#4A5D7A]">
                      {finding.observation}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Recommended Verification Steps */}
        <div>
          <div className="flex items-baseline justify-between gap-4 mb-4">
            <h3 className="font-display text-lg font-bold text-[#172B4D]">
              Recommended Verification Steps
            </h3>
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
      </div>
    </div>
  );
}
