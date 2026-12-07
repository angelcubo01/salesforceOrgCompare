/** Format an elapsed time in the UI language from an ISO date or timestamp. */
export function relativeAge(date, nowMs = Date.now(), lang = 'es') {
  const then = new Date(date).getTime();
  if (!Number.isFinite(then)) return '';
  const diffSec = Math.round((then - nowMs) / 1000);
  const formatter = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' });
  const seconds = Math.abs(diffSec);
  if (seconds < 60) return formatter.format(diffSec, 'second');
  if (seconds < 3600) return formatter.format(Math.round(diffSec / 60), 'minute');
  if (seconds < 86400) return formatter.format(Math.round(diffSec / 3600), 'hour');
  return formatter.format(Math.round(diffSec / 86400), 'day');
}
