import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from './Icon';
import { Logo } from './Logo';
import { Sidebar, type View } from './Sidebar';
import { useMediaQuery } from '../lib/hooks';

const NAV_ID = 'primary-sidebar';
const COLLAPSE_KEY = 'ledgerx-nav-collapsed';

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSE_KEY) === '1';
  } catch {
    return false;
  }
}

interface Props {
  view: View;
  onNavigate: (view: View) => void;
  onOpenProfile: () => void;
  children: ReactNode;
}

export function AppShell({ view, onNavigate, onOpenProfile, children }: Props) {
  const isMobile = useMediaQuery('(max-width: 767px)');
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const sidebarRef = useRef<HTMLDivElement>(null);

  const drawerVisible = isMobile && drawerOpen;
  const railCollapsed = !isMobile && collapsed;

  const closeDrawer = useCallback(() => {
    setDrawerOpen(false);
    menuButton.current?.focus();
  }, []);

  // Leaving the mobile layout always dismisses the drawer.
  useEffect(() => {
    if (!isMobile) setDrawerOpen(false);
  }, [isMobile]);

  // Drawer: Escape closes, focus moves in on open.
  useEffect(() => {
    if (!drawerVisible) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeDrawer();
      }
    };
    document.addEventListener('keydown', onKey);
    sidebarRef.current?.querySelector<HTMLElement>('.nav-item')?.focus();
    return () => document.removeEventListener('keydown', onKey);
  }, [drawerVisible, closeDrawer]);

  const toggleMenu = () => {
    if (isMobile) {
      if (drawerOpen) closeDrawer();
      else setDrawerOpen(true);
    } else {
      setCollapsed((c) => {
        try {
          localStorage.setItem(COLLAPSE_KEY, c ? '0' : '1');
        } catch {
          /* per-viewer convenience only */
        }
        return !c;
      });
    }
  };

  const navigate = (next: View) => {
    onNavigate(next);
    if (isMobile) setDrawerOpen(false);
  };

  const expanded = isMobile ? drawerOpen : !collapsed;

  return (
    <div className="app">
      <a className="skip-link" href="#main">
        Skip to main content
      </a>
      <header className="topbar">
        <button
          ref={menuButton}
          id="menu-button"
          type="button"
          className="icon-btn menu-btn"
          onClick={toggleMenu}
          aria-label={expanded ? 'Collapse navigation' : 'Expand navigation'}
          aria-expanded={expanded}
          aria-controls={NAV_ID}
        >
          <Icon name="menu" />
        </button>
        <Logo onClick={() => navigate('dashboard')} />
      </header>

      <div className="shell">
        <div ref={sidebarRef} className="sidebar-wrap">
          <Sidebar
            id={NAV_ID}
            view={view}
            collapsed={railCollapsed}
            open={drawerVisible}
            inert={isMobile && !drawerVisible}
            onNavigate={navigate}
            onOpenProfile={() => {
              if (isMobile) setDrawerOpen(false);
              onOpenProfile();
            }}
            onClose={closeDrawer}
          />
        </div>
        <div className="backdrop" data-open={drawerVisible} onClick={closeDrawer} aria-hidden="true" />
        {/* inert keeps focus, clicks and AT out of the page behind an open drawer */}
        <div className="content-col" inert={drawerVisible}>
          {children}
        </div>
      </div>
    </div>
  );
}
