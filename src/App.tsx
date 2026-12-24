import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import { auth, testConnection } from './lib/firebase';
import { listUserAnalyses } from './lib/analysesService';
import { AnalysisReport, PageRoute } from './types';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { HomePage } from './components/HomePage';
import { CheckerWorkspace } from './components/CheckerWorkspace';
import { AnalysisHistoryPage } from './components/AnalysisHistoryPage';
import { AboutPage } from './components/AboutPage';
import { AuthPage } from './components/AuthPage';

function isProtectedRoute(route: PageRoute): boolean {
  return (
    route === 'internship-checker' ||
    route === 'job-checker' ||
    route === 'history'
  );
}

function AppShell() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [activeRoute, setActiveRoute] = useState<PageRoute>('home');
  const [pendingRoute, setPendingRoute] = useState<PageRoute | null>(null);

  const [reports, setReports] = useState<AnalysisReport[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);

  // Startup connectivity check + auth listener
  useEffect(() => {
    void testConnection();
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
      if (!currentUser) {
        setReports([]);
        setHistoryError(null);
      }
    });
    return unsubscribe;
  }, []);

  // Load private analyses whenever authenticated user changes
  const fetchUserHistory = useCallback(async (uid: string | undefined) => {
    if (!uid) {
      setReports([]);
      return;
    }
    setReports([]);
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const items = await listUserAnalyses();
      if (auth.currentUser?.uid !== uid) return;
      setReports(items);
    } catch {
      if (auth.currentUser?.uid !== uid) return;
      setHistoryError(
        'Unable to load your saved analyses right now. Please refresh and try again.'
      );
    } finally {
      if (auth.currentUser?.uid === uid) {
        setHistoryLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!authReady) return;
    if (user?.uid) {
      void fetchUserHistory(user.uid);
    } else {
      setReports([]);
      setHistoryLoading(false);
    }
  }, [authReady, user?.uid, fetchUserHistory]);

  const handleNavigate = (route: PageRoute) => {
    // Enforce login before accessing either checker or private history
    if (isProtectedRoute(route) && !user) {
      setPendingRoute(route);
      setActiveRoute('auth');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setActiveRoute(route);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAuthenticated = () => {
    const target = pendingRoute ?? 'internship-checker';
    setPendingRoute(null);
    setActiveRoute(target);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLogout = async () => {
    try {
      await signOut(auth);
    } finally {
      setUser(null);
      setReports([]);
      setHistoryError(null);
      setHistoryLoading(false);
      setPendingRoute(null);
      setActiveRoute('auth');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleReportSaved = (report: AnalysisReport) => {
    setReports((prev) => [report, ...prev.filter((r) => r.id !== report.id)]);
  };

  const handleReportDeleted = (id: string) => {
    setReports((prev) => prev.filter((r) => r.id !== id));
  };

  // Prevent flicker on protected routes while verifying session
  if (!authReady && isProtectedRoute(activeRoute)) {
    return (
      <div className="scamern-canvas flex items-center justify-center px-5">
        <div className="scamern-card p-8 flex flex-col items-center gap-3">
          <div className="w-9 h-9 border-3 border-[#D6E3F8] border-t-[#4169A8] rounded-full animate-spin" />
          <p className="text-xs font-medium text-[#4A5D7A]">Checking session...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="scamern-canvas flex flex-col text-[#172B4D]">
      <Navbar
        activeRoute={activeRoute}
        onNavigate={handleNavigate}
        user={user}
        onLogout={handleLogout}
      />

      <main className="flex-1">
        {activeRoute === 'home' && <HomePage onNavigate={handleNavigate} />}

        {activeRoute === 'about' && <AboutPage onNavigate={handleNavigate} />}

        {activeRoute === 'auth' && (
          <AuthPage
            redirectTarget={pendingRoute}
            onAuthenticated={handleAuthenticated}
          />
        )}

        {activeRoute === 'internship-checker' &&
          (user ? (
            <CheckerWorkspace
              kind="internship"
              user={user}
              onReportSaved={handleReportSaved}
              onReportDeleted={handleReportDeleted}
            />
          ) : (
            <AuthPage
              redirectTarget="internship-checker"
              onAuthenticated={handleAuthenticated}
            />
          ))}

        {activeRoute === 'job-checker' &&
          (user ? (
            <CheckerWorkspace
              kind="job"
              user={user}
              onReportSaved={handleReportSaved}
              onReportDeleted={handleReportDeleted}
            />
          ) : (
            <AuthPage
              redirectTarget="job-checker"
              onAuthenticated={handleAuthenticated}
            />
          ))}

        {activeRoute === 'history' &&
          (user ? (
            <AnalysisHistoryPage
              reports={reports}
              loading={historyLoading}
              error={historyError}
              onReportDeleted={handleReportDeleted}
              onNavigate={handleNavigate}
            />
          ) : (
            <AuthPage
              redirectTarget="history"
              onAuthenticated={handleAuthenticated}
            />
          ))}
      </main>

      <Footer onNavigate={handleNavigate} />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppShell />
    </ErrorBoundary>
  );
}
