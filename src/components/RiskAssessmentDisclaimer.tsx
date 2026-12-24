import { Info } from 'lucide-react';

export function RiskAssessmentDisclaimer() {
  return (
    <aside
      role="note"
      aria-label="Important: About Risk Estimates"
      className="rounded-2xl border border-[#AFC6E9] bg-[#EAF2FF]/90 backdrop-blur-sm px-5 py-4 sm:px-6 sm:py-5 shadow-[0_4px_16px_rgba(37,71,120,0.08)]"
    >
      <div className="flex items-start gap-3.5 sm:gap-4">
        <span
          aria-hidden="true"
          className="mt-0.5 w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#254778] text-[#FFFFFF] flex items-center justify-center shrink-0 shadow-[0_2px_8px_rgba(23,43,77,0.18)]"
        >
          <Info className="w-5 h-5" />
        </span>
        <div className="min-w-0 space-y-1.5">
          <h4 className="font-display text-sm sm:text-base font-bold text-[#172B4D] tracking-tight">
            Important: About Risk Estimates
          </h4>
          <p className="text-sm sm:text-[15px] leading-relaxed text-[#254778]">
            Risk percentages are estimated indicators based only on the details submitted. They are not confirmed probabilities of fraud or verification of any employer.
          </p>
        </div>
      </div>
    </aside>
  );
}
