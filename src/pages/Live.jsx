import { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import LiveMap from '../components/live/LiveMap';
import LiveLogin from '../components/live/LiveLogin'
import { useLiveCoordinates } from '../components/live/useLiveCoordinates';
import { useLiveDaySelection } from '../services/query/liveQuery/useLiveDaySelection';
import LiveFooter from '../components/live/LiveFooter'
import LoadingOverlay from '../components/common/LoadingOverlay';
import './styles/Live.css';
import logger from '../utils/Logger';
import LoggerPanel from '../utils/LoggerPanel';

const log = logger.scope("Live");

export default function Live(){

    const { user } = useParams();
    const [searchParams] = useSearchParams();
    const urlKey = searchParams.get('key');
    const days = searchParams.get('days') ?? 1;
    const [auth, setAuth] = useState(() => {
        const fallback = {
            user: user ?? null,
            key: urlKey ?? null,
            user_id: -1,
            is_ok: false
        };
        if (!user || !urlKey) return fallback;
        try {
            const cached = sessionStorage.getItem(`session_auth:${user}`);
            if (cached) {
                const parsed = JSON.parse(cached);
                if (parsed?.key === urlKey && parsed?.is_ok) return parsed;
            }
        } catch {
            // hibás cache esetén marad az alapállapot
        }
        return fallback;
    });

    // melyik napot mutassuk: mai / automatikusan az utolsó adatos nap / kézzel választott
    const day = useLiveDaySelection(auth.user_id, days);
    const { geojson, refetchMissingPoints, isRefetching } = useLiveCoordinates(auth.user_id, day.activeDay);

    useEffect(() => {
        //if(geojson.features.length > 0) log.info("Geojson is ready");
    },[geojson]);

    return (
        <>
        <div style={{ width: '100%', height: '100dvh', display: 'flex', flexDirection: 'column' }}>
            <div style={{flex: '1'}}>
                <LiveMap geojson={geojson} refress={refetchMissingPoints} auth={auth} day={day}/>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '16px', height: '28px' }}>
                <LiveFooter geojson={geojson} auth={auth}/>
            </div>
            {!auth.is_ok && (<LiveLogin auth={auth} setAuth={setAuth} />)}
        </div>
        <LoadingOverlay open={isRefetching} text="Frissítés..." />
        <LoggerPanel />
        </>
    )
}