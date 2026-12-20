import { useEffect, useState } from 'react';
import { fetchOrsRoute } from '../../services/api/fetchOrsRoute';
import logger from '../../utils/Logger';

const log = logger.scope('usePlanRoute');

// A megadott pontokból az ORS tervez gyalogos útvonalat.
// `initial`: a már elmentett útvonal, hogy megnyitáskor ne kelljen újratervezni.
export function usePlanRoute(waypoints, initial) {
    const key = JSON.stringify(waypoints);
    const [attempt, setAttempt] = useState(0);
    const [result, setResult] = useState(initial
        ? { key: JSON.stringify(initial.waypoints), attempt: 0, coords: initial.coords }
        : { key: '[]', attempt: 0, coords: null });

    const needed = waypoints.length >= 2;
    const fresh = result.key === key && result.attempt === attempt;

    useEffect(() => {
        const points = JSON.parse(key);
        if (points.length < 2 || fresh) return;

        let cancelled = false;

        async function plan() {
            try {
                const data = await fetchOrsRoute(points);
                const coords = data?.features?.[0]?.geometry?.coordinates;
                if (!coords?.length) throw new Error(data?.error?.message ?? 'Üres ORS válasz');
                if (!cancelled) setResult({ key, attempt, coords });
            } catch (err) {
                log.warn('ORS routing failed', err);
                if (!cancelled) setResult({ key, attempt, coords: null, error: err.message });
            }
        }
        plan();

        return () => { cancelled = true; };
    }, [key, attempt, fresh]);

    return {
        // tervezés közben az előző vonal marad látható
        coords: needed ? result.coords : null,
        isRouting: needed && !fresh,
        error: needed && fresh ? result.error : null,
        retry: () => setAttempt(a => a + 1),
    };
}