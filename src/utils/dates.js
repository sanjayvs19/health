/**
 * The user's own calendar day as YYYY-MM-DD.
 * Never use toISOString().slice(0, 10) for "today": that is the UTC day, which is
 * already tomorrow (or still yesterday) for much of the world.
 */
export function localDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Minutes to ADD to UTC to get this device's local time (330 for India). */
export function utcOffsetMinutes(date = new Date()) {
  return -date.getTimezoneOffset();
}
