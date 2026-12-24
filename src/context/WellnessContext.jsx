import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import {
  INITIAL_USER,
  EMPTY_USER,
  INITIAL_WELLNESS_SCORE,
  EMPTY_WELLNESS_SCORE,
  INITIAL_ACTIVITY,
  EMPTY_ACTIVITY,
  INITIAL_SLEEP,
  EMPTY_SLEEP,
  INITIAL_FOOD_LOGS,
  EMPTY_FOOD_LOGS,
  INITIAL_JOURNAL_ENTRIES,
  EMPTY_JOURNAL_ENTRIES,
  INITIAL_PATTERNS,
  EMPTY_PATTERNS,
  INITIAL_GUIDANCE,
  EMPTY_GUIDANCE,
  INITIAL_NOTIFICATIONS,
  EMPTY_NOTIFICATIONS
} from '../types/data';
import { api, tokenStorage } from '../services/api';
import { computeLocalWellnessScore } from '../services/wellnessScore';

const WellnessContext = createContext();

const STORAGE_KEY = 'healthsnap_wellness_data_v1';
const ACTIVE_USER_KEY = 'healthsnap_active_user_email';

// Scoped storage: each account gets its own keys so users never see another account's data.
// When `email` is explicitly passed (including ''), it is used verbatim — no fallback to
// the global ACTIVE_USER_KEY. That global key only applies to implicit reads (loadState),
// so a stale tab can never write one account's data into another account's scope.
const scopedKey = (suffix, email) => {
  const e = (email === undefined ? (localStorage.getItem(ACTIVE_USER_KEY) || '') : (email || ''))
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_.@-]/g, '_');
  return e ? `${STORAGE_KEY}_${e}_${suffix}` : `${STORAGE_KEY}_${suffix}`;
};

const loadState = (suffix, fallback) => {
  try {
    const saved = localStorage.getItem(scopedKey(suffix));
    return saved ? JSON.parse(saved) : fallback;
  } catch {
    return fallback;
  }
};

const dateKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const timeToMinutes = (str) => {
  const m = String(str || '').trim().match(/^(\d{1,2}):(\d{2})\s*(am|pm)$/i);
  if (!m) return null;
  let h = parseInt(m[1], 10);
  const min = parseInt(m[2], 10);
  if (h === 12) h = 0;
  if (m[3].toLowerCase() === 'pm') h += 12;
  return h * 60 + min;
};

export function WellnessProvider({ children }) {
  // Session & Auth state
  const [authMode, setAuthMode] = useState(() => {
    return tokenStorage.get() ? 'backend' : 'demo';
  });
  const [isAuth, setIsAuth] = useState(() => {
    return !!tokenStorage.get();
  });
  // Resume the last active screen (kept per browser session) so reloading the
  // site while logged in returns you to the app instead of the sign-in page.
  const [activeView, setActiveView] = useState(() => {
    try {
      return sessionStorage.getItem('healthsnap_last_view') || 'landing';
    } catch {
      return 'landing';
    }
  });
  const [theme, setTheme] = useState('light');
  const [toastMessage, setToastMessage] = useState(null);

  // Wake-up reminder state
  const [wakeNotificationsEnabled, setWakeNotificationsEnabled] = useState(() => {
    return localStorage.getItem('healthsnap_wakeup_enabled') !== 'false';
  });
  const [wakeReminderActive, setWakeReminderActive] = useState(false);
  const [wakeReminderTime, setWakeReminderTime] = useState('');

  // Wake-up history (one entry per day)
  const [wakeHistory, setWakeHistory] = useState(() => {
    try {
      const saved = localStorage.getItem('healthsnap_wakeup_logs');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // Load initial state from localStorage (scoped per active user) or fallback to defaults.
  // A scoped session means a real account is active: fall back to EMPTY data so each
  // email starts with its own clean slate instead of the shared demo seed.
  const isScopedSession = () => !!localStorage.getItem(ACTIVE_USER_KEY);

  // The email this browser session is scoped to. Held in React state (not just the
  // global ACTIVE_USER_KEY) so this tab only ever reads/writes ITS account's keys,
  // even if another tab changes the global key.
  const [scopeEmail, setScopeEmail] = useState(() => {
    try { return localStorage.getItem(ACTIVE_USER_KEY) || ''; } catch { return ''; }
  });

  const [user, setUser] = useState(() => loadState('user', isScopedSession() ? EMPTY_USER : INITIAL_USER));

  const [wellnessScore, setWellnessScore] = useState(() => loadState('score', isScopedSession() ? EMPTY_WELLNESS_SCORE : INITIAL_WELLNESS_SCORE));

  // Today's steps and sleep are daily numbers: a signed-in account starts from empty and
  // gets today's real values from the server, never yesterday's cached copy.
  const signedInAtStart = () => isScopedSession() && !!tokenStorage.get();
  const [activity, setActivity] = useState(() => (
    signedInAtStart() ? EMPTY_ACTIVITY : loadState('activity', isScopedSession() ? EMPTY_ACTIVITY : INITIAL_ACTIVITY)
  ));

  const [sleep, setSleep] = useState(() => (
    signedInAtStart() ? EMPTY_SLEEP : loadState('sleep', isScopedSession() ? EMPTY_SLEEP : INITIAL_SLEEP)
  ));

  const [foodLogs, setFoodLogs] = useState(() => loadState('food', isScopedSession() ? EMPTY_FOOD_LOGS : INITIAL_FOOD_LOGS));

  const [journalEntries, setJournalEntries] = useState(() => loadState('journal', isScopedSession() ? EMPTY_JOURNAL_ENTRIES : INITIAL_JOURNAL_ENTRIES));

  const [patterns, setPatterns] = useState(() => loadState('patterns', isScopedSession() ? EMPTY_PATTERNS : INITIAL_PATTERNS));

  const [guidance, setGuidance] = useState(() => loadState('guidance', isScopedSession() ? EMPTY_GUIDANCE : INITIAL_GUIDANCE));

  const [notifications, setNotifications] = useState(() => loadState('notifications', isScopedSession() ? EMPTY_NOTIFICATIONS : INITIAL_NOTIFICATIONS));

  // Function to refresh all dashboard data from FastAPI backend
  // Each refresh gets a number; a slow older answer must never overwrite a newer one.
  const dashboardRequestRef = useRef(0);
  const lastScoreRef = useRef(null);      // score before the latest log, to tell the user what changed
  const showToastRef = useRef(() => {});  // assigned once showToast exists below

  // What the user should know after logging something in `area`.
  const scoreChangeMessage = (before, after, area, activityNow) => {
    const names = { activity: 'Activity', sleep: 'Sleep', nutrition: 'Meals', journal: 'Mood' };
    const weights = { activity: 30, sleep: 35, nutrition: 25, journal: 10 };
    if (before === null || before === undefined) return `📊 Wellness score is now ${after}`;
    const diff = after - before;
    if (diff !== 0) return `📊 Wellness score ${before} → ${after} (${diff > 0 ? '+' : ''}${diff})`;
    if (area === 'activity' && activityNow && activityNow.steps >= activityNow.goal) {
      return `📊 Score stays at ${after} - you already reached your step goal, so extra steps add nothing`;
    }
    return `📊 Score stays at ${after} - ${names[area] || 'this'} is ${weights[area] || 'part'}% of it and counts the last 7 days, so one log moves it only a little`;
  };

  // A save that did not reach the server must not look like it worked: say so,
  // then reload what the server really has so the screen and the score agree with it.
  const reportSaveFailure = (what, err) => {
    const expired = err?.status === 401 || err?.status === 403;
    showToastRef.current(
      expired
        ? `⚠️ Couldn't save your ${what} - please sign in again`
        : `⚠️ Couldn't save your ${what} (${err?.message || 'server error'}). Please try again.`
    );
    if (!expired) setTimeout(() => refreshDashboardFromBackend(), 300);
  };

  const refreshDashboardFromBackend = useCallback(async (opts = {}) => {
    if (!tokenStorage.get()) return;
    const requestId = ++dashboardRequestRef.current;
    try {
      const data = await api.dashboard.get();
      if (requestId !== dashboardRequestRef.current) return;
      if (data) {
        if (data.user) {
          setUser(prev => ({
            ...prev,
            id: data.user.id,
            name: data.user.full_name,
            email: data.user.email,
            avatar: data.user.avatar_url || prev.avatar,
            goals: data.user.goals?.length ? data.user.goals : prev.goals,
            settings: data.user.settings && Object.keys(data.user.settings).length ? data.user.settings : prev.settings
          }));
        }
        const newScore = data.wellnessScore?.score ?? 0;
        if (opts.announce) {
          showToastRef.current(scoreChangeMessage(lastScoreRef.current, newScore, opts.announce, data.activity));
        }
        lastScoreRef.current = newScore;
        setWellnessScore(data.wellnessScore || EMPTY_WELLNESS_SCORE);
        setActivity(data.activity || EMPTY_ACTIVITY);
        setSleep(data.sleep || EMPTY_SLEEP);
        setFoodLogs(Array.isArray(data.foodLogs) ? data.foodLogs : EMPTY_FOOD_LOGS);
        setJournalEntries(Array.isArray(data.journalEntries) ? data.journalEntries : EMPTY_JOURNAL_ENTRIES);
        setPatterns(Array.isArray(data.patterns) ? data.patterns : EMPTY_PATTERNS);
        setGuidance(Array.isArray(data.guidance) ? data.guidance : EMPTY_GUIDANCE);
        setNotifications(Array.isArray(data.notifications) ? data.notifications : EMPTY_NOTIFICATIONS);
      }
    } catch (err) {
      console.warn("Could not load dashboard from backend:", err.message);
    }
  }, []);

  // When the calendar day changes while the app is open (or a phone wakes up the next
  // morning), reload today's numbers instead of leaving yesterday's on screen.
  const lastDayRef = useRef(dateKey(new Date()));
  const [, setDayTick] = useState(0);
  useEffect(() => {
    const checkNewDay = () => {
      const today = dateKey(new Date());
      if (today === lastDayRef.current) return;
      lastDayRef.current = today;
      setDayTick(t => t + 1);                      // re-render so every "today" filter moves on
      if (tokenStorage.get()) refreshDashboardFromBackend();
    };
    const timer = setInterval(checkNewDay, 30000);
    document.addEventListener('visibilitychange', checkNewDay);
    window.addEventListener('focus', checkNewDay);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', checkNewDay);
      window.removeEventListener('focus', checkNewDay);
    };
  }, [refreshDashboardFromBackend]);

  // Check auth session on startup
  useEffect(() => {
    if (!tokenStorage.get()) return;
    let cancelled = false;

    const onSignedIn = (u) => {
      setIsAuth(true);
      setAuthMode('backend');
      if (u?.email) {
        localStorage.setItem(ACTIVE_USER_KEY, u.email.trim().toLowerCase());
        setScopeEmail(u.email.trim().toLowerCase());
      }
      // Return to the app so reloading doesn't drop the user on the sign-in page.
      setActiveView(prev => (prev === 'landing' ? 'dashboard' : prev));
      refreshDashboardFromBackend();
    };

    // The free server sleeps when nobody uses it and takes up to a minute to wake. Keep the
    // user signed in and keep trying, instead of dropping them into the signed-out demo view.
    const RETRY_WAITS_MS = [2000, 4000, 8000, 12000, 15000, 20000];
    const checkSession = async () => {
      for (let attempt = 0; ; attempt++) {
        try {
          const u = await api.auth.getMe();
          if (!cancelled) onSignedIn(u);
          return;
        } catch (err) {
          if (cancelled) return;
          const status = err?.status;
          if (status === 401 || status === 403) {
            // Token genuinely invalid or expired
            tokenStorage.clear();
            setIsAuth(false);
            setAuthMode('demo');
            return;
          }
          // Backend unreachable or waking up: stay signed in with cached data and retry.
          setIsAuth(true);
          if (attempt >= RETRY_WAITS_MS.length) {
            console.warn("Backend still unreachable; staying signed in with cached data:", err.message);
            setAuthMode('demo');
            return;
          }
          await new Promise(r => setTimeout(r, RETRY_WAITS_MS[attempt]));
        }
      }
    };
    checkSession();
    return () => { cancelled = true; };
  }, [refreshDashboardFromBackend]);

  // Sync to localStorage (scoped to THIS session's email so another tab/account
  // signing in can never cause one account's data to overwrite another's keys)
  useEffect(() => {
    try {
      localStorage.setItem(scopedKey('user', scopeEmail), JSON.stringify(user));
      localStorage.setItem(scopedKey('score', scopeEmail), JSON.stringify(wellnessScore));
      localStorage.setItem(scopedKey('activity', scopeEmail), JSON.stringify(activity));
      localStorage.setItem(scopedKey('sleep', scopeEmail), JSON.stringify(sleep));
      localStorage.setItem(scopedKey('food', scopeEmail), JSON.stringify(foodLogs));
      localStorage.setItem(scopedKey('journal', scopeEmail), JSON.stringify(journalEntries));
      localStorage.setItem(scopedKey('patterns', scopeEmail), JSON.stringify(patterns));
      localStorage.setItem(scopedKey('guidance', scopeEmail), JSON.stringify(guidance));
      localStorage.setItem(scopedKey('notifications', scopeEmail), JSON.stringify(notifications));
    } catch (e) {
      console.warn("Unable to save to localStorage:", e);
    }
  }, [user, wellnessScore, activity, sleep, foodLogs, journalEntries, patterns, guidance, notifications, scopeEmail]);

  // Demo mode has no backend, so derive the score from the sample data the user
  // is looking at instead of showing a fixed seed value. Signed-in sessions (or a
  // cached session whose backend is temporarily unreachable) keep the real score.
  useEffect(() => {
    if (authMode !== 'demo' || tokenStorage.get()) return;
    const computed = computeLocalWellnessScore({ activity, sleep, foodLogs, journalEntries });
    setWellnessScore(prev => {
      if (
        prev &&
        prev.score === computed.score &&
        prev.status === computed.status &&
        JSON.stringify(prev.subScores) === JSON.stringify(computed.subScores)
      ) {
        return prev;
      }
      return computed;
    });
  }, [authMode, activity, sleep, foodLogs, journalEntries]);

  // Remember the current screen while logged in so a reload resumes there.
  useEffect(() => {
    try {
      if (activeView && activeView !== 'landing') {
        sessionStorage.setItem('healthsnap_last_view', activeView);
      }
    } catch (e) {
      // sessionStorage unavailable — ignore
    }
  }, [activeView]);

  // Apply theme to document
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  // Daily reset: at the start of each new day, clear daily metrics (steps, sleep,
  // food, journal, score) so every day starts fresh. Scoped per account (and
  // skipped for demo mode so the sample seed stays intact). Profile/goals persist.
  const runDailyResetCheck = useCallback(() => {
    if (authMode !== 'backend' || !user?.email) return;
    const today = dateKey(new Date());
    const lastReset = localStorage.getItem(scopedKey('lastResetDate', user.email)) || '';
    if (lastReset === today) return;
    localStorage.setItem(scopedKey('lastResetDate', user.email), today);
    // First ever visit on this browser: there is nothing from "yesterday" to reset.
    if (!lastReset) return;
    setActivity(EMPTY_ACTIVITY);
    setSleep(EMPTY_SLEEP);
    setFoodLogs(EMPTY_FOOD_LOGS);
    setJournalEntries(EMPTY_JOURNAL_ENTRIES);
    setWellnessScore(EMPTY_WELLNESS_SCORE);
    setPatterns(EMPTY_PATTERNS);
    setNotifications(EMPTY_NOTIFICATIONS);
    showToast("🌅 New day! Daily metrics reset for a fresh start.");
  }, [authMode, user?.email]);

  // Run the daily reset on mount, whenever the active account changes (login), and
  // periodically so an app left open across midnight also resets.
  useEffect(() => {
    runDailyResetCheck();
  }, [runDailyResetCheck]);

  useEffect(() => {
    const interval = setInterval(runDailyResetCheck, 60000);
    return () => clearInterval(interval);
  }, [runDailyResetCheck]);

  // Switch storage + state scope when a different account signs in.
  // Each email loads only its own saved data; brand-new accounts start empty.
  const switchUserScope = useCallback((email) => {
    if (email) {
      const e = email.trim().toLowerCase();
      localStorage.setItem(ACTIVE_USER_KEY, e);
      // Self-heal: if the saved data under this email actually belongs to a
      // different account (corruption from an earlier version), wipe it so no
      // other email's data can ever show up for the account that just signed in.
      const storedUser = loadState('user', null);
      if (storedUser && typeof storedUser === 'object' && storedUser.email &&
          String(storedUser.email).trim().toLowerCase() !== e) {
        ['user', 'score', 'activity', 'sleep', 'food', 'journal', 'patterns', 'guidance', 'notifications']
          .forEach(suffix => localStorage.removeItem(scopedKey(suffix, e)));
      }
      setScopeEmail(e);
    } else {
      localStorage.removeItem(ACTIVE_USER_KEY);
      setScopeEmail('');
    }
    setUser(loadState('user', EMPTY_USER));
    setWellnessScore(loadState('score', EMPTY_WELLNESS_SCORE));
    setActivity(loadState('activity', EMPTY_ACTIVITY));
    setSleep(loadState('sleep', EMPTY_SLEEP));
    setFoodLogs(loadState('food', EMPTY_FOOD_LOGS));
    setJournalEntries(loadState('journal', EMPTY_JOURNAL_ENTRIES));
    setPatterns(loadState('patterns', EMPTY_PATTERNS));
    setGuidance(loadState('guidance', EMPTY_GUIDANCE));
    setNotifications(loadState('notifications', EMPTY_NOTIFICATIONS));
  }, []);

  const pushWakeEntry = (entry) => {
    setWakeHistory(prev => [entry, ...prev.filter(e => e.date !== entry.date)].slice(0, 30));
  };

  useEffect(() => {
    try {
      localStorage.setItem('healthsnap_wakeup_logs', JSON.stringify(wakeHistory));
    } catch (e) {
      console.warn("Unable to save wake-up history:", e);
    }
  }, [wakeHistory]);

  // Wake-up reminder scheduler: checks every 30s while the app is open
  useEffect(() => {
    if (!wakeNotificationsEnabled) return;

    const checkWakeUp = () => {
      const match = String(sleep.wakeUp || '').trim().match(/^(\d{1,2}):(\d{2})\s*(am|pm)$/i);
      if (!match) return;
      let hour = parseInt(match[1], 10);
      const minute = parseInt(match[2], 10);
      if (hour === 12) hour = 0;
      if (match[3].toLowerCase() === 'pm') hour += 12;

      const now = new Date();
      const todayKey = dateKey(now);
      const wakeToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, minute, 0);
      const windowEnd = new Date(wakeToday.getTime() + 3 * 60 * 60 * 1000);

      // Mark as missed if the wake-up window has passed without confirmation
      if (now > windowEnd && localStorage.getItem('healthsnap_wakeup_date') !== todayKey) {
        if (localStorage.getItem('healthsnap_missed_date') !== todayKey) {
          localStorage.setItem('healthsnap_missed_date', todayKey);
          const snoozes = todayKey === localStorage.getItem('healthsnap_snooze_date')
            ? Number(localStorage.getItem('healthsnap_snooze_count') || '0')
            : 0;
          pushWakeEntry({
            date: todayKey,
            scheduled: String(sleep.wakeUp || ''),
            actual: null,
            differenceMin: null,
            lateMin: null,
            earlyMin: null,
            onTime: false,
            missed: true,
            snoozes,
            recordedAt: now.toISOString()
          });
        }
        return;
      }

      if (now < wakeToday || now > windowEnd) return;

      // Already confirmed today
      if (localStorage.getItem('healthsnap_wakeup_date') === todayKey) return;

      let forceDue = false;
      const snoozeUntil = localStorage.getItem('healthsnap_snooze_until');
      if (snoozeUntil) {
        if (now.getTime() < Number(snoozeUntil)) return;
        localStorage.removeItem('healthsnap_snooze_until');
        forceDue = true;
      }

      // Already showed the reminder today (and wasn't snoozed)
      if (!forceDue && localStorage.getItem('healthsnap_asked_date') === todayKey) return;

      localStorage.setItem('healthsnap_asked_date', todayKey);
      setWakeReminderActive(true);
      setWakeReminderTime(sleep.wakeUp);

      setNotifications(prev => [
        {
          id: `wakeup-${Date.now()}`,
          type: 'wakeup',
          title: '⏰ Wake-Up Reminder',
          message: `It's around ${sleep.wakeUp}. Tap "I'm awake" in the reminder to start your day!`,
          time: 'Now',
          read: false,
          icon: 'Bell'
        },
        ...prev
      ]);

      try {
        if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          new Notification('Good morning! 🌅', {
            body: `Your wake-up time (${sleep.wakeUp}) has arrived. Open HealthSnap to log your wake-up.`,
            tag: 'healthsnap-wakeup'
          });
        }
      } catch (e) {
        console.warn("Browser notification failed:", e.message);
      }
    };

    checkWakeUp();
    const intervalId = setInterval(checkWakeUp, 30000);
    return () => clearInterval(intervalId);
  }, [wakeNotificationsEnabled, sleep.wakeUp]);

  const toastTimerRef = useRef(null);
  const showToast = (msg) => {
    setToastMessage(msg);
    // Restart the timer so an older toast can never hide a newer one.
    clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToastMessage(null);
    }, 4500);
  };
  showToastRef.current = showToast;

  const toggleTheme = () => {
    setTheme(prev => (prev === 'light' ? 'dark' : 'light'));
  };

  // Add Food Log (connected to backend if authenticated)
  const addFoodLog = async (meal) => {
    const newLog = {
      id: `food-${Date.now()}`,
      date: dateKey(new Date()),
      timestamp: 'Just now',
      title: meal.name || meal.title,
      calories: meal.calories,
      protein: meal.protein,
      carbs: meal.carbs,
      fat: meal.fat,
      status: meal.category || 'Nutrient Balanced'
    };
    setFoodLogs(prev => [newLog, ...prev]);

    showToast(`📸 ${meal.name || meal.title || 'Meal'} logged to food diary!`);

    if (authMode === 'backend') {
      try {
        await api.food.logMeal({
          title: meal.name || meal.title,
          category: meal.category || 'Balanced Meal',
          image_url: /^https?:\/\//.test(meal.image || '') && meal.image.length <= 500 ? meal.image : null,
          calories: meal.calories,
          protein: meal.protein,
          carbs: meal.carbs,
          fat: meal.fat,
          fiber: meal.fiber,
          status: meal.category || 'Nutrient Balanced',
          detected_items: meal.detectedItems || [],
          suggestion: meal.suggestion || ''
        });
        await refreshDashboardFromBackend({ announce: 'nutrition' });
      } catch (e) {
        console.warn("Backend food log sync failed:", e.message);
        reportSaveFailure("meal", e);
      }
    }
  };

  // Add Journal Entry (connected to backend if authenticated)
  const addJournalEntry = async (entry) => {
    const newEntry = {
      id: `journal-${Date.now()}`,
      date: dateKey(new Date()),
      timestamp: 'Just now',
      ...entry
    };
    setJournalEntries(prev => [newEntry, ...prev]);

    setNotifications(prev => [
      {
        id: `notif-${Date.now()}`,
        type: 'journal',
        title: 'Wellness Log Recorded',
        message: `Logged: feeling ${entry.feeling} with ${entry.severity} severity notes.`,
        time: 'Just now',
        read: false,
        icon: 'FileText'
      },
      ...prev
    ]);

    showToast("📝 Wellness entry recorded successfully!");

    if (authMode === 'backend') {
      try {
        await api.wellness.createSelfReport({
          feeling: entry.feeling,
          feeling_emoji: entry.feelingEmoji || '🙂',
          symptoms: entry.symptoms,
          severity: entry.severity,
          duration: entry.duration,
          notes: entry.notes
        });
        await refreshDashboardFromBackend({ announce: 'journal' });
      } catch (e) {
        console.warn("Backend self-report sync failed:", e.message);
        reportSaveFailure("check-in", e);
      }
    }
  };

  // Add Voice Log (connected to backend if authenticated)
  const addVoiceLog = async (transcript, understanding) => {
    const newEntry = {
      id: `voice-${Date.now()}`,
      timestamp: 'Just now',
      feeling: understanding.mood || 'Tired',
      feelingEmoji: understanding.mood === 'Energized' ? '⚡' : '🥱',
      symptoms: transcript,
      severity: understanding.stressLevel === 'Low' ? 'Mild' : 'Moderate',
      duration: 'Logged via Voice',
      notes: `AI Extracted Tags: Energy: ${understanding.energy || 'Normal'}, Sleep: ${understanding.sleep || 'Noted'}`
    };
    setJournalEntries(prev => [newEntry, ...prev]);

    showToast("🎤 Voice log analyzed and added to wellness history!");

    if (authMode === 'backend') {
      try {
        await api.voice.transcribe({
          transcript,
          autoSaveJournal: true
        });
        await refreshDashboardFromBackend({ announce: 'journal' });
      } catch (e) {
        console.warn("Backend voice sync failed:", e.message);
        reportSaveFailure("voice note", e);
      }
    }
  };

  // Log / update last night sleep (connected to backend if authenticated)
  const logSleep = async (data) => {
    const hours = Math.max(0, Math.min(24, data.hours ?? sleep.hours));
    const h = Math.floor(hours);
    const m = Math.round((hours - h) * 60);
    const durationStr = `${h}h ${String(m).padStart(2, '0')}m`;
    const quality = data.quality || sleep.quality;
    const efficiency = data.efficiency ?? sleep.efficiency;
    const deepSleep = data.deepSleep || sleep.deepSleep;
    const remSleep = data.remSleep || sleep.remSleep;
    const lightSleep = data.lightSleep || sleep.lightSleep;

    setSleep(prev => {
      const weeklyData = (prev.weeklyData || []).map((d, i) => {
        if (i === prev.weeklyData.length - 1) {
          return { ...d, hours: Math.round(hours * 100) / 100, duration: durationStr, quality };
        }
        return d;
      });
      return {
        ...prev,
        hours: Math.round(hours * 100) / 100,
        lastNightDuration: durationStr,
        quality,
        efficiency,
        ...(data.bedtime ? { bedtime: data.bedtime } : {}),
        ...(data.wakeUp ? { wakeUp: data.wakeUp } : {}),
        deepSleep,
        remSleep,
        lightSleep,
        weeklyData
      };
    });

    showToast(`🌙 Sleep updated: ${durationStr}`);

    if (authMode === 'backend') {
      try {
        await api.sleep.log({
          hours,
          duration_str: durationStr,
          quality,
          efficiency,
          deep_sleep: deepSleep,
          rem_sleep: remSleep,
          light_sleep: lightSleep
        });
        await refreshDashboardFromBackend({ announce: 'sleep' });
      } catch (e) {
        console.warn("Backend sleep sync failed:", e.message);
        reportSaveFailure("sleep", e);
      }
    }
  };

  // Wake-up reminder controls
  const enableWakeNotifications = async () => {
    try {
      if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
        await Notification.requestPermission();
      }
    } catch (e) {
      console.warn("Notification permission request failed:", e.message);
    }
    localStorage.setItem('healthsnap_wakeup_enabled', 'true');
    setWakeNotificationsEnabled(true);
    showToast('⏰ Wake-up reminders enabled.');
  };

  const disableWakeNotifications = () => {
    localStorage.setItem('healthsnap_wakeup_enabled', 'false');
    setWakeNotificationsEnabled(false);
    setWakeReminderActive(false);
    localStorage.removeItem('healthsnap_snooze_until');
    showToast('Wake-up reminders turned off.');
  };

  const logWakeUp = () => {
    setWakeReminderActive(false);
    const now = new Date();
    const timeLabel = now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    const scheduled = String(sleep.wakeUp || timeLabel);
    const actualMin = now.getHours() * 60 + now.getMinutes();
    const schedMin = timeToMinutes(scheduled);
    const todayKey = dateKey(now);
    const snoozes = todayKey === localStorage.getItem('healthsnap_snooze_date')
      ? Number(localStorage.getItem('healthsnap_snooze_count') || '0')
      : 0;

    localStorage.setItem('healthsnap_wakeup_date', todayKey);
    localStorage.removeItem('healthsnap_snooze_until');
    localStorage.removeItem('healthsnap_asked_date');
    localStorage.removeItem('healthsnap_missed_date');
    localStorage.removeItem('healthsnap_snooze_count');
    localStorage.removeItem('healthsnap_snooze_date');

    const diff = schedMin === null ? null : actualMin - schedMin;
    pushWakeEntry({
      date: todayKey,
      scheduled,
      actual: timeLabel,
      differenceMin: diff,
      lateMin: diff !== null && diff > 15 ? diff : null,
      earlyMin: diff !== null && diff < 0 ? -diff : null,
      onTime: diff !== null && diff >= -15 && diff <= 15,
      missed: false,
      snoozes,
      recordedAt: now.toISOString()
    });

    setNotifications(prev => [
      {
        id: `wakeup-logged-${Date.now()}`,
        type: 'wakeup',
        title: '🌅 Wake-Up Logged',
        message: `You logged your wake-up at ${timeLabel}${diff !== null && diff > 15 ? ` — ${diff} minutes late` : ''}. Great start to your day!`,
        time: 'Now',
        read: false,
        icon: 'Sun'
      },
      ...prev
    ]);
    showToast(`🌅 Good morning! Wake-up logged at ${timeLabel}.`);
  };

  const snoozeWakeUp = (minutes = 10) => {
    setWakeReminderActive(false);
    const todayKey = dateKey(new Date());
    const count = todayKey === localStorage.getItem('healthsnap_snooze_date')
      ? Number(localStorage.getItem('healthsnap_snooze_count') || '0')
      : 0;
    localStorage.setItem('healthsnap_snooze_date', todayKey);
    localStorage.setItem('healthsnap_snooze_count', String(count + 1));
    localStorage.setItem('healthsnap_snooze_until', String(Date.now() + minutes * 60 * 1000));
    showToast(`😴 Snoozed. I'll remind you again in ${minutes} minutes.`);
  };

  // Quick activity adder
  const logQuickSteps = async (stepAmount) => {
    const prev = activity || EMPTY_ACTIVITY;
    const newSteps = prev.steps + stepAmount;
    const newPercent = Math.min(100, Math.round((newSteps / Math.max(1, prev.goal)) * 100));
    const newMin = prev.activeMinutes + Math.round(stepAmount / 100);
    const newKm = parseFloat((prev.distanceKm + (stepAmount * 0.00075)).toFixed(1));
    const newCal = prev.caloriesBurned + Math.round(stepAmount * 0.04);

    setActivity({
      ...prev,
      steps: newSteps,
      percentAchieved: newPercent,
      activeMinutes: newMin,
      distanceKm: newKm,
      caloriesBurned: newCal
    });

    showToast(`🏃 Added +${stepAmount.toLocaleString()} steps! Keep moving!`);

    if (authMode === 'backend') {
      try {
        await api.activity.log({
          steps: newSteps,
          goal: prev.goal,
          active_minutes: newMin,
          distance_km: newKm,
          calories_burned: newCal
        });
        await refreshDashboardFromBackend({ announce: 'activity' });
      } catch (e) {
        console.warn("Backend activity sync failed:", e.message);
        reportSaveFailure("steps", e);
      }
    }
  };

  // Toggle habit checkbox
  const toggleGuidanceHabit = (id) => {
    setGuidance(prev =>
      prev.map(item =>
        item.id === id ? { ...item, completed: !item.completed } : item
      )
    );
    showToast("✨ Wellness habit progress updated!");
  };

  // Mark single notification read
  const markNotificationRead = (id) => {
    setNotifications(prev =>
      prev.map(n => (n.id === id ? { ...n, read: true } : n))
    );
  };

  // Mark all notifications read
  const markAllNotificationsRead = () => {
    setNotifications(prev => prev.map(n => ({ ...n, read: true })));
    showToast("All notifications marked as read.");
  };

  // Update user goals
  const updateGoals = async (newGoals) => {
    setUser(prev => ({
      ...prev,
      goals: newGoals
    }));
    showToast("Wellness goals updated.");

    if (authMode === 'backend') {
      try {
        await api.users.updateProfile({ goals: newGoals });
      } catch (e) {
        console.warn("Backend goals sync failed:", e.message);
      }
    }
  };

  // Reset to default seed
  const resetToDefaultData = () => {
    setUser(INITIAL_USER);
    setWellnessScore(INITIAL_WELLNESS_SCORE);
    setActivity(INITIAL_ACTIVITY);
    setSleep(INITIAL_SLEEP);
    setFoodLogs(INITIAL_FOOD_LOGS);
    setJournalEntries(INITIAL_JOURNAL_ENTRIES);
    setPatterns(INITIAL_PATTERNS);
    setGuidance(INITIAL_GUIDANCE);
    setNotifications(INITIAL_NOTIFICATIONS);
    localStorage.clear();
    showToast("🔄 Data reset to pristine demo values.");
  };

  // Logout function
  const logout = async () => {
    if (authMode === 'backend') {
      try { await api.auth.logout(); } catch (err) { console.warn("Backend logout failed:", err); }
    }
    tokenStorage.clear();
    localStorage.removeItem(ACTIVE_USER_KEY);
    sessionStorage.removeItem('healthsnap_last_view');
    setScopeEmail('');
    setIsAuth(false);
    setAuthMode('demo');
    setUser(INITIAL_USER);
    setWellnessScore(INITIAL_WELLNESS_SCORE);
    setActivity(INITIAL_ACTIVITY);
    setSleep(INITIAL_SLEEP);
    setFoodLogs(INITIAL_FOOD_LOGS);
    setJournalEntries(INITIAL_JOURNAL_ENTRIES);
    setPatterns(INITIAL_PATTERNS);
    setGuidance(INITIAL_GUIDANCE);
    setNotifications(INITIAL_NOTIFICATIONS);
    setActiveView('landing');
    showToast("Logged out successfully.");
  };

  // Permanently delete account & associated local data
  const deleteAccount = async () => {
    if (authMode === 'backend') {
      try {
        await api.users.deleteAccount();
      } catch (err) {
        // Keep the session and local data: the account still exists on the server.
        console.warn("Account deletion failed:", err);
        showToast(`Could not delete your account: ${err.message || 'please try again.'}`);
        return false;
      }
    }
    tokenStorage.clear();
    // Wipe only the current account's scoped data; other accounts stay intact
    const activeEmail = localStorage.getItem(ACTIVE_USER_KEY);
    if (activeEmail) {
      localStorage.removeItem(ACTIVE_USER_KEY);
      ['user', 'score', 'activity', 'sleep', 'food', 'journal', 'patterns', 'guidance', 'notifications']
        .forEach(suffix => localStorage.removeItem(scopedKey(suffix, activeEmail)));
    } else {
      localStorage.clear();
    }
    setScopeEmail('');
    sessionStorage.removeItem('healthsnap_last_view');
    setIsAuth(false);
    setAuthMode('demo');
    setUser(INITIAL_USER);
    setActiveView('landing');
    showToast("Account and stored data have been permanently removed.");
    return true;
  };

  // Export data as JSON file download
  const exportData = () => {
    const exportBundle = {
      exportedAt: new Date().toISOString(),
      user,
      wellnessScore,
      activity,
      sleep,
      foodLogs,
      journalEntries,
      patterns,
      guidance,
      disclaimer: "HealthSnap is for health awareness and habit improvement only. Not medical diagnostic data."
    };
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(exportBundle, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute("href", dataStr);
    downloadAnchor.setAttribute("download", `HealthSnap_Wellness_Export_${new Date().toISOString().slice(0, 10)}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
    showToast("📥 Exported your complete wellness dataset as JSON.");
  };

  return (
    <WellnessContext.Provider
      value={{
        user,
        setUser,
        wellnessScore,
        activity,
        sleep,
        foodLogs,
        journalEntries,
        patterns,
        setPatterns,
        guidance,
        notifications,
        isAuth,
        setIsAuth,
        authMode,
        setAuthMode,
        switchUserScope,
        activeView,
        setActiveView,
        theme,
        toggleTheme,
        toastMessage,
        showToast,
        addFoodLog,
        addJournalEntry,
        addVoiceLog,
        logQuickSteps,
        logSleep,
        wakeNotificationsEnabled,
        enableWakeNotifications,
        disableWakeNotifications,
        wakeReminderActive,
        wakeReminderTime,
        wakeHistory,
        logWakeUp,
        snoozeWakeUp,
        toggleGuidanceHabit,
        markNotificationRead,
        markAllNotificationsRead,
        updateGoals,
        resetToDefaultData,
        logout,
        deleteAccount,
        exportData,
        refreshDashboardFromBackend
      }}
    >
      {children}
    </WellnessContext.Provider>
  );
}

export function useWellness() {
  const context = useContext(WellnessContext);
  if (!context) {
    throw new Error('useWellness must be used within a WellnessProvider');
  }
  return context;
}
