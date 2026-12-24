import { FormEvent, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import { AlertTriangle, ShieldCheck } from 'lucide-react';
import { auth, googleProvider } from '../lib/firebase';
import { PageRoute } from '../types';

interface AuthPageProps {
  redirectTarget: PageRoute | null;
  onAuthenticated: () => void;
}

function friendlyAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';
  switch (code) {
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/user-disabled':
      return 'This account has been disabled.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Incorrect email or password. Please check your details and try again.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in instead.';
    case 'auth/weak-password':
      return 'Please choose a stronger password (at least 6 characters).';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    case 'auth/popup-closed-by-user':
      return 'Sign-in window was closed before completing.';
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not yet enabled in Firebase Console (Authentication → Sign-in method). You can enable it there or use Continue with Google below.';
    default:
      return 'Unable to complete sign-in. Please check your details and try again.';
  }
}

export function AuthPage({ redirectTarget, onAuthenticated }: AuthPageProps) {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const destinationLabel =
    redirectTarget === 'internship-checker'
      ? 'Internship Checker'
      : redirectTarget === 'job-checker'
      ? 'Job Offer Checker'
      : redirectTarget === 'history'
      ? 'Analysis History'
      : null;

  const handleEmailSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);

    if (!email.trim() || !password) {
      setError('Please enter your email and password.');
      return;
    }

    if (mode === 'signup') {
      if (!fullName.trim()) {
        setError('Please enter your full name.');
        return;
      }
      if (password.length < 6) {
        setError('Password must be at least 6 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }

    setSubmitting(true);
    try {
      if (mode === 'signup') {
        const credential = await createUserWithEmailAndPassword(
          auth,
          email.trim(),
          password
        );
        await updateProfile(credential.user, {
          displayName: fullName.trim(),
        });
        try {
          await sendEmailVerification(credential.user);
        } catch {
          // Non-blocking verification email dispatch
        }
      } else {
        await signInWithEmailAndPassword(auth, email.trim(), password);
      }
      setPassword('');
      setConfirmPassword('');
      onAuthenticated();
    } catch (err) {
      setError(friendlyAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setSubmitting(true);
    try {
      await signInWithPopup(auth, googleProvider);
      onAuthenticated();
    } catch (err) {
      setError(friendlyAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="scamern-hero-surface min-h-[calc(100vh-4rem)] flex items-center justify-center px-5 py-14">
      <div className="w-full max-w-md scamern-card overflow-hidden animate-fade-in">
        <div className="relative bg-gradient-to-br from-[#4B74B5]/95 via-[#365C99]/95 to-[#254778]/95 text-[#FFFFFF] p-8 border-b border-[#FFFFFF]/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.28)]">
          <div className="flex items-center gap-2.5 mb-4">
            <span className="w-9 h-9 rounded-xl bg-[#FFFFFF]/18 backdrop-blur-md border border-[#FFFFFF]/30 flex items-center justify-center text-[#FFFFFF] shadow-sm">
              <ShieldCheck className="w-5 h-5" />
            </span>
            <span className="font-display font-extrabold text-lg tracking-tight text-[#FFFFFF]">
              SCAMERN
            </span>
          </div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#FFFFFF]">
            {mode === 'login' ? 'Sign in to continue' : 'Create your account'}
          </h1>
          <p className="mt-1.5 text-sm text-[#EAF2FF] leading-relaxed">
            {destinationLabel
              ? `Please sign in to access the ${destinationLabel} and save reports to your private history.`
              : 'Sign in to check opportunities and access your private analysis history.'}
          </p>

          <div className="mt-5 flex items-center gap-1 p-1 bg-[#FFFFFF]/15 backdrop-blur-md border border-[#FFFFFF]/25 rounded-xl">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
                setPassword('');
                setConfirmPassword('');
              }}
              className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                mode === 'login'
                  ? 'bg-[#FFFFFF]/95 text-[#172B4D] shadow-sm'
                  : 'text-[#EAF2FF] hover:text-[#FFFFFF]'
              }`}
            >
              Login
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setError(null);
                setPassword('');
                setConfirmPassword('');
              }}
              className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                mode === 'signup'
                  ? 'bg-[#FFFFFF]/95 text-[#172B4D] shadow-sm'
                  : 'text-[#EAF2FF] hover:text-[#FFFFFF]'
              }`}
            >
              Sign Up
            </button>
          </div>
        </div>

        <div className="p-8 space-y-5 bg-[#FFFFFF]/55 backdrop-blur-md">
          {error && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-[#FEF2F2]/90 border border-[#F5C7C7] text-xs text-[#9B1C1C] flex items-start gap-2.5 leading-relaxed"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="button"
            disabled={submitting}
            onClick={handleGoogleSignIn}
            className="w-full scamern-btn-secondary py-2.5 disabled:opacity-60"
          >
            <svg
              aria-hidden="true"
              className="w-4 h-4 shrink-0"
              viewBox="0 0 24 24"
            >
              <path
                fill="#4285F4"
                d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
              />
              <path
                fill="#FBBC05"
                d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
              />
            </svg>
            Continue with Google
          </button>

          <div className="relative flex items-center py-1">
            <div className="flex-grow border-t border-[#D6E3F8]" />
            <span className="shrink mx-3 text-xs text-[#5A6B86]">
              or with email
            </span>
            <div className="flex-grow border-t border-[#D6E3F8]" />
          </div>

          <form onSubmit={handleEmailSubmit} className="space-y-4">
            {mode === 'signup' && (
              <div>
                <label
                  htmlFor="authFullName"
                  className="block text-xs font-semibold text-[#172B4D] mb-1.5"
                >
                  Full Name
                </label>
                <input
                  id="authFullName"
                  type="text"
                  autoComplete="name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="scamern-input"
                />
              </div>
            )}

            <div>
              <label
                htmlFor="authEmail"
                className="block text-xs font-semibold text-[#172B4D] mb-1.5"
              >
                Email Address
              </label>
              <input
                id="authEmail"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="scamern-input"
              />
            </div>

            <div>
              <label
                htmlFor="authPassword"
                className="block text-xs font-semibold text-[#172B4D] mb-1.5"
              >
                Password
              </label>
              <input
                id="authPassword"
                type="password"
                autoComplete={
                  mode === 'signup' ? 'new-password' : 'current-password'
                }
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="scamern-input"
              />
            </div>

            {mode === 'signup' && (
              <div>
                <label
                  htmlFor="authConfirmPassword"
                  className="block text-xs font-semibold text-[#172B4D] mb-1.5"
                >
                  Confirm Password
                </label>
                <input
                  id="authConfirmPassword"
                  type="password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="scamern-input"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full scamern-btn-primary py-2.5 disabled:opacity-60"
            >
              {submitting
                ? mode === 'login'
                  ? 'Signing in...'
                  : 'Creating account...'
                : mode === 'login'
                ? 'Login'
                : 'Sign Up'}
            </button>
          </form>

          <p className="text-[11px] text-[#5A6B86] text-center leading-relaxed">
            Secured with Firebase Authentication. Passwords are never stored in
            plain text or shared with client code.
          </p>
        </div>
      </div>
    </div>
  );
}
