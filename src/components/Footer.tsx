import { ShieldCheck } from 'lucide-react';
import { PageRoute } from '../types';

interface FooterProps {
  onNavigate: (route: PageRoute) => void;
}

const LINKS: { route: PageRoute; label: string }[] = [
  { route: 'home', label: 'Home' },
  { route: 'internship-checker', label: 'Internship Checker' },
  { route: 'job-checker', label: 'Job Offer Checker' },
  { route: 'history', label: 'Analysis History' },
  { route: 'about', label: 'About' },
];

export function Footer({ onNavigate }: FooterProps) {
  return (
    <footer className="scamern-glass-footer text-[#4A5D7A]">
      <div className="max-w-6xl mx-auto px-5 sm:px-8 py-14">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-10 pb-10 border-b border-[#D6E3F8]/70">
          <div className="md:col-span-5">
            <button
              type="button"
              onClick={() => onNavigate('home')}
              className="inline-flex items-center gap-2.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4169A8] rounded-lg"
            >
              <span className="w-9 h-9 rounded-lg bg-gradient-to-br from-[#4B74B5] to-[#254778] flex items-center justify-center text-[#FFFFFF] shadow-[0_4px_12px_-3px_rgba(65,105,168,0.5)]">
                <ShieldCheck className="w-5 h-5" />
              </span>
              <span className="font-display text-2xl font-extrabold tracking-tight text-[#172B4D]">
                SCAMERN
              </span>
            </button>
            <p className="mt-3 text-sm font-semibold text-[#4169A8]">
              Verify Before You Apply.
            </p>
            <p className="mt-2.5 text-sm leading-relaxed text-[#4A5D7A] max-w-sm">
              An AI-powered job and internship opportunity risk assessment
              platform. SCAMERN analyses only submitted details and does not
              independently verify employers or companies.
            </p>
          </div>

          <div className="md:col-span-3">
            <h3 className="text-sm font-semibold text-[#172B4D] mb-4">Pages</h3>
            <ul className="space-y-2.5 text-sm">
              {LINKS.map((link) => (
                <li key={link.route}>
                  <button
                    type="button"
                    onClick={() => onNavigate(link.route)}
                    className="text-[#4A5D7A] hover:text-[#254778] transition-colors cursor-pointer"
                  >
                    {link.label}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div className="md:col-span-4">
            <h3 className="text-sm font-semibold text-[#172B4D] mb-4">
              Notice
            </h3>
            <p className="text-sm leading-relaxed text-[#4A5D7A]">
              Risk percentages are estimated indicators based only on the
              details submitted. They are not confirmed probabilities of fraud
              or verification of any employer.
            </p>
          </div>
        </div>

        <div className="pt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#5A6B86]">
          <p>© {new Date().getFullYear()} SCAMERN. Verify Before You Apply.</p>
          <p>Private Account Storage · Owner-Only Access</p>
        </div>
      </div>
    </footer>
  );
}
