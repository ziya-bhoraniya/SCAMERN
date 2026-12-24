import { ArrowRight, Eye, Lock, ShieldCheck } from 'lucide-react';
import { ASSETS } from '../lib/assets';
import { PageRoute } from '../types';
import { SafeImage } from './SafeImage';

interface AboutPageProps {
  onNavigate: (route: PageRoute) => void;
}

const PRINCIPLES = [
  {
    icon: Eye,
    title: 'Clear Risk Indicators',
    body: 'SCAMERN presents an estimated 0–100% risk indicator with plain labels—Lower Risk, Needs Caution, or High Risk—rather than claiming any employer is verified or fraudulent without evidence.',
  },
  {
    icon: Lock,
    title: 'Privacy First',
    body: 'Your account keeps every analysis strictly private. No other user can access or delete reports saved under your profile.',
  },
  {
    icon: ShieldCheck,
    title: 'Built for Applicants',
    body: 'Designed for students, freshers, and job seekers who want a calm, fast way to spot warning signs before applying or accepting.',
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
                SCAMERN helps students, freshers, and job seekers review
                internships and job offers systematically before sharing their
                time, trust, or funds.
              </p>
            </div>

            <div className="lg:col-span-6 animate-fade-in">
              <div className="scamern-3d-frame overflow-hidden p-2.5">
                <div className="aspect-[16/10] w-full rounded-2xl overflow-hidden bg-[#EAF2FF]">
                  <SafeImage
                    src={ASSETS.aboutSecurity}
                    alt="3D interlocking frosted glass cubes surrounding a light navy padlock"
                    fallbackLabel="SCAMERN Security Concept"
                    className="w-full h-full object-cover"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="max-w-6xl mx-auto px-5 sm:px-8 py-20">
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
              Ready to review an offer?
            </h2>
            <p className="mt-2 text-sm text-[#4A5D7A]">
              Start with either the Internship Checker or Job Offer Checker.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('internship-checker')}
              className="scamern-btn-primary"
            >
              Internship Checker
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('job-checker')}
              className="scamern-btn-primary"
            >
              Job Offer Checker
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
