import React, { useState, useEffect } from 'react';
import { useWellness } from '../../context/WellnessContext';
import { api, tokenStorage } from '../../services/api';
import { X, Sparkles, Shield, User, Mail, Lock, KeyRound, ArrowRight, AlertCircle, Loader2 } from 'lucide-react';

export default function AuthModal({ isOpen, onClose, initialMode = 'login' }) {
  const { setUser, setIsAuth, setActiveView, showToast, setAuthMode, switchUserScope, refreshDashboardFromBackend } = useWellness();
  const [mode, setMode] = useState('login'); // 'login', 'signup', 'demo'
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);

  // Password recovery state
  const [showReset, setShowReset] = useState(false);
  const [resetStep, setResetStep] = useState('email'); // 'email' | 'key'
  const [resetEmail, setResetEmail] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [resetInfo, setResetInfo] = useState({ message: '', emailDelivery: false });
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // Each time the dialog opens, start on the tab the visitor asked for (Sign In / Create Account / Demo).
  useEffect(() => {
    if (isOpen) {
      setMode(initialMode);
      setShowReset(false);
      setErrorMessage(null);
    }
  }, [isOpen, initialMode]);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage(null);
    setIsLoading(true);

    try {
      let res;
      if (mode === 'signup') {
        if (!name.trim()) {
          throw new Error('Please enter your full name.');
        }
        res = await api.auth.signup({
          full_name: name.trim(),
          email: email.trim(),
          password
        });
      } else {
        res = await api.auth.login({
          email: email.trim(),
          password
        });
      }

      // Store JWT token
      tokenStorage.set(res.access_token);

      // Update state with real user from database
      setUser(prev => ({
        ...prev,
        id: res.user.id,
        name: res.user.full_name,
        email: res.user.email,
        avatar: res.user.avatar_url || prev.avatar,
        goals: res.user.goals?.length ? res.user.goals : prev.goals,
        settings: res.user.settings && Object.keys(res.user.settings).length ? res.user.settings : prev.settings
      }));

      setAuthMode('backend');
      setIsAuth(true);
      if (switchUserScope) switchUserScope(res.user.email);
      setActiveView('dashboard');
      onClose();

      if (refreshDashboardFromBackend) {
        await refreshDashboardFromBackend();
      }

      showToast(`Welcome ${res.user.full_name}! Connected to HealthSnap.`);
    } catch (err) {
      setErrorMessage(err.message || "Something went wrong. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleDemoUser = () => {
    setAuthMode('demo');
    setIsAuth(true);
    setActiveView('dashboard');
    onClose();
    showToast("Demo mode: you are looking at sample data, not your own.");
  };

  const handleForgotReset = async (e) => {
    e.preventDefault();
    setErrorMessage(null);
    setIsLoading(true);

    try {
      const res = await api.auth.forgotPassword(resetEmail.trim());
      setResetToken(res.reset_token || '');
      setResetInfo({ message: res.message || '', emailDelivery: !!res.email_delivery });
      setResetStep('key');
    } catch (err) {
      setErrorMessage(err.message || "Unable to process your request. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!resetToken.trim()) {
      setErrorMessage("Please enter your reset key.");
      return;
    }
    if (newPassword.length < 6) {
      setErrorMessage("Password must be at least 6 characters long.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMessage("Passwords do not match. Please try again.");
      return;
    }

    setIsLoading(true);
    try {
      const res = await api.auth.resetPassword({
        email: resetEmail.trim(),
        token: resetToken.trim(),
        new_password: newPassword
      });
      showToast(res.message || "Password updated successfully!");
      setShowReset(false);
      setResetStep('email');
      setResetToken('');
      setResetInfo({ message: '', emailDelivery: false });
      setResetEmail('');
      setNewPassword('');
      setConfirmPassword('');
      setPassword('');
    } catch (err) {
      setErrorMessage(err.message || "Unable to reset your password. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  const openResetFlow = () => {
    setErrorMessage(null);
    setShowReset(true);
    setResetStep('email');
    setResetEmail(email.trim());
    setResetToken('');
    setNewPassword('');
    setConfirmPassword('');
  };

  const closeResetFlow = () => {
    setShowReset(false);
    setResetStep('email');
    setErrorMessage(null);
  };

  return (
    <div style={{
      position: 'fixed',
      inset: 0,
      background: 'rgba(0, 0, 0, 0.65)',
      backdropFilter: 'blur(8px)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 9999,
      padding: '16px'
    }}>
      <div style={{
        background: 'var(--bg-surface)',
        border: '1px solid var(--border-subtle)',
        borderRadius: 'var(--radius-xl)',
        width: '100%',
        maxWidth: '440px',
        padding: '28px',
        boxShadow: 'var(--shadow-xl)',
        position: 'relative',
        animation: 'fadeInUp 0.25s cubic-bezier(0.16, 1, 0.3, 1)'
      }}>
        <button
          onClick={onClose}
          style={{
            position: 'absolute',
            top: '20px',
            right: '20px',
            color: 'var(--text-muted)'
          }}
        >
          <X size={20} />
        </button>

        <div style={{ textAlign: 'center', marginBottom: '20px' }}>
          <div style={{
            width: '44px',
            height: '44px',
            borderRadius: '14px',
            background: 'linear-gradient(135deg, var(--primary) 0%, #06b6d4 100%)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '0 auto 10px',
            color: '#fff',
            boxShadow: '0 4px 14px rgba(16, 185, 129, 0.3)'
          }}>
            <Sparkles size={22} />
          </div>
          <h3 style={{ fontSize: '1.35rem', fontWeight: 800, margin: '0 0 4px 0' }}>
            HealthSnap
          </h3>
          <p style={{ fontSize: '0.86rem', color: 'var(--text-secondary)', margin: 0 }}>
            Your personal wellness companion
          </p>
        </div>

        {/* Clear 3 Mode Selectors */}
        <div style={{
          display: 'flex',
          background: 'var(--bg-subtle)',
          padding: '4px',
          borderRadius: 'var(--radius-md)',
          marginBottom: '20px',
          gap: '4px'
        }}>
          <button
            type="button"
            onClick={() => { setMode('login'); setErrorMessage(null); }}
            style={{
              flex: 1,
              padding: '8px',
              borderRadius: 'var(--radius-sm)',
              fontSize: '0.85rem',
              fontWeight: 700,
              background: mode === 'login' ? 'var(--bg-surface)' : 'transparent',
              color: mode === 'login' ? 'var(--primary)' : 'var(--text-secondary)',
              boxShadow: mode === 'login' ? 'var(--shadow-sm)' : 'none'
            }}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => { setMode('signup'); setErrorMessage(null); }}
            style={{
              flex: 1,
              padding: '8px',
              borderRadius: 'var(--radius-sm)',
              fontSize: '0.85rem',
              fontWeight: 700,
              background: mode === 'signup' ? 'var(--bg-surface)' : 'transparent',
              color: mode === 'signup' ? 'var(--primary)' : 'var(--text-secondary)',
              boxShadow: mode === 'signup' ? 'var(--shadow-sm)' : 'none'
            }}
          >
            Create Account
          </button>
          <button
            type="button"
            onClick={() => { setMode('demo'); setErrorMessage(null); }}
            style={{
              flex: 1,
              padding: '8px',
              borderRadius: 'var(--radius-sm)',
              fontSize: '0.85rem',
              fontWeight: 700,
              background: mode === 'demo' ? 'var(--bg-surface)' : 'transparent',
              color: mode === 'demo' ? 'var(--primary)' : 'var(--text-secondary)',
              boxShadow: mode === 'demo' ? 'var(--shadow-sm)' : 'none'
            }}
          >
            Demo Mode
          </button>
        </div>

        {/* Demo Mode View */}
        {mode === 'demo' ? (
          <div style={{
            background: 'rgba(16, 185, 129, 0.08)',
            border: '1.5px dashed var(--primary)',
            borderRadius: 'var(--radius-lg)',
            padding: '24px 20px',
            textAlign: 'center',
            marginBottom: '16px'
          }}>
            <h4 style={{ fontSize: '1.1rem', fontWeight: 800, color: 'var(--text-main)', marginBottom: '6px' }}>
              Try Demo Mode
            </h4>
            <p style={{ fontSize: '0.86rem', color: 'var(--text-secondary)', lineHeight: 1.5, marginBottom: '20px' }}>
              Look around HealthSnap with made-up sample data. Nothing you do in demo mode is saved to an account - create an account to track your own wellness.
            </p>
            <button
              onClick={handleDemoUser}
              className="btn-primary"
              style={{ width: '100%', padding: '12px' }}
            >
              <span>Launch Demo Mode</span>
              <ArrowRight size={16} />
            </button>
          </div>
        ) : (
          /* Login & Signup Form */
          <>
            {errorMessage && (
              <div style={{
                background: 'rgba(239, 68, 68, 0.1)',
                border: '1px solid rgba(239, 68, 68, 0.25)',
                borderRadius: 'var(--radius-md)',
                padding: '10px 14px',
                marginBottom: '14px',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                fontSize: '0.84rem',
                color: '#ef4444'
              }}>
                <AlertCircle size={16} style={{ flexShrink: 0 }} />
                <span>{errorMessage}</span>
              </div>
            )}

            <form onSubmit={showReset ? (resetStep === 'email' ? handleForgotReset : handleResetPassword) : handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              {showReset ? (
                resetStep === 'email' ? (
                  <>
                    <div style={{ marginBottom: '2px' }}>
                      <h4 style={{ fontSize: '1.05rem', fontWeight: 800, color: 'var(--text-main)', margin: '0 0 4px 0' }}>
                        Forgot your password?
                      </h4>
                      <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', margin: 0, lineHeight: 1.5 }}>
                        Enter the email you signed up with. If it belongs to an account, we'll email you a one-time reset key.
                      </p>
                    </div>

                    <div>
                      <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '5px', display: 'block' }}>
                        Email Address
                      </label>
                      <div style={{ position: 'relative' }}>
                        <Mail size={16} style={{ position: 'absolute', left: '14px', top: '14px', color: 'var(--text-muted)' }} />
                        <input
                          type="email"
                          value={resetEmail}
                          onChange={(e) => setResetEmail(e.target.value)}
                          placeholder="name@example.com"
                          required
                          disabled={isLoading}
                          style={{ width: '100%', padding: '11px 14px 11px 38px', fontSize: '0.9rem' }}
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      className="btn-primary"
                      disabled={isLoading}
                      style={{ width: '100%', padding: '12px', marginTop: '6px' }}
                    >
                      {isLoading ? (
                        <>
                          <Loader2 size={18} className="animate-spin" />
                          <span>Sending...</span>
                        </>
                      ) : (
                        <span>Send Reset Key</span>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={closeResetFlow}
                      className="btn-secondary"
                      style={{ width: '100%', padding: '12px' }}
                    >
                      Back to Sign In
                    </button>
                  </>
                ) : (
                  <>
                    <div style={{ marginBottom: '2px' }}>
                      <h4 style={{ fontSize: '1.05rem', fontWeight: 800, color: 'var(--text-main)', margin: '0 0 4px 0' }}>
                        Set a new password
                      </h4>
                      <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', margin: 0, lineHeight: 1.5 }}>
                        Enter your reset key and choose a new password.
                      </p>
                    </div>

                    {resetToken ? (
                      <div style={{
                        background: 'rgba(16, 185, 129, 0.1)',
                        border: '1px solid rgba(16, 185, 129, 0.35)',
                        borderRadius: 'var(--radius-md)',
                        padding: '12px 14px',
                        fontSize: '0.8rem',
                        color: 'var(--text-main)',
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: '8px'
                      }}>
                        <KeyRound size={16} color="var(--primary)" style={{ flexShrink: 0, marginTop: '1px' }} />
                        <span>
                          <strong>Development mode:</strong> {resetInfo.message}<br />
                          <code style={{ userSelect: 'all', fontSize: '0.82rem', wordBreak: 'break-all', color: 'var(--primary-dark)' }}>{resetToken}</code>
                        </span>
                      </div>
                    ) : (
                      <div style={{
                        background: resetInfo.emailDelivery ? 'rgba(16, 185, 129, 0.1)' : 'rgba(245, 158, 11, 0.1)',
                        border: `1px solid ${resetInfo.emailDelivery ? 'rgba(16, 185, 129, 0.35)' : 'rgba(245, 158, 11, 0.3)'}`,
                        borderRadius: 'var(--radius-md)',
                        padding: '12px 14px',
                        fontSize: '0.82rem',
                        color: 'var(--text-secondary)',
                        lineHeight: 1.5
                      }}>
                        {resetInfo.message}
                      </div>
                    )}

                    <div>
                      <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '5px', display: 'block' }}>
                        Reset Key
                      </label>
                      <div style={{ position: 'relative' }}>
                        <KeyRound size={16} style={{ position: 'absolute', left: '14px', top: '14px', color: 'var(--text-muted)' }} />
                        <input
                          type="text"
                          value={resetToken}
                          onChange={(e) => setResetToken(e.target.value)}
                          placeholder="Paste your reset key here"
                          required
                          disabled={isLoading}
                          style={{ width: '100%', padding: '11px 14px 11px 38px', fontSize: '0.9rem' }}
                        />
                      </div>
                    </div>

                    <div>
                      <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '5px', display: 'block' }}>
                        New Password
                      </label>
                      <div style={{ position: 'relative' }}>
                        <Lock size={16} style={{ position: 'absolute', left: '14px', top: '14px', color: 'var(--text-muted)' }} />
                        <input
                          type="password"
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          placeholder="At least 6 characters"
                          required
                          disabled={isLoading}
                          style={{ width: '100%', padding: '11px 14px 11px 38px', fontSize: '0.9rem' }}
                        />
                      </div>
                    </div>

                    <div>
                      <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '5px', display: 'block' }}>
                        Confirm New Password
                      </label>
                      <div style={{ position: 'relative' }}>
                        <Lock size={16} style={{ position: 'absolute', left: '14px', top: '14px', color: 'var(--text-muted)' }} />
                        <input
                          type="password"
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="Re-enter your new password"
                          required
                          disabled={isLoading}
                          style={{ width: '100%', padding: '11px 14px 11px 38px', fontSize: '0.9rem' }}
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      className="btn-primary"
                      disabled={isLoading || (!resetToken && !resetInfo.emailDelivery)}
                      style={{ width: '100%', padding: '12px', marginTop: '6px' }}
                    >
                      {isLoading ? (
                        <>
                          <Loader2 size={18} className="animate-spin" />
                          <span>Resetting...</span>
                        </>
                      ) : (
                        <span>Reset Password</span>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={closeResetFlow}
                      className="btn-secondary"
                      style={{ width: '100%', padding: '12px' }}
                    >
                      Back to Sign In
                    </button>
                  </>
                )
              ) : (
                <>
                  {mode === 'signup' && (
                    <div>
                      <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '5px', display: 'block' }}>
                        Full Name
                      </label>
                      <div style={{ position: 'relative' }}>
                        <User size={16} style={{ position: 'absolute', left: '14px', top: '14px', color: 'var(--text-muted)' }} />
                        <input
                          type="text"
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="Alex Morgan"
                          required={mode === 'signup'}
                          disabled={isLoading}
                          style={{ width: '100%', padding: '11px 14px 11px 38px', fontSize: '0.9rem' }}
                        />
                      </div>
                    </div>
                  )}

                  <div>
                    <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '5px', display: 'block' }}>
                      Email Address
                    </label>
                    <div style={{ position: 'relative' }}>
                      <Mail size={16} style={{ position: 'absolute', left: '14px', top: '14px', color: 'var(--text-muted)' }} />
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="name@example.com"
                        required
                        disabled={isLoading}
                        style={{ width: '100%', padding: '11px 14px 11px 38px', fontSize: '0.9rem' }}
                      />
                    </div>
                  </div>

                  <div>
                    <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '5px', display: 'block' }}>
                      Password
                    </label>
                    <div style={{ position: 'relative' }}>
                      <Lock size={16} style={{ position: 'absolute', left: '14px', top: '14px', color: 'var(--text-muted)' }} />
                      <input
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={mode === 'signup' ? 'At least 6 characters' : '••••••••'}
                        required
                        disabled={isLoading}
                        style={{ width: '100%', padding: '11px 14px 11px 38px', fontSize: '0.9rem' }}
                      />
                    </div>
                  </div>

                  {mode === 'login' && (
                    <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '2px' }}>
                      <button
                        type="button"
                        onClick={openResetFlow}
                        disabled={isLoading}
                        style={{
                          background: 'none',
                          border: 'none',
                          cursor: 'pointer',
                          fontSize: '0.82rem',
                          fontWeight: 600,
                          color: 'var(--primary)'
                        }}
                      >
                        Forgot password?
                      </button>
                    </div>
                  )}

                  <button
                    type="submit"
                    className="btn-primary"
                    disabled={isLoading}
                    style={{ width: '100%', padding: '12px', marginTop: '6px' }}
                  >
                    {isLoading ? (
                      <>
                        <Loader2 size={18} className="animate-spin" />
                        <span>Connecting...</span>
                      </>
                    ) : (
                      <span>{mode === 'signup' ? 'Create Account' : 'Sign In'}</span>
                    )}
                  </button>
                </>
              )}
            </form>
          </>
        )}

        <div style={{
          marginTop: '18px',
          paddingTop: '12px',
          borderTop: '1px solid var(--divider)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '6px',
          fontSize: '0.74rem',
          color: 'var(--text-muted)'
        }}>
          <Shield size={14} color="var(--primary)" />
          <span>Passwords are stored hashed. Your logs are private to your account.</span>
        </div>
      </div>
    </div>
  );
}
