import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchPreviousLiveDays } from '../../supabase/fetchPreviousLiveDays';
import { livePointsQueryOptions } from './useLiveTrackedPoints';
import { toLocalDateString } from '../../../utils/liveDates';

const EMPTY_DAYS = [];
const MAX_PAST_DAYS = 7;
const PAST_DAYS_STALE_MS = 5 * 60 * 1000;
// "Ma" kézi kiválasztása: nem a dátumot tároljuk, hogy éjfél után is a MAI napot jelentse
const TODAY_PIN = 'today';

function parseMaxDays(value) {
  const parsed = Math.floor(Number(value));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : MAX_PAST_DAYS;
}

// Eldönti, melyik napot jelenítse meg a /live oldal:
//  - a felhasználó által kézzel választott napot, ha van ilyen;
//  - különben a mait, ha már vannak mai pontok;
//  - különben (ma még nincs adat) az utolsó adatos napot -> "utolsó ismert pozíció".
export function useLiveDaySelection(user_id, days) {
  const enabled = user_id != null && user_id >= 0;
  const userPastDays = parseMaxDays(days);
  const [selectedDay, setSelectedDay] = useState(null);
  const today = toLocalDateString();

  // ugyanaz a kulcs, mint a megjelenítő hookban -> nincs külön hálózati hívás;
  // az új pontokat a useLiveRealtimePoints írja ebbe a cache-bejegyzésbe
  const todayQuery = useQuery({ ...livePointsQueryOptions(user_id, today), enabled });

  const pastDaysQuery = useQuery({
    queryKey: ['liveDays', user_id, today, userPastDays],
    queryFn: () => fetchPreviousLiveDays(user_id, userPastDays),
    enabled,
    staleTime: PAST_DAYS_STALE_MS,
  });

  const pastDays = pastDaysQuery.data ?? EMPTY_DAYS;
  const todayHasPoints = (todayQuery.data?.length ?? 0) > 0;

  let activeDay = today;
  let isFallback = false;

  if (selectedDay) {
    activeDay = selectedDay === TODAY_PIN ? today : selectedDay;
  } else if (todayQuery.isSuccess && !todayHasPoints && pastDays.length > 0) {
    activeDay = pastDays[0];
    isFallback = true;
  }

  return {
    today,
    activeDay,
    isToday: activeDay === today,
    isFallback,
    pastDays,
    selectDay: (day) => setSelectedDay(day === today ? TODAY_PIN : day),
  };
}