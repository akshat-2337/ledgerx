import { Component, lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppShell } from './components/AppShell';
import { CliGuidePage } from './components/CliGuidePage';
import { Dashboard } from './components/Dashboard';
import { Footer } from './components/Footer';
import { ProfileDialog } from './components/ProfileDialog';
import { SettingsPage } from './components/SettingsPage';
import type { View } from './components/Sidebar';
import type { AnalyticsHostSlot } from './lib/analytics/host';
import { DEFAULT_FILTERS, type AnalyticsFilters } from './lib/analytics/types';

// Analytics, its worker, the Python runtime and the chart renderer load only when Analytics opens.
const AnalyticsPage = lazy(() => import('./components/AnalyticsPage'));

/** Catches a failed lazy chunk load so the rest of the app keeps working. */
class LazyBoundary extends Component<{ children: ReactNode }, { failed: boolean; attempt: number }> {
  state = { failed: false, attempt: 0 };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(err: unknown) {
    console.error('LedgerX: Analytics failed to load', err);
  }
  render() {
    if (this.state.failed) {
      return (
        <div className="page">
          <div className="panel warning-banner" role="alert">
            <p>Analytics could not be loaded. Your data is safe and the Dashboard still works.</p>
            <button type="button" className="btn btn-secondary btn-small" onClick={() => this.setState((s) => ({ failed: false, attempt: s.attempt + 1 }))}>
              Retry
            </button>
          </div>
        </div>
      );
    }
    return <div key={this.state.attempt}>{this.props.children}</div>;
  }
}

export default function App() {
  const [view, setView] = useState<View>('dashboard');
  const [profileOpen, setProfileOpen] = useState(false);
  // Session state kept across internal navigation: filters, and the worker that hosts Python.
  const [analyticsFilters, setAnalyticsFilters] = useState<AnalyticsFilters>(DEFAULT_FILTERS);
  const analyticsHost = useRef<AnalyticsHostSlot>({ client: null });

  useEffect(() => {
    const host = analyticsHost.current;
    return () => {
      host.client?.dispose();
      host.client = null;
    };
  }, []);

  let page: ReactNode;
  if (view === 'dashboard') page = <Dashboard />;
  else if (view === 'analytics') {
    page = (
      <LazyBoundary>
        <Suspense fallback={<p className="help" role="status">Loading analytics…</p>}>
          <AnalyticsPage host={analyticsHost.current} filters={analyticsFilters} onFiltersChange={setAnalyticsFilters} />
        </Suspense>
      </LazyBoundary>
    );
  } else if (view === 'cli') page = <CliGuidePage />;
  else page = <SettingsPage />;

  return (
    <>
      <AppShell view={view} onNavigate={setView} onOpenProfile={() => setProfileOpen(true)}>
        <main id="main" className="main" tabIndex={-1}>
          {page}
        </main>
        <Footer />
        {profileOpen && (
          <ProfileDialog
            onClose={() => setProfileOpen(false)}
            fallbackFocus={() => document.getElementById('menu-button')}
          />
        )}
      </AppShell>
    </>
  );
}
