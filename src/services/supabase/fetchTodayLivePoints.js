import { supabase } from '../SupabaseClient';
import { localDayRange, toLocalDateString } from '../../utils/liveDates';
import logger from '../../utils/Logger';

const log = logger.scope('fetchTodayLivePoints');

// Egy adott nap (helyi idő szerint, 'YYYY-MM-DD') élő koordinátái időrendben
export async function fetchLivePointsForDay(user_id, dayString) {
  const { start, end } = localDayRange(dayString);

  const { data, error } = await supabase
    .from('live_coordinates')
    .select('*')
    .eq('user_id', user_id)
    .gte('created_at', start.toISOString())
    .lt('created_at', end.toISOString())
    .order('created_at', { ascending: true });

  if (error) {
    log.error(`Live point fetch (${dayString})`, error);
    throw error;
  }

  log.debug(`Live point fetch is ok (${dayString})`);
  return data ?? [];
}

export function fetchTodayLivePoints(user_id) {
  return fetchLivePointsForDay(user_id, toLocalDateString());
}