/**
 * Demo-mode wellness score.
 *
 * Signed-in accounts get their score computed on the backend from their real
 * logs (see backend/app/services/wellness_score.py). Demo mode never talks to
 * the API, so this mirrors the same four weighted sub-scores on the local
 * sample data: activity, sleep, nutrition and how check-ins feel. Missing areas
 * are skipped and the rest are re-weighted, just like the backend.
 */

const WEIGHTS = { activity: 0.3, sleep: 0.35, nutrition: 0.25, journal: 0.1 };

const QUALITY = { optimal: 100, excellent: 100, great: 100, good: 90, fair: 70, okay: 70, poor: 50, bad: 40 };
const SEVERITY = { mild: 100, moderate: 75, high: 50, severe: 40 };
const POSITIVE = ['great', 'good', 'energized', 'calm', 'refreshed', 'fresh', 'happy', 'well', 'positive', 'rested'];
const NEGATIVE = ['tired', 'stressed', 'low energy', 'anxious', 'sick', 'unwell', 'sad', 'irritable', 'pain', 'headache', 'fatigue', 'exhausted'];

const clamp = (v, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));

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

const sleepDurationScore = (hours) => {
  if (hours >= 7 && hours <= 9) return 100;
  if (hours < 7) return clamp(100 - (7 - hours) * 25);
  return clamp(100 - (hours - 9) * 15);
};

const feelingScore = (feeling) => {
  const text = String(feeling || '').trim().toLowerCase();
  if (NEGATIVE.some((w) => text.includes(w))) return 55;
  if (POSITIVE.some((w) => text.includes(w))) return 100;
  return 75;
};

const activitySub = (activity) => {
  if (!activity) return null;
  const steps = Number(activity.steps) || 0;
  const active = Number(activity.activeMinutes) || 0;
  if (steps === 0 && active === 0) return null;
  const stepRatio = Math.min(1, steps / Math.max(1, activity.goal || 8000));
  const activeRatio = Math.min(1, active / Math.max(1, activity.activeGoal || 60));
  return Math.round(100 * (0.6 * stepRatio + 0.4 * activeRatio));
};

const sleepSub = (sleep) => {
  if (!sleep || !(Number(sleep.hours) > 0)) return null;
  const quality = QUALITY[String(sleep.quality || '').trim().toLowerCase()] ?? 80;
  return Math.round(0.85 * sleepDurationScore(Number(sleep.hours)) + 0.15 * quality);
};

const nutritionSub = (foodLogs) => {
  const scores = (foodLogs || [])
    .map((f) => {
      const p = (Number(f.protein) || 0) * 4;
      const c = (Number(f.carbs) || 0) * 4;
      const fa = (Number(f.fat) || 0) * 9;
      const total = p + c + fa;
      if (total <= 0) return null;
      return mean([
        rangeScore((p / total) * 100, 15, 35),
        rangeScore((c / total) * 100, 45, 60),
        rangeScore((fa / total) * 100, 20, 35)
      ]);
    })
    .filter((v) => v !== null);
  return scores.length ? Math.round(mean(scores)) : null;
};

const journalSub = (entries) => {
  const scores = (entries || []).map((e) =>
    Math.round(0.7 * feelingScore(e.feeling) + 0.3 * (SEVERITY[String(e.severity || '').trim().toLowerCase()] ?? 80))
  );
  return scores.length ? Math.round(mean(scores)) : null;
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
      subScores: { activity: 0, sleep: 0, nutrition: 0, journal: 0 }
    };
  }

  const totalWeight = available.reduce((sum, [key]) => sum + WEIGHTS[key], 0);
  const score = Math.round(
    available.reduce((sum, [key, value]) => sum + value * WEIGHTS[key], 0) / totalWeight
  );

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
    }
  };
}
