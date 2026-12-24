import { useEffect, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  ChevronDown,
  History,
  LogOut,
  Menu,
  ShieldCheck,
  UserRound,
  X,
} from 'lucide-react';
import { PageRoute } from '../types';

interface NavbarProps {
  activeRoute: PageRoute;
  onNavigate: (route: PageRoute) => void;
  user: User | null;
  onLogout: () => void;
}

const NAV_ITEMS: { route: PageRoute; label: string }[] = [
  { route: 'home', label: 'Home' },
  { route: 'internship-checker', label: 'Internship Checker' },
  { route: 'job-checker', label: 'Job Offer Checker' },
  { route: 'history', label: 'Analysis History' },
  { route: 'about', label: 'About' },
];

export function Navbar({ activeRoute, onNavigate, user, onLogout }: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const profileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (event: MouseEvent) => {
      if (
        profileRef.current &&
        !profileRef.current.contains(event.target as Node)
      ) {
        setProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const handleSelect = (route: PageRoute) => {
    setMobileOpen(false);
    setProfileOpen(false);
    onNavigate(route);
  };

  return (
    <header className="sticky top-0 z-40 scamern-glass-nav">
      <div className="max-w-6xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: SCAMERN Logo */}
        <button
          type="button"
          onClick={() => handleSelect('home')}
          className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4169A8] rounded-lg"
        >
          <span className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#4B74B5] to-[#254778] flex items-center justify-center text-[#FFFFFF] shadow-[0_4px_10px_-3px_rgba(65,105,168,0.55)]">
            <ShieldCheck className="w-4.5 h-4.5" strokeWidth={2.2} />
          </span>
          <span className="font-display text-lg font-extrabold tracking-tight text-[#172B4D]">
            SCAMERN
          </span>
        </button>

        {/* Zone 2: Clean single-line navigation links */}
        <nav
          aria-label="Primary navigation"
          className="hidden lg:flex items-center gap-7"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeRoute === item.route;
            return (
              <button
                key={item.route}
                type="button"
                onClick={() => handleSelect(item.route)}
                className={`relative py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4169A8] rounded-sm ${
                  isActive
                    ? 'text-[#254778] font-semibold'
                    : 'text-[#4A5D7A] hover:text-[#172B4D]'
                }`}
                aria-current={isActive ? 'page' : undefined}
              >
                {item.label}
                <span
                  aria-hidden="true"
                  className={`block h-[2px] mt-0.5 rounded-full transition-all duration-150 bg-[#4169A8] ${
                    isActive
                      ? 'opacity-100 scale-x-100'
                      : 'opacity-0 scale-x-50'
                  }`}
                />
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Visible Profile / Logout / Login actions (never displays user email) */}
        <div className="hidden lg:flex items-center gap-2.5 shrink-0">
          {user ? (
            <>
              <div ref={profileRef} className="relative">
                <button
                  type="button"
                  onClick={() => setProfileOpen((prev) => !prev)}
                  aria-expanded={profileOpen}
                  aria-haspopup="menu"
                  className="scamern-btn-secondary py-2 px-3.5 text-xs gap-2"
                >
                  <span className="w-5 h-5 rounded-full bg-[#EAF2FF] text-[#4169A8] flex items-center justify-center">
                    <UserRound className="w-3.5 h-3.5" />
                  </span>
                  Profile
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-[#4A5D7A] transition-transform duration-150 ${
                      profileOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {profileOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 mt-2.5 w-48 rounded-2xl scamern-glass-popover p-1.5 z-50 animate-fade-in"
                  >
                    <div className="px-3 py-2 text-xs text-[#4A5D7A] border-b border-[#D6E3F8]/70 mb-1">
                      Signed in securely
                    </div>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => handleSelect('history')}
                      className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-[#172B4D] rounded-xl hover:bg-[#EAF2FF]/80 transition-colors cursor-pointer"
                    >
                      <History className="w-3.5 h-3.5 text-[#4169A8]" />
                      Analysis History
                    </button>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  setProfileOpen(false);
                  onLogout();
                }}
                className="scamern-btn-danger py-2 px-3.5"
              >
                <LogOut className="w-3.5 h-3.5" />
                Logout
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => handleSelect('auth')}
              className="scamern-btn-primary py-2 px-4 text-xs"
            >
              <UserRound className="w-3.5 h-3.5" />
              Login
            </button>
          )}
        </div>

        {/* Mobile menu trigger */}
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          className="lg:hidden inline-flex items-center justify-center w-11 h-11 -mr-2 rounded-lg text-[#172B4D] hover:bg-[#EAF2FF] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4169A8]"
          aria-expanded={mobileOpen}
          aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
        >
          {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {mobileOpen && (
        <nav
          aria-label="Mobile navigation"
          className="lg:hidden px-5 py-4 space-y-1 scamern-glass-popover border-x-0 border-b-0 rounded-none"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeRoute === item.route;
            return (
              <button
                key={item.route}
                type="button"
                onClick={() => handleSelect(item.route)}
                className={`w-full text-left px-3.5 py-3 text-sm font-medium rounded-xl transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[#EAF2FF]/90 text-[#254778] font-semibold shadow-sm'
                    : 'text-[#4A5D7A] hover:bg-[#FFFFFF]/70 hover:text-[#172B4D]'
                }`}
                aria-current={isActive ? 'page' : undefined}
              >
                {item.label}
              </button>
            );
          })}
          <div className="pt-3 mt-2 border-t border-[#D6E3F8]/70">
            {user ? (
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  onLogout();
                }}
                className="w-full scamern-btn-danger py-2.5 text-sm"
              >
                <LogOut className="w-4 h-4" />
                Logout
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleSelect('auth')}
                className="w-full scamern-btn-primary py-2.5"
              >
                <UserRound className="w-4 h-4" />
                Login
              </button>
            )}
          </div>
        </nav>
      )}
    </header>
  );
}
