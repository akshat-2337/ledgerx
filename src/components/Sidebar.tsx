import { Icon, type IconName } from './Icon';
import { Avatar } from './Avatar';
import { useStore } from '../state/store';

export type View = 'dashboard' | 'analytics' | 'cli' | 'settings';

interface Props {
  id: string;
  view: View;
  collapsed: boolean;
  open: boolean;
  /** True while the mobile drawer is closed: its contents must not be focusable or announced. */
  inert: boolean;
  onNavigate: (view: View) => void;
  onOpenProfile: () => void;
  onClose: () => void;
}

export function Sidebar({ id, view, collapsed, open, inert, onNavigate, onOpenProfile, onClose }: Props) {
  const { settings } = useStore();

  const item = (name: View, label: string, icon: IconName, tooltip = label) => (
    <li data-tooltip={tooltip}>
      <button
        type="button"
        className="nav-item"
        aria-current={view === name ? 'page' : undefined}
        onClick={() => onNavigate(name)}
      >
        <Icon name={icon} />
        <span className="nav-label">{label}</span>
      </button>
    </li>
  );

  return (
    <aside id={id} className="sidebar" data-collapsed={collapsed} data-open={open} inert={inert} aria-label="Sidebar">
      <button type="button" className="icon-btn sidebar-close" onClick={onClose} aria-label="Close navigation">
        <Icon name="close" />
      </button>
      <nav aria-label="Primary">
        <ul className="nav-list">
          <li data-tooltip={`${settings.displayName} — edit profile`}>
            <button type="button" className="nav-item nav-profile" onClick={onOpenProfile}>
              <Avatar name={settings.displayName} preset={settings.avatarPreset} />
              <span className="nav-label nav-profile-text">
                <strong>{settings.displayName}</strong>
                <small>Edit profile</small>
              </span>
            </button>
          </li>
          {item('dashboard', 'Dashboard', 'dashboard')}
          {item('analytics', 'Analytics', 'chart')}
          <li data-tooltip="AI Insights — coming soon">
            {/* Deliberately inert: no handler, no navigation, announced as disabled. */}
            <button type="button" className="nav-item nav-disabled" aria-disabled="true">
              <Icon name="sparkles" />
              <span className="nav-label">
                AI Insights <span className="badge">Coming soon</span>
              </span>
            </button>
          </li>
          {item('cli', 'CLI', 'terminal', 'CLI — use LedgerX in Windows cmd')}
          {item('settings', 'Settings', 'settings')}
        </ul>
      </nav>
    </aside>
  );
}
