/**
 * Demo-mode wellness score.
 *
 * Signed-in accounts get their score computed on the backend from their real
 * logs (see backend/app/services/wellness_score.py). Demo mode never talks to
 * the API, so this applies the SAME rules to the local sample data:
 *
 *   activity 30% - steps and active minutes against their goals
 *   sleep    35% - distance from the 7-9 hour range, plus reported quality
 *   nutrition 25% - macro balance of logged meals
 *   journal  10% - how check-ins feel
 *
 * Each sub-score is 75% how well the person did and 25% how many of the last 7
 * days they logged. Areas with no data are skipped and the rest are re-weighted.
 * Keep the numbers here in step with the backend file.
 */

const WINDOW_DAYS = 7;
const WEIGHTS = { activity: 0.3, sleep: 0.35, nutrition: 0.25, journal: 0.1 };

const QUALITY = { optimal: 100, excellent: 100, great: 100, good: 90, fair: 70, okay: 70, poor: 50, bad: 40 };
const SEVERITY = { mild: 100, moderate: 75, high: 50, severe: 40 };
const POSITIVE = new Set([
  'great', 'good', 'energized', 'energised', 'energetic', 'calm', 'refreshed', 'fresh',
  'happy', 'well', 'positive', 'rested', 'relaxed'
]);
const NEGATIVE = new Set([
  'tired', 'stressed', 'anxious', 'sick', 'unwell', 'sad', 'irritable', 'pain', 'pains',
  'painful', 'headache', 'headaches', 'fatigue', 'fatigued', 'exhausted', 'drained',
  'bad', 'awful', 'terrible', 'dizzy', 'nauseous', 'worried'
]);
const NEGATORS = new Set(['not', 'no', 'never', 'without', 'hardly', 'barely', 'aint']);

const clamp = (v, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));
// Halves round up, exactly like the backend.
const round = (v) => Math.floor(v + 0.5);

const mean = (values) => {
  const present = values.filter((v) => v !== null && v !== undefined);
  return present.length ? present.reduce((a, b) => a + b, 0) / present.length : null;
};

const rangeScore = (value, lo, hi, penalty = 3) => {
  if (value === null || value === undefined) return null;
  if (value < lo) return clamp(100 - (lo - value) * penalty);
  if (value > hi) return clamp(100 - (value - hi) * penalty);
  return 100;
};

// How well the person did (0-100) combined with how often they logged (days of 7).
const blend = (performance, daysLogged) => {
  if (performance === null) return null;
  const consistency = clamp(daysLogged / WINDOW_DAYS, 0, 1) * 100;
  return round(0.75 * performance + 0.25 * consistency);
};

const sleepDurationScore = (hours) => {
  if (hours >= 7 && hours <= 9) return 100;
  if (hours < 7) return clamp(100 - (7 - hours) * 25);
  return clamp(100 - (hours - 9) * 15);
};

// Whole words only ("painting" is not "pain"); a nearby "not"/"no"/"n't" flips the meaning.
const feelingScore = (feeling) => {
  const text = String(feeling || '').toLowerCase().replace(/\u2019/g, "'");
  const tokens = text.match(/[a-z]+(?:'[a-z]+)?/g) || [];
  let positive = 0;
  let negative = 0;
  tokens.forEach((token, i) => {
    let sentiment;
    if (POSITIVE.has(token)) sentiment = 1;
    else if (NEGATIVE.has(token) || (token === 'low' && tokens[i + 1] === 'energy')) sentiment = -1;
    else return;
    const before = tokens.slice(Math.max(0, i - 2), i);
    if (before.some((t) => NEGATORS.has(t) || t.endsWith("n't"))) sentiment = -sentiment;
    if (sentiment > 0) positive += 1;
    else negative += 1;
  });
  if (negative && negative >= positive) return 55;
  if (positive) return 100;
  return 75;
};

// How many days ago an entry was logged (0 = today); entries older than the window are dropped.
const daysAgo = (entry) => {
  if (/^\d{4}-\d{2}-\d{2}$/.test(entry.date || '')) {
    const now = new Date();
    const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    const [y, m, d] = entry.date.split('-').map(Number);
    return Math.round((today - Date.UTC(y, m - 1, d)) / 86400000);
  }
  const stamp = String(entry.timestamp || '').toLowerCase();
  if (stamp.startsWith('yesterday')) return 1;
  const ago = stamp.match(/(\d+)\s*days?\s*ago/);
  return ago ? Number(ago[1]) : 0;
};

const inWindow = (entries) =>
  (entries || []).map((e) => ({ e, ago: daysAgo(e) })).filter(({ ago }) => ago >= 0 && ago < WINDOW_DAYS);

const activitySub = (activity) => {
  if (!activity) return null;
  const goal = Math.max(1, Number(activity.goal) || 8000);
  const activeGoal = Math.max(1, Number(activity.activeGoal) || 60);
  // Earlier days from the weekly chart; the last bar is today, replaced by today's live numbers.
  const earlier = Array.isArray(activity.weeklyData) ? activity.weeklyData.slice(0, -1) : [];
  const days = [
    ...earlier.map((d) => ({ steps: Number(d.steps) || 0, active: Number(d.activeMin) || 0 })),
    { steps: Number(activity.steps) || 0, active: Number(activity.activeMinutes) || 0 }
  ].filter((d) => d.steps > 0 || d.active > 0);
  if (!days.length) return null;
  const performance = mean(
    days.map((d) => 100 * (0.6 * Math.min(1, d.steps / goal) + 0.4 * Math.min(1, d.active / activeGoal)))
  );
  return blend(performance, days.length);
};

const sleepSub = (sleep) => {
  if (!sleep) return null;
  const earlier = Array.isArray(sleep.weeklyData) ? sleep.weeklyData.slice(0, -1) : [];
  const nights = [
    ...earlier.map((d) => ({ hours: Number(d.hours) || 0, quality: d.quality })),
    { hours: Number(sleep.hours) || 0, quality: sleep.quality }
  ].filter((n) => n.hours > 0);
  if (!nights.length) return null;
  const performance = mean(
    nights.map((n) => {
      const quality = QUALITY[String(n.quality || '').trim().toLowerCase()] ?? 80;
      return 0.85 * sleepDurationScore(n.hours) + 0.15 * quality;
    })
  );
  return blend(performance, nights.length);
};

const nutritionSub = (foodLogs) => {
  const recent = inWindow(foodLogs);
  const scores = recent
    .map(({ e }) => {
      const p = (Number(e.protein) || 0) * 4;
      const c = (Number(e.carbs) || 0) * 4;
      const f = (Number(e.fat) || 0) * 9;
      const total = p + c + f;
      if (total <= 0) return null;
      return mean([
        rangeScore((p / total) * 100, 15, 35),
        rangeScore((c / total) * 100, 45, 60),
        rangeScore((f / total) * 100, 20, 35)
      ]);
    })
    .filter((v) => v !== null);
  if (!scores.length) return null;
  return blend(mean(scores), new Set(recent.map(({ ago }) => ago)).size);
};

const journalSub = (entries) => {
  const recent = inWindow(entries);
  if (!recent.length) return null;
  const performance = mean(
    recent.map(({ e }) => {
      const severity = SEVERITY[String(e.severity || '').trim().toLowerCase()] ?? 80;
      return 0.7 * feelingScore(e.feeling) + 0.3 * severity;
    })
  );
  return blend(performance, new Set(recent.map(({ ago }) => ago)).size);
};

const statusFor = (score) => {
  if (score >= 85) return 'Excellent';
  if (score >= 70) return 'Good';
  if (score >= 55) return 'Fair';
  return 'Needs Attention';
};

export function computeLocalWellnessScore({ activity, sleep, foodLogs, journalEntries }) {
  const components = {
    activity: activitySub(activity),
    sleep: sleepSub(sleep),
    nutrition: nutritionSub(foodLogs),
    journal: journalSub(journalEntries)
  };

  const available = Object.entries(components).filter(([, v]) => v !== null);
  if (!available.length) {
    return {
      score: 0,
      max: 100,
      status: 'Getting Started',
      trend: 'Start tracking today',
      subScores: { activity: 0, sleep: 0, nutrition: 0, journal: 0 },
      components
    };
  }

  const totalWeight = available.reduce((sum, [key]) => sum + WEIGHTS[key], 0);
  const score = round(available.reduce((sum, [key, value]) => sum + value * WEIGHTS[key], 0) / totalWeight);

  return {
    score,
    max: 100,
    status: statusFor(score),
    trend: 'Based on your recent logs',
    subScores: {
      activity: components.activity ?? 0,
      sleep: components.sleep ?? 0,
      nutrition: components.nutrition ?? 0,
      journal: components.journal ?? 0
    },
    components
  };
}
