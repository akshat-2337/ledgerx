import { useState } from 'react';
import { AppShell } from './components/AppShell';
import { Dashboard } from './components/Dashboard';
import { Footer } from './components/Footer';
import { ProfileDialog } from './components/ProfileDialog';
import { SettingsPage } from './components/SettingsPage';
import type { View } from './components/Sidebar';

export default function App() {
  const [view, setView] = useState<View>('dashboard');
  const [profileOpen, setProfileOpen] = useState(false);

  return (
    <>
      <AppShell view={view} onNavigate={setView} onOpenProfile={() => setProfileOpen(true)}>
        <main id="main" className="main" tabIndex={-1}>
          {view === 'dashboard' ? <Dashboard /> : <SettingsPage />}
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
