import { supabase } from '../SupabaseClient';
import { startOfLocalDay } from '../../utils/liveDates';
import logger from '../../utils/Logger';

const log = logger.scope('fetchPreviousLiveDays');

// A mai napot MEGELŐZŐ utolsó `maxDays` NAPTÁRI nap közül azok, amelyekhez van adat -
// legfrissebb elöl. Egyetlen `get_previous_live_days` RPC hívással lekéri az egyedi
// napokat (nincs N+1 kérés és nincs PostgREST 1000 soros limit).
export async function fetchPreviousLiveDays(user_id, maxDays = 7) {
  const parsedMaxDays = Math.floor(Number(maxDays));
  const limitDays = Number.isFinite(parsedMaxDays) && parsedMaxDays > 0 ? parsedMaxDays : 0;
  if (!limitDays || user_id == null || user_id < 0) return [];

  const todayStart = startOfLocalDay(new Date());
  const rangeStart = new Date(
    todayStart.getFullYear(),
    todayStart.getMonth(),
    todayStart.getDate() - limitDays
  );
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Budapest';

  const { data, error } = await supabase.rpc('get_previous_live_days', {
    p_user_id: user_id,
    p_start: rangeStart.toISOString(),
    p_end: todayStart.toISOString(),
    p_tz: timeZone,
  });

  if (error) {
    log.error('Previous live days RPC', error);
    throw error;
  }

  const days = (data ?? []).map((row) => row.day).filter(Boolean);
  log.debug('Previous live days', days);
  return days;
}