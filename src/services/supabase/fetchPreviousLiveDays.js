import { supabase } from '../SupabaseClient';
import { localDayRange, startOfLocalDay, toLocalDateString } from '../../utils/liveDates';
import logger from '../../utils/Logger';

const log = logger.scope('fetchPreviousLiveDays');

// A mai napot MEGELŐZŐ utolsó `maxDays` NAPTÁRI nap (tegnap, tegnapelőtt, ...) közül
// azok, amelyekhez van adat - legfrissebb elöl. A napok száma a naptárból jön, nem az
// adatos napokból: ha 7 napnál régebben volt túra, az már nem kerül a listába.
// Naponta egy apró (limit 1) lekérdezés, párhuzamosan - nem töltünk le pontokat
// csak a naplistához, és nem kell DB-oldali módosítás.
export async function fetchPreviousLiveDays(user_id, maxDays = 7) {
  const todayStart = startOfLocalDay(new Date());

  // 'YYYY-MM-DD' napok: tegnap, tegnapelőtt, ... (naptári, helyi idő szerint)
  const candidateDays = Array.from({ length: maxDays }, (_, i) =>
    toLocalDateString(
      new Date(todayStart.getFullYear(), todayStart.getMonth(), todayStart.getDate() - (i + 1))
    )
  );

  const results = await Promise.all(
    candidateDays.map(async (day) => {
      const { start, end } = localDayRange(day);

      const { data, error } = await supabase
        .from('live_coordinates')
        .select('created_at')
        .eq('user_id', user_id)
        .gte('created_at', start.toISOString())
        .lt('created_at', end.toISOString())
        .limit(1);

      if (error) {
        log.error(`Previous live days (${day})`, error);
        throw error;
      }
      return data?.length ? day : null;
    })
  );

  const days = results.filter(Boolean);
  log.debug('Previous live days', days);
  return days;
}