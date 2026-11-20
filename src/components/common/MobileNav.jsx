import React from 'react';
import { useWellness } from '../../context/WellnessContext';
import { Home, ClipboardList, BarChart3, DownloadCloud, User } from 'lucide-react';

const ITEMS = [
  { id: 'dashboard', label: 'Home',     icon: Home },
  { id: 'track',     label: 'Track',    icon: ClipboardList },
  { id: 'progress',  label: 'Progress', icon: BarChart3 },
  { id: 'reports',   label: 'Reports',  icon: DownloadCloud },
  { id: 'profile',   label: 'Profile',  icon: User },
];

function getActiveTab(view) {
  if (['dashboard'].includes(view)) return 'dashboard';
  if (['track','snap','speak','journal','activity','sleep'].includes(view)) return 'track';
  if (['progress','trends','insights'].includes(view)) return 'progress';
  if (['reports'].includes(view)) return 'reports';
  if (['profile'].includes(view)) return 'profile';
  return 'dashboard';
}

export default function MobileNav() {
  const { activeView, setActiveView } = useWellness();
  const currentTab = getActiveTab(activeView);

  return (
    <nav style={{
      position: 'fixed',
      bottom: 0,
      left: 0,
      right: 0,
      height: '64px',
      background: 'var(--bg-glass-strong)',
      backdropFilter: 'blur(24px) saturate(200%)',
      WebkitBackdropFilter: 'blur(24px) saturate(200%)',
      borderTop: '1px solid var(--border-subtle)',
      display: 'flex',
      alignItems: 'center',
      zIndex: 200,
      padding: '0 6px',
      boxShadow: '0 -4px 24px rgba(0,0,0,0.08)',
    }} className="mobile-only-nav">

      {ITEMS.map(({ id, label, icon: Icon }) => {
        const active = currentTab === id;
        return (
          <button
            key={id}
            onClick={() => setActiveView(id)}
            className={`mobile-nav-btn${active ? ' active' : ''}`}
          >
            {active && (
              <span style={{
                position: 'absolute',
                top: 0,
                left: '50%',
                transform: 'translateX(-50%)',
                width: '28px',
                height: '2.5px',
                background: 'var(--primary)',
                borderRadius: '0 0 3px 3px',
                boxShadow: '0 2px 8px rgba(16,185,129,0.5)',
              }} />
            )}
            <div className="mobile-icon-wrap">
              <Icon
                size={19}
                strokeWidth={active ? 2.5 : 1.8}
                color={active ? 'var(--primary)' : 'var(--text-muted)'}
              />
            </div>
            <span className="mobile-label" style={{ color: active ? 'var(--primary)' : 'var(--text-muted)' }}>
              {label}
            </span>
          </button>
        );
      })}

      <style>{`
        @media (min-width: 901px) { .mobile-only-nav { display: none !important; } }
      `}</style>
    </nav>
  );
}
