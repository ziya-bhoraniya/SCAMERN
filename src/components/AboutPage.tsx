import { ArrowRight, Eye, Info, Lock, ShieldCheck } from 'lucide-react';
import { ASSETS } from '../lib/assets';
import { PageRoute } from '../types';
import { SafeImage } from './SafeImage';

interface AboutPageProps {
  onNavigate: (route: PageRoute) => void;
}

const PRINCIPLES = [
  {
    icon: Eye,
    title: 'Estimated Risk Indicators',
    body: 'SCAMERN presents an estimated 0–100% risk indicator with plain labels—Lower Risk, Needs Caution, or High Risk—based solely on the details you submit. Warning signs are not proof of fraud, and a lower-risk result does not guarantee authenticity.',
  },
  {
    icon: Lock,
    title: 'Privacy First',
    body: 'Your account keeps every saved report strictly private under owner-only access. Uploaded documents are not permanently stored, and no other user can view or delete reports saved under your profile.',
  },
  {
    icon: ShieldCheck,
    title: 'Built for Informed Decisions',
    body: 'Designed for students, freshers, and job seekers who want a calm, structured way to review internship and job details before deciding what to independently verify or whether to proceed.',
  },
] as const;

export function AboutPage({ onNavigate }: AboutPageProps) {
  return (
    <div>
      <section className="scamern-hero-surface border-b border-[#FFFFFF]/70">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 py-16 lg:py-22">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            <div className="lg:col-span-6 animate-fade-in">
              <p className="text-sm font-semibold text-[#4169A8] mb-3">
                About SCAMERN
              </p>
              <h1
                className="font-display font-extrabold text-[#172B4D] tracking-tight leading-[1.08] text-balance"
                style={{ fontSize: 'clamp(2.1rem, 4vw, 3.2rem)' }}
              >
                Verify Before You Apply.
              </h1>
              <p className="mt-5 text-base sm:text-lg leading-relaxed text-[#4A5D7A]">
                SCAMERN is an AI-assisted opportunity risk assessment platform
                that helps students and job seekers review job and internship
                details for potential warning signs before deciding whether to
                proceed.
              </p>
              <p className="mt-4 text-sm sm:text-base leading-relaxed text-[#4A5D7A]">
                SCAMERN analyses only the information submitted by users. It
                does not independently verify employers, authenticate companies,
                or confirm whether an opportunity is genuine or fraudulent.
              </p>
            </div>

            <div className="lg:col-span-6 animate-fade-in">
              <div className="scamern-3d-frame overflow-hidden p-2.5">
                <div className="aspect-[16/10] w-full rounded-2xl overflow-hidden bg-[#EAF2FF]">
                  <SafeImage
                    src={ASSETS.aboutSecurity}
                    alt="3D interlocking frosted glass cubes surrounding a light navy padlock"
                    fallbackLabel="SCAMERN Privacy Concept"
                    className="w-full h-full object-cover"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="max-w-6xl mx-auto px-5 sm:px-8 pt-14">
        <aside
          role="note"
          aria-label="Scope of Assessment"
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
              <h2 className="font-display text-sm sm:text-base font-bold text-[#172B4D] tracking-tight">
                What SCAMERN Does — and Does Not Do
              </h2>
              <p className="text-sm sm:text-[15px] leading-relaxed text-[#254778]">
                SCAMERN reviews the details and offer-letter text you submit to
                highlight potential warning signs using AI-assisted analysis and
                rule-based checks. It does not independently verify employers,
                confirm company registrations, or guarantee legitimacy. Always
                verify important details independently before applying, signing,
                or sharing personal information.
              </p>
            </div>
          </div>
        </aside>
      </section>

      <section className="max-w-6xl mx-auto px-5 sm:px-8 py-14 pb-20">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {PRINCIPLES.map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.title} className="scamern-card p-7">
                <span className="w-11 h-11 rounded-xl bg-gradient-to-br from-[#FFFFFF]/90 to-[#EAF2FF]/80 border border-[#FFFFFF]/90 flex items-center justify-center text-[#254778] shadow-[0_0_0_1px_rgba(65,105,168,0.14),0_6px_14px_-6px_rgba(37,71,120,0.28)] mb-5">
                  <Icon className="w-5 h-5" />
                </span>
                <h2 className="font-display text-lg font-bold text-[#172B4D]">
                  {item.title}
                </h2>
                <p className="mt-2.5 text-sm leading-relaxed text-[#4A5D7A]">
                  {item.body}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      <section className="bg-[#EAF2FF]/45 backdrop-blur-md border-t border-[#FFFFFF]/75">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 py-16 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div>
            <h2 className="font-display text-2xl font-bold text-[#172B4D]">
              Have an Opportunity You Want to Review?
            </h2>
            <p className="mt-2 text-sm text-[#4A5D7A]">
              Choose either the Internship Opportunity Checker or Job
              Opportunity Checker to review submitted details.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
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
      </section>
    </div>
  );
}
