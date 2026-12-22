// Helyi (a néző eszközének időzónája szerinti) naphatárok és címkék a /live oldalhoz.
// A napokat 'YYYY-MM-DD' stringként kezeljük (ez a react-query kulcs is).

export function toLocalDateString(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function startOfLocalDay(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

// Egy nap [start, end) tartománya helyi idő szerint
export function localDayRange(dayString) {
  const [y, m, d] = dayString.split('-').map(Number);
  return {
    start: new Date(y, m - 1, d, 0, 0, 0, 0),
    end: new Date(y, m - 1, d + 1, 0, 0, 0, 0),
  };
}

// 'Ma' / 'Tegnap' / 'dec. 17., cs'
export function formatDayLabel(dayString, todayString = toLocalDateString()) {
  const dayStart = localDayRange(dayString).start;
  const todayStart = localDayRange(todayString).start;
  const diff = Math.round((todayStart - dayStart) / 86400000);

  if (diff === 0) return 'Ma';
  if (diff === 1) return 'Tegnap';

  return dayStart.toLocaleDateString('hu-HU', {
    month: 'short',
    day: 'numeric',
    weekday: 'short',
  });
}