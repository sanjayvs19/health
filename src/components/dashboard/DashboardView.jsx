import React from 'react';
import { useWellness } from '../../context/WellnessContext';
import { localDateKey } from '../../utils/dates';
import CircularProgress from '../common/CircularProgress';
import DisclaimerBanner from '../common/DisclaimerBanner';
import {
  Camera, Mic, Smile, Activity, Moon, Utensils,
  Sparkles, ArrowRight, Plus, AlertCircle, TrendingUp,
  Flame, Zap
} from 'lucide-react';

const ACTION_CARDS = [
  {
    id: 'snap', icon: Camera, title: 'Snap Food',
    desc: 'Photo-log your meal',
    color: '#10b981', from: '#10b981', to: '#06b6d4', target: 'snap',
    emoji: '📸',
  },
  {
    id: 'speak', icon: Mic, title: 'Speak',
    desc: "Tell HealthSnap how you feel",
    color: '#06b6d4', from: '#06b6d4', to: '#3b82f6', target: 'speak',
    emoji: '🎙️',
  },
  {
    id: 'journal', icon: Smile, title: 'Check-in',
    desc: 'Log mood & symptoms',
    color: '#ec4899', from: '#ec4899', to: '#f43f5e', target: 'journal',
    emoji: '🌸',
  },
  {
    id: 'activity', icon: Activity, title: 'Activity',
    desc: 'Track your movement',
    color: '#3b82f6', from: '#3b82f6', to: '#8b5cf6', target: 'activity',
    emoji: '🏃',
  },
  {
    id: 'sleep', icon: Moon, title: 'Sleep',
    desc: "Log last night's rest",
    color: '#8b5cf6', from: '#8b5cf6', to: '#a78bfa', target: 'sleep',
    emoji: '🌙',
  },
];

export default function DashboardView() {
  const {
    user, wellnessScore, activity, sleep, foodLogs,
    journalEntries, setActiveView, authMode
  } = useWellness();

  const getGreeting = () => {
    const h = new Date().getHours();
    if (h < 12) return { text: 'Good morning', emoji: '☀️' };
    if (h < 17) return { text: 'Good afternoon', emoji: '🌤️' };
    return { text: 'Good evening', emoji: '🌙' };
  };

  const { text: greetText, emoji: greetEmoji } = getGreeting();
  const firstName = (user?.name || 'Friend').split(' ')[0];
  const todayStr  = localDateKey();

  const todaysMeals   = (foodLogs      || []).filter(f => f.date === todayStr || (authMode !== 'backend' && !f.date));
  const todaysCheckins= (journalEntries|| []).filter(j => j.date === todayStr || (authMode !== 'backend' && !j.date));
  const hasSteps      = activity?.steps > 0;
  const hasSleep      = Boolean(sleep?.lastNightDuration && sleep.lastNightDuration !== 'Not recorded');
  const hasAnyData    = hasSteps || hasSleep || todaysMeals.length > 0 || todaysCheckins.length > 0;

  const score = wellnessScore?.score ?? 0;

  /* stat cards config */
  const statCards = [
    {
      label: 'Steps', icon: Activity, iconColor: 'var(--primary)',
      accent: '#10b981',
      value: activity?.steps ? activity.steps.toLocaleString() : '--',
      sub: `Goal: ${(activity?.goal ?? 8000).toLocaleString()}`,
      badge: activity?.percentAchieved ? `${activity.percentAchieved}%` : null,
      badgeClass: 'badge-emerald',
      target: 'activity',
    },
    {
      label: 'Sleep', icon: Moon, iconColor: '#8b5cf6',
      accent: '#8b5cf6',
      value: sleep?.lastNightDuration || '--',
      sub: 'Target: 7–8 hours',
      badge: sleep?.quality || null,
      badgeClass: 'badge-purple',
      target: 'sleep',
    },
    {
      label: 'Meals', icon: Utensils, iconColor: '#f59e0b',
      accent: '#f59e0b',
      value: todaysMeals.length > 0 ? `${todaysMeals.length} Logged` : '--',
      sub: todaysMeals[0]?.title || 'Tap to log food',
      badge: todaysMeals.length > 0 ? `${todaysMeals.length}` : null,
      badgeClass: 'badge-amber',
      target: 'snap',
    },
    {
      label: 'Feeling', icon: Smile, iconColor: '#ec4899',
      accent: '#ec4899',
      value: todaysCheckins[0]
        ? `${todaysCheckins[0].feeling} ${todaysCheckins[0].feelingEmoji || ''}`
        : '--',
      sub: todaysCheckins[0]?.symptoms || 'Tap to check in',
      badge: null,
      badgeClass: '',
      target: 'journal',
    },
  ];

  return (
    <div style={{ maxWidth: '1080px', margin: '0 auto' }}>
      <DisclaimerBanner compact={true} />

      {/* ── Hero Greeting ── */}
      <div style={{
        marginBottom: '32px',
        padding: '28px 30px',
        background: 'linear-gradient(125deg, #059669 0%, #0d9488 42%, #0891b2 78%, #6366f1 125%)',
        borderRadius: 'var(--radius-xl)',
        border: '1px solid rgba(255,255,255,0.18)',
        boxShadow: '0 22px 44px -22px rgba(13,148,136,0.65)',
        color: '#ffffff',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '20px',
        flexWrap: 'wrap',
        animation: 'fadeInUp 0.4s var(--ease-spring)',
        position: 'relative',
        overflow: 'hidden',
      }}>
        {/* Decorative glow blobs */}
        <div style={{
          position: 'absolute', top: '-30px', right: '5%',
          width: '160px', height: '160px',
          background: 'radial-gradient(circle, rgba(255,255,255,0.28) 0%, transparent 70%)',
          borderRadius: '50%', pointerEvents: 'none',
        }} />
        <div style={{
          position: 'absolute', bottom: '-20px', left: '60%',
          width: '120px', height: '120px',
          background: 'radial-gradient(circle, rgba(253,224,71,0.30) 0%, transparent 70%)',
          borderRadius: '50%', pointerEvents: 'none',
        }} />

        <div style={{ position: 'relative' }}>
          <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'rgba(255,255,255,0.88)', marginBottom: '4px', letterSpacing: '0.04em' }}>
            {greetEmoji} {new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
          </div>
          <h1 style={{ fontSize: '1.9rem', fontWeight: 900, margin: '0 0 4px', letterSpacing: '-0.03em', color: '#ffffff' }}>
            {greetText}, <span style={{ color: '#fde68a' }}>{firstName}</span>!
          </h1>
          <p style={{ margin: 0, fontSize: '0.95rem', color: 'rgba(255,255,255,0.86)' }}>
            Here's your wellness snapshot for today.
          </p>
        </div>

        {/* Wellness score mini badge */}
        <div className="hero-score-card" style={{
          display: 'flex',
          alignItems: 'center',
          gap: '14px',
          background: 'var(--bg-surface)',
          color: 'var(--text-main)',
          borderRadius: 'var(--radius-lg)',
          padding: '16px 20px',
          border: '2px solid rgba(255,255,255,0.9)',
          boxShadow: '0 0 0 4px rgba(255,255,255,0.22), 0 18px 34px -12px rgba(0,0,0,0.38)',
          flexShrink: 0,
        }}>
          <CircularProgress
            score={score}
            max={wellnessScore?.max || 100}
            size={76}
            strokeWidth={7}
            status={wellnessScore?.status || (score > 0 ? 'Good' : 'Getting Started')}
            showLabel={false}
          />
          <div>
            <div style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--primary)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              Wellness Index
            </div>
            <div className="hero-score-number" style={{ fontSize: '1.75rem', fontWeight: 900, fontFamily: 'var(--font-heading)', lineHeight: 1.1 }}>
              {score > 0 ? score : '--'}<span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600 }}>/100</span>
            </div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
              {score > 0 ? (wellnessScore?.status || 'Good') : 'No logs yet'}
            </div>
            {score > 0 && (
              <div
                title="Your score blends the last 7 days of logs, so it moves gradually instead of starting from zero each day. Each area counts for how well you did and how many of the 7 days you logged it."
                style={{ marginTop: '6px', maxWidth: '230px' }}
              >
                <div style={{ fontSize: '0.66rem', color: 'var(--text-muted)', fontWeight: 600, marginBottom: '4px' }}>
                  Blends your last 7 days
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                  {[['Activity', 'activity'], ['Sleep', 'sleep'], ['Meals', 'nutrition'], ['Mood', 'journal']].map(([label, key]) => {
                    const v = wellnessScore?.subScores?.[key];
                    return (
                      <span key={key} style={{
                        fontSize: '0.64rem', fontWeight: 700, padding: '2px 7px', borderRadius: '999px',
                        background: 'var(--bg-subtle)', border: '1px solid var(--border-subtle)',
                        color: v ? 'var(--text-secondary)' : 'var(--text-muted)'
                      }}>
                        {label} {v ? v : '–'}
                      </span>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ── Quick Actions ── */}
      <div style={{ marginBottom: '32px', animation: 'fadeInUp 0.45s var(--ease-spring)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
          <p className="section-label">Quick Actions</p>
          <button
            onClick={() => setActiveView('track')}
            style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--primary)', display: 'flex', alignItems: 'center', gap: '4px', minHeight: 'unset' }}
          >
            <span>Track Hub</span><ArrowRight size={13} />
          </button>
        </div>

        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(5, 1fr)',
          gap: '12px',
        }} className="action-grid">
          {ACTION_CARDS.map((card, i) => {
            const Icon = card.icon;
            return (
              <button
                key={card.id}
                onClick={() => setActiveView(card.target)}
                className="action-card"
                style={{ animationDelay: `${i * 0.06}s`, animation: 'cardPop 0.4s var(--ease-spring) both', minHeight: '120px', '--card-accent': card.color }}
              >
                {/* Icon circle */}
                <div style={{
                  width: '46px', height: '46px',
                  borderRadius: '14px',
                  background: `linear-gradient(135deg, ${card.from}22 0%, ${card.to}14 100%)`,
                  border: `1px solid ${card.from}28`,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  marginBottom: '12px',
                  fontSize: '1.25rem',
                  flexShrink: 0,
                }}>
                  <Icon size={22} color={card.color} strokeWidth={2.2} />
                </div>
                <div>
                  <div style={{ fontSize: '0.88rem', fontWeight: 800, color: 'var(--text-main)', marginBottom: '3px', letterSpacing: '-0.01em' }}>
                    {card.title}
                  </div>
                  <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', lineHeight: 1.35 }}>
                    {card.desc}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* ── Today's Progress ── */}
      <div style={{ marginBottom: '32px', animation: 'fadeInUp 0.5s var(--ease-spring)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
          <p className="section-label">Today's Progress</p>
          <button
            onClick={() => setActiveView('progress')}
            style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--primary)', display: 'flex', alignItems: 'center', gap: '4px', minHeight: 'unset' }}
          >
            <span>View All</span><ArrowRight size={13} />
          </button>
        </div>

        {(!hasAnyData && authMode === 'backend') ? (
          <div className="empty-state-card">
            <div style={{
              width: '56px', height: '56px',
              borderRadius: '50%',
              background: 'rgba(16,185,129,0.08)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              margin: '0 auto 14px',
              border: '2px dashed rgba(16,185,129,0.25)',
            }}>
              <Flame size={24} color="var(--primary)" />
            </div>
            <h3 style={{ fontSize: '1.15rem', fontWeight: 800, marginBottom: '6px' }}>Start your day!</h3>
            <p style={{ fontSize: '0.86rem', maxWidth: '380px', margin: '0 auto 20px' }}>
              No activity, sleep, meals, or check-ins logged yet. Begin tracking to build your wellness profile.
            </p>
            <button onClick={() => setActiveView('track')} className="btn-primary" style={{ padding: '10px 22px' }}>
              <Plus size={15} /><span>Start Tracking</span>
            </button>
          </div>
        ) : (
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(220px, 100%), 1fr))',
            gap: '14px',
          }}>
            {statCards.map((card, i) => {
              const Icon = card.icon;
              return (
                <div
                  key={card.label}
                  className="metric-card"
                  onClick={() => setActiveView(card.target)}
                  style={{ animationDelay: `${i * 0.07}s`, '--card-accent': card.accent }}
                >
                  {/* Accent glow corner */}
                  <div style={{
                    position: 'absolute',
                    top: 0, right: 0,
                    width: '80px', height: '80px',
                    background: `radial-gradient(circle, ${card.accent}16 0%, transparent 70%)`,
                    borderRadius: '0 var(--radius-xl) 0 0',
                    pointerEvents: 'none',
                  }} />

                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <div style={{
                        width: '32px', height: '32px',
                        borderRadius: '9px',
                        background: `${card.accent}15`,
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        border: `1px solid ${card.accent}20`,
                      }}>
                        <Icon size={16} color={card.iconColor} />
                      </div>
                      <span style={{ fontSize: '0.75rem', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                        {card.label}
                      </span>
                    </div>
                    {card.badge && (
                      <span className={`badge-tag ${card.badgeClass}`}>{card.badge}</span>
                    )}
                  </div>

                  <div style={{ fontSize: '1.5rem', fontWeight: 900, fontFamily: 'var(--font-heading)', letterSpacing: '-0.02em', marginBottom: '4px' }}>
                    {card.value}
                  </div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {card.sub}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ── AI Insights Banner ── */}
      <div
        onClick={() => setActiveView('insights')}
        style={{
          background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 50%, #0f1f35 100%)',
          borderRadius: 'var(--radius-xl)',
          padding: '20px 24px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '16px',
          cursor: 'pointer',
          border: '1px solid rgba(16,185,129,0.2)',
          boxShadow: '0 8px 24px rgba(0,0,0,0.18), inset 0 1px 0 rgba(255,255,255,0.05)',
          animation: 'fadeInUp 0.55s var(--ease-spring)',
          position: 'relative',
          overflow: 'hidden',
          transition: 'all var(--transition-normal)',
        }}
        onMouseEnter={e => { e.currentTarget.style.transform = 'translateY(-2px)'; e.currentTarget.style.boxShadow = '0 14px 36px rgba(0,0,0,0.24), 0 0 28px rgba(16,185,129,0.15), inset 0 1px 0 rgba(255,255,255,0.05)'; }}
        onMouseLeave={e => { e.currentTarget.style.transform = 'none'; e.currentTarget.style.boxShadow = '0 8px 24px rgba(0,0,0,0.18), inset 0 1px 0 rgba(255,255,255,0.05)'; }}
      >
        {/* Shimmer overlay */}
        <div style={{
          position: 'absolute', inset: 0,
          background: 'linear-gradient(105deg, transparent 40%, rgba(16,185,129,0.06) 50%, transparent 60%)',
          pointerEvents: 'none',
        }} />

        <div style={{ display: 'flex', alignItems: 'center', gap: '16px', position: 'relative' }}>
          <div style={{
            width: '46px', height: '46px',
            borderRadius: '14px',
            background: 'linear-gradient(135deg, rgba(16,185,129,0.25) 0%, rgba(6,182,212,0.15) 100%)',
            border: '1px solid rgba(16,185,129,0.3)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            boxShadow: '0 0 16px rgba(16,185,129,0.25)',
            flexShrink: 0,
          }}>
            <Sparkles size={22} color="#34d399" />
          </div>
          <div>
            <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#34d399', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: '3px' }}>
              AI Powered
            </div>
            <div style={{ fontSize: '1rem', fontWeight: 800, color: '#f1f5f9', letterSpacing: '-0.01em' }}>
              View your Wellness Insights
            </div>
            <div style={{ fontSize: '0.8rem', color: '#64748b', marginTop: '1px' }}>
              Patterns synthesized from your logged data
            </div>
          </div>
        </div>

        <div style={{
          display: 'flex', alignItems: 'center', gap: '6px',
          background: 'rgba(16,185,129,0.18)',
          border: '1px solid rgba(16,185,129,0.3)',
          borderRadius: 'var(--radius-md)',
          padding: '8px 14px',
          color: '#34d399',
          fontSize: '0.84rem',
          fontWeight: 700,
          flexShrink: 0,
          position: 'relative',
        }}>
          <TrendingUp size={15} />
          <span className="hide-on-mobile">Explore</span>
          <ArrowRight size={14} />
        </div>
      </div>

      <style>{`
        @media (max-width: 900px) {
          .action-grid { grid-template-columns: repeat(3, 1fr) !important; }
        }
        @media (max-width: 560px) {
          .action-grid { grid-template-columns: repeat(2, 1fr) !important; }
        }
      `}</style>
    </div>
  );
}

