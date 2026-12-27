import {
  ArrowRight,
  ClipboardCheck,
  FileText,
  ScanSearch,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { ASSETS } from '../lib/assets';
import { PageRoute } from '../types';
import { SafeImage } from './SafeImage';

interface HomePageProps {
  onNavigate: (route: PageRoute) => void;
}

const STEPS = [
  {
    number: '01',
    icon: Send,
    title: 'Submit Opportunity Details',
    description:
      'Enter the available information about your job or internship opportunity.',
  },
  {
    number: '02',
    icon: ScanSearch,
    title: 'Analyse Submitted Information',
    description:
      'SCAMERN examines the submitted details for potential warning signs using AI-assisted analysis and rule-based checks.',
  },
  {
    number: '03',
    icon: ShieldCheck,
    title: 'Review Estimated Risk',
    description:
      'Receive an estimated risk indicator and a clear explanation of the identified concerns.',
  },
  {
    number: '04',
    icon: ClipboardCheck,
    title: 'Make an Informed Decision',
    description:
      'Review the recommendations and independently verify important details before proceeding.',
  },
] as const;

export function HomePage({ onNavigate }: HomePageProps) {
  const scrollToHowItWorks = () => {
    const el = document.getElementById('how-it-works');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <div>
      {/* 1. Liquid-Glass Hero Section */}
      <section className="scamern-hero-surface border-b border-[#FFFFFF]/70">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 py-16 lg:py-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-14 items-center">
            <div className="lg:col-span-6 animate-fade-in">
              <p className="text-sm font-semibold text-[#4169A8] mb-3.5">
                Verify Before You Apply.
              </p>

              <h1
                className="font-display font-extrabold text-[#172B4D] tracking-tight leading-[1.08] text-balance"
                style={{ fontSize: 'clamp(2.15rem, 4.1vw, 3.35rem)' }}
              >
                Not Sure How Much to Trust a Job or Internship Opportunity?
              </h1>

              <p className="mt-6 text-base sm:text-lg leading-relaxed text-[#4A5D7A] max-w-lg">
                Review the details of your job or internship opportunity and
                understand its potential risk indicators before deciding whether
                to trust it.
              </p>

              <div className="mt-9 flex flex-wrap items-center gap-3.5">
                <button
                  type="button"
                  onClick={() => onNavigate('internship-checker')}
                  className="scamern-btn-primary"
                >
                  Check an Opportunity
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={scrollToHowItWorks}
                  className="scamern-btn-secondary"
                >
                  How It Works
                </button>
              </div>
            </div>

            <div className="lg:col-span-6 animate-fade-in">
              <div className="scamern-3d-frame overflow-hidden p-2.5 animate-float-gentle">
                <div className="aspect-[16/10] w-full rounded-2xl overflow-hidden bg-[#EAF2FF]">
                  <SafeImage
                    src={ASSETS.heroShield}
                    alt="3D translucent blue and white risk assessment shield"
                    fallbackLabel="SCAMERN Risk Assessment"
                    className="w-full h-full object-cover"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Two Matching 3D Service Cards */}
      <section className="max-w-6xl mx-auto px-5 sm:px-8 py-20 lg:py-24">
        <div className="max-w-2xl mb-12">
          <p className="text-sm font-semibold text-[#4169A8] mb-2">Checkers</p>
          <h2 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-[#172B4D] text-balance">
            Choose What You Want to Review
          </h2>
          <p className="mt-3 text-base text-[#4A5D7A] leading-relaxed">
            Review specific details of internship opportunities and full-time
            job offers to identify potential warning signs.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          <article className="scamern-card scamern-card-interactive overflow-hidden flex flex-col">
            <div className="aspect-[4/3] w-full overflow-hidden bg-[#EAF2FF]/70 border-b border-[#FFFFFF]/80">
              <SafeImage
                src={ASSETS.internshipMagnifier}
                alt="3D magnifying glass inspecting an internship opportunity document card"
                fallbackLabel="Internship Opportunity Checker"
                className="w-full h-full object-cover transition-transform duration-300 hover:scale-[1.03]"
              />
            </div>
            <div className="p-7 sm:p-8 flex flex-col flex-1">
              <h3 className="font-display text-2xl font-bold text-[#172B4D] tracking-tight">
                Internship Opportunity Checker
              </h3>
              <p className="mt-3 text-sm sm:text-base text-[#4A5D7A] leading-relaxed flex-1">
                Review stipend terms, training or registration fees, recruiter
                communication details, and offer deadlines to identify potential
                warning signs in an internship opportunity.
              </p>
              <div className="mt-7">
                <button
                  type="button"
                  onClick={() => onNavigate('internship-checker')}
                  className="scamern-btn-primary"
                >
                  Review Internship Details
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </article>

          <article className="scamern-card scamern-card-interactive overflow-hidden flex flex-col">
            <div className="aspect-[4/3] w-full overflow-hidden bg-[#EAF2FF]/70 border-b border-[#FFFFFF]/80">
              <SafeImage
                src={ASSETS.jobDocument}
                alt="3D layered job opportunity document folder with a navy shield icon"
                fallbackLabel="Job Opportunity Checker"
                className="w-full h-full object-cover transition-transform duration-300 hover:scale-[1.03]"
              />
            </div>
            <div className="p-7 sm:p-8 flex flex-col flex-1">
              <h3 className="font-display text-2xl font-bold text-[#172B4D] tracking-tight">
                Job Opportunity Checker
              </h3>
              <p className="mt-3 text-sm sm:text-base text-[#4A5D7A] leading-relaxed flex-1">
                Evaluate interview details, equipment purchase requests,
                communication channels, payment requests, and acceptance
                deadlines to identify potential warning signs in a job
                opportunity.
              </p>
              <div className="mt-7">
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
          </article>
        </div>
      </section>

      {/* 3. How It Works on Translucent Blue Glass Band */}
      <section
        id="how-it-works"
        className="bg-[#EAF2FF]/45 backdrop-blur-md border-y border-[#FFFFFF]/75 shadow-[inset_0_1px_0_rgba(65,105,168,0.08)] scroll-mt-16"
      >
        <div className="max-w-6xl mx-auto px-5 sm:px-8 py-20 lg:py-24">
          <div className="max-w-xl mb-14">
            <p className="text-sm font-semibold text-[#4169A8] mb-2">
              How It Works
            </p>
            <h2 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-[#172B4D]">
              Understand the Risk in Four Steps
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 lg:gap-7">
            {STEPS.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.number}
                  className="scamern-card p-6 flex flex-col"
                >
                  <div className="flex items-center justify-between gap-3 mb-5">
                    <span className="w-11 h-11 rounded-xl bg-gradient-to-br from-[#FFFFFF]/90 to-[#EAF2FF]/80 border border-[#FFFFFF]/90 flex items-center justify-center text-[#254778] shadow-[0_0_0_1px_rgba(65,105,168,0.14),0_6px_14px_-6px_rgba(37,71,120,0.28)] shrink-0">
                      <Icon className="w-5 h-5" />
                    </span>
                    <span className="font-mono text-xs font-semibold text-[#4169A8] tabular-nums">
                      {item.number}
                    </span>
                  </div>
                  <h3 className="font-display text-lg font-bold text-[#172B4D] tracking-tight">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#4A5D7A]">
                    {item.description}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 4. Closing CTA Strip */}
      <section className="max-w-6xl mx-auto px-5 sm:px-8 py-20 lg:py-24">
        <div className="scamern-card p-8 sm:p-12 flex flex-col md:flex-row md:items-center justify-between gap-8">
          <div className="flex items-start gap-4 max-w-xl">
            <span className="w-12 h-12 rounded-xl bg-gradient-to-br from-[#4B74B5] to-[#254778] flex items-center justify-center text-[#FFFFFF] shadow-[0_6px_16px_-6px_rgba(65,105,168,0.5)] shrink-0">
              <FileText className="w-6 h-6" />
            </span>
            <div>
              <h2 className="font-display text-2xl font-bold text-[#172B4D] tracking-tight">
                Have an Opportunity You Want to Review?
              </h2>
              <p className="mt-2 text-sm sm:text-base text-[#4A5D7A] leading-relaxed">
                Analyse its details, identify potential warning signs, and make
                a more informed decision.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('internship-checker')}
            className="scamern-btn-primary self-start md:self-auto"
          >
            Check an Opportunity
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </section>
    </div>
  );
}
