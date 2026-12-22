import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../../SupabaseClient';
import { fetchLivePointsForDay } from '../../supabase/fetchTodayLivePoints';
import { toLocalDateString } from '../../../utils/liveDates';
import logger from '../../../utils/Logger';

const log = logger.scope('useLiveTrackingPoints');
const EMPTY_POINTS = [];
const PAST_DAY_STALE_MS = 5 * 60 * 1000;

// közös query-beállítás, hogy a "mai nap" ugyanazt a cache-bejegyzést használja
// minden hookban (a react-query a kulcs alapján dedupolja)
export function livePointsQueryOptions(user_id, day) {
  return {
    queryKey: ['livePoints', user_id, day],
    queryFn: () => fetchLivePointsForDay(user_id, day),
  };
}

// Egy adott nap ('YYYY-MM-DD') pontjait tölti le. A mobilon való visszaváltáskor/
// net-visszatéréskor való automatikus frissítést a LiveQueryClient
// refetchOnWindowFocus/refetchOnReconnect beállítása adja.
// Múltbeli napnál az adat már nem változik, ezért ott van staleTime.
export function useLiveTrackingPoints(user_id, day) {
  const enabled = user_id != null && user_id >= 0 && !!day;
  const isToday = day === toLocalDateString();

  const query = useQuery({
    ...livePointsQueryOptions(user_id, day),
    enabled,
    staleTime: isToday ? 0 : PAST_DAY_STALE_MS,
  });

  return {
    points: query.data ?? EMPTY_POINTS,
    isLoading: query.isLoading,
    isRefetching: query.isFetching && !query.isLoading,
    refetch: query.refetch,
  };
}

// Realtime feliratkozás az ÚJ pontokra. Szándékosan független attól, melyik napot
// nézi éppen a felhasználó: ha tegnapi adat látszik és elindul a túra, az első új
// pont a mai cache-be kerül, és a nézet magától átvált a mai napra.
export function useLiveRealtimePoints(user_id) {
  const queryClient = useQueryClient();
  const enabled = user_id != null && user_id >= 0;

  useEffect(() => {
    if (!enabled) return;

    const channel = supabase
      .channel(`live_coordinates_user_${user_id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'live_coordinates',
          filter: `user_id=eq.${user_id}`,
        },
        (payload) => {
          const row = payload.new;

          // a kulcsot az érkezés pillanatában számoljuk (nem a feliratkozáskor),
          // így éjfélen át nyitva hagyott oldalnál sem a tegnapi cache-be ír
          const day = toLocalDateString(row.created_at ? new Date(row.created_at) : new Date());

          // dedupe a cache-ben lévő adat ALAPJÁN
          queryClient.setQueryData(['livePoints', user_id, day], (old = []) => {
            if (row.created_at && old.some((p) => p.created_at === row.created_at)) {
              return old;
            }
            return [...old, row];
          });
        }
      )
      .subscribe();

    log.debug('Supabase live subscribe');
    return () => { supabase.removeChannel(channel); };
  }, [enabled, user_id, queryClient]);
}