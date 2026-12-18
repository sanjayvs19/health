import React, { useState, useEffect } from 'react';
import { useWellness } from '../../context/WellnessContext';
import {
  HeartPulse, Bell, Sun, Moon, Home, Sparkles, ChevronDown
} from 'lucide-react';
import NotificationDropdown from './NotificationDropdown';

export default function Header() {
  const {
    user, notifications, theme, toggleTheme,
    activeView, setActiveView, authMode
  } = useWellness();

  const [notifOpen, setNotifOpen]       = useState(false);
  const [scrolled,  setScrolled]        = useState(false);

  const unreadCount = notifications.filter(n => !n.read).length;

  // Add shadow on scroll
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 6);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <header className="app-header" style={{
      height: '66px',
      background: 'var(--bg-glass)',
      backdropFilter: 'blur(20px) saturate(180%)',
      WebkitBackdropFilter: 'blur(20px) saturate(180%)',
      borderBottom: '1px solid var(--border-subtle)',
      position: 'sticky',
      top: 0,
      zIndex: 100,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: '0 28px',
      transition: 'box-shadow 0.25s ease',
      boxShadow: scrolled ? 'var(--shadow-md)' : 'none',
    }}>

      {/* ── Brand ── */}
      <button
        onClick={() => setActiveView('dashboard')}
        style={{ display: 'flex', alignItems: 'center', gap: '12px', minHeight: 'unset' }}
      >
        {/* Logo mark */}
        <div style={{
          width: '38px',
          height: '38px',
          borderRadius: '12px',
          background: 'linear-gradient(135deg, #10b981 0%, #06b6d4 100%)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: '#fff',
          boxShadow: '0 4px 14px rgba(16,185,129,0.4), inset 0 1px 1px rgba(255,255,255,0.25)',
          flexShrink: 0,
        }}>
          <HeartPulse size={20} strokeWidth={2.5} />
        </div>

        <div style={{ textAlign: 'left', lineHeight: 1.15 }}>
          <div style={{
            fontFamily: 'var(--font-heading)',
            fontSize: '1.18rem',
            fontWeight: 900,
            letterSpacing: '-0.03em',
            color: 'var(--text-main)',
          }}>
            Health<span style={{ color: 'var(--primary)' }}>Snap</span>
          </div>
          <div style={{
            fontSize: '0.64rem',
            fontWeight: 700,
            color: 'var(--text-muted)',
            textTransform: 'uppercase',
            letterSpacing: '0.08em',
          }}>
            AI Wellness
          </div>
        </div>
      </button>

      {/* ── Right Controls ── */}
      <div className="app-header-controls" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>

        {/* Landing page link */}
        <button
          onClick={() => setActiveView('landing')}
          className="btn-secondary"
          style={{ padding: '6px 14px', fontSize: '0.82rem', gap: '6px', minHeight: 'unset', height: '36px' }}
          title="Landing page"
        >
          <Home size={14} />
          <span className="hide-on-mobile">Home</span>
        </button>

        {/* Theme toggle */}
        <button
          onClick={toggleTheme}
          className="icon-btn app-theme-btn"
          title={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
        >
          {theme === 'light'
            ? <Moon size={17} />
            : <Sun size={17} color="#f59e0b" />}
        </button>

        {/* Notification bell */}
        <div style={{ position: 'relative' }}>
          <button
            onClick={() => setNotifOpen(!notifOpen)}
            className="icon-btn"
            title="Notifications"
            style={{ position: 'relative' }}
          >
            <Bell size={17} />
            {unreadCount > 0 && (
              <span style={{
                position: 'absolute',
                top: '-3px',
                right: '-3px',
                minWidth: '17px',
                height: '17px',
                borderRadius: '999px',
                background: 'linear-gradient(135deg, #ef4444, #f43f5e)',
                color: '#fff',
                fontSize: '0.62rem',
                fontWeight: 800,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '0 3px',
                border: '2px solid var(--bg-app)',
                boxShadow: '0 2px 6px rgba(239,68,68,0.4)',
                animation: 'pulseDot 2s ease-in-out infinite',
              }}>
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </button>
          <NotificationDropdown isOpen={notifOpen} onClose={() => setNotifOpen(false)} />
        </div>

        {/* User avatar pill */}
        <button
          onClick={() => setActiveView('profile')}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            padding: '4px 12px 4px 5px',
            background: 'var(--bg-surface)',
            border: '1.5px solid var(--border-subtle)',
            borderRadius: '999px',
            transition: 'all var(--transition-normal)',
            minHeight: 'unset',
            height: '38px',
            boxShadow: 'var(--shadow-xs)',
          }}
          onMouseEnter={e => {
            e.currentTarget.style.borderColor = 'rgba(16,185,129,0.4)';
            e.currentTarget.style.boxShadow = '0 0 12px rgba(16,185,129,0.15)';
          }}
          onMouseLeave={e => {
            e.currentTarget.style.borderColor = 'var(--border-subtle)';
            e.currentTarget.style.boxShadow = 'var(--shadow-xs)';
          }}
        >
          <div style={{ position: 'relative' }}>
            <img
              src={user.avatar}
              alt={user.name}
              style={{
                width: '28px',
                height: '28px',
                borderRadius: '50%',
                objectFit: 'cover',
                border: '2px solid var(--primary)',
              }}
            />
            {/* Online dot */}
            <span style={{
              position: 'absolute',
              bottom: '-1px',
              right: '-1px',
              width: '9px',
              height: '9px',
              borderRadius: '50%',
              background: '#22c55e',
              border: '2px solid var(--bg-surface)',
            }} />
          </div>

          <div style={{ textAlign: 'left', lineHeight: 1.2 }} className="hide-on-mobile">
            <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-main)' }}>
              {(user.name || 'User').split(' ')[0]}
            </div>
            <div style={{
              fontSize: '0.65rem',
              fontWeight: 600,
              color: authMode === 'backend' ? 'var(--primary)' : 'var(--text-muted)',
            }}>
              {authMode === 'backend' ? '✓ Verified' : 'Demo'}
            </div>
          </div>
          <ChevronDown size={13} color="var(--text-muted)" className="hide-on-mobile" />
        </button>
      </div>

      <style>{`
        @media (min-width: 768px) { .desktop-status-pill { display: flex !important; } }
        @media (max-width: 600px) { .hide-on-mobile { display: none !important; } }
      `}</style>
    </header>
  );
}
