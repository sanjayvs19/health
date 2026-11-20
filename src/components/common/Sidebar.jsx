import React from 'react';
import { useWellness } from '../../context/WellnessContext';
import {
  Home, ClipboardList, BarChart3, DownloadCloud,
  User, ShieldCheck, Zap
} from 'lucide-react';

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard',  icon: Home },
  { id: 'track',     label: 'Track',      icon: ClipboardList },
  { id: 'progress',  label: 'Progress',   icon: BarChart3 },
  { id: 'reports',   label: 'Reports',    icon: DownloadCloud },
  { id: 'profile',   label: 'Profile',    icon: User },
];

function getActiveTab(view) {
  if (['dashboard'].includes(view)) return 'dashboard';
  if (['track', 'snap', 'speak', 'journal', 'activity', 'sleep'].includes(view)) return 'track';
  if (['progress', 'trends', 'insights'].includes(view)) return 'progress';
  if (['reports'].includes(view)) return 'reports';
  if (['profile'].includes(view)) return 'profile';
  return 'dashboard';
}

export default function Sidebar() {
  const { activeView, setActiveView, wellnessScore, authMode } = useWellness();
  const score = wellnessScore?.score ?? (authMode === 'backend' ? 0 : 78);
  const currentTab = getActiveTab(activeView);

  return (
    <aside style={{
      width: 'var(--sidebar-width)',
      background: 'var(--bg-surface)',
      borderRight: '1px solid var(--border-subtle)',
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'space-between',
      padding: '20px 14px 24px',
      flexShrink: 0,
      minHeight: 'calc(100vh - 66px)',
      position: 'sticky',
      top: '66px',
    }}>

      {/* ── Navigation ── */}
      <div>
        <p className="section-label" style={{ padding: '0 8px 10px' }}>Navigation</p>

        <nav style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const active = currentTab === id;
            return (
              <button
                key={id}
                onClick={() => setActiveView(id)}
                className={`nav-item${active ? ' active' : ''}`}
              >
                <span className="nav-indicator" />
                <span style={{
                  width: '34px',
                  height: '34px',
                  borderRadius: '10px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: active
                    ? 'linear-gradient(135deg, rgba(16,185,129,0.18) 0%, rgba(6,182,212,0.10) 100%)'
                    : 'transparent',
                  flexShrink: 0,
                  transition: 'background var(--transition-fast)',
                }}>
                  <Icon
                    size={18}
                    strokeWidth={active ? 2.5 : 2}
                    color={active ? 'var(--primary)' : 'var(--text-muted)'}
                  />
                </span>
                <span>{label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* ── Wellness Score Widget ── */}
      <div style={{
        borderRadius: 'var(--radius-lg)',
        overflow: 'hidden',
        background: 'linear-gradient(135deg, rgba(16,185,129,0.10) 0%, rgba(6,182,212,0.07) 100%)',
        border: '1px solid rgba(16,185,129,0.18)',
        padding: '16px',
        marginTop: '20px',
      }}>
        {/* Score arc row */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
          <div>
            <div style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--primary)', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: '2px' }}>
              Wellness Score
            </div>
            <div style={{ fontSize: '1.55rem', fontWeight: 900, color: 'var(--text-main)', fontFamily: 'var(--font-heading)', lineHeight: 1 }}>
              {score > 0 ? score : '--'}<span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-muted)' }}>/100</span>
            </div>
          </div>
          <div style={{
            width: '44px',
            height: '44px',
            borderRadius: '50%',
            background: `conic-gradient(var(--primary) ${score * 3.6}deg, var(--bg-subtle) 0deg)`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 0 12px rgba(16,185,129,0.25)',
          }}>
            <div style={{
              width: '32px',
              height: '32px',
              borderRadius: '50%',
              background: 'var(--bg-surface)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}>
              <Zap size={14} color="var(--primary)" />
            </div>
          </div>
        </div>

        {/* Progress bar */}
        <div className="progress-bar-track">
          <div className="progress-bar-fill" style={{ width: `${score}%` }} />
        </div>

        {/* Footer */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginTop: '10px',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '0.7rem', color: 'var(--text-muted)' }}>
            <ShieldCheck size={13} color="var(--primary)" />
            <span>Wellness only</span>
          </div>
          <span style={{
            fontSize: '0.68rem',
            fontWeight: 700,
            padding: '2px 8px',
            borderRadius: '999px',
            background: authMode === 'backend' ? 'rgba(16,185,129,0.15)' : 'rgba(245,158,11,0.15)',
            color: authMode === 'backend' ? 'var(--primary)' : '#d97706',
          }}>
            {authMode === 'backend' ? 'Live' : 'Demo'}
          </span>
        </div>
      </div>
    </aside>
  );
}
