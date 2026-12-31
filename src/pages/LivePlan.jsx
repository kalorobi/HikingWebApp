import { useEffect, useState, useMemo} from 'react';
import { useNavigate } from 'react-router-dom';
import { fetchAllPlannedRoutes } from '../services/supabase/fetchAllPlannedRoutes';
import LivePlanTable from '../components/livePlan/LivePlanTable';
import LivePlanMap from '../components/livePlan/LivePlanMap';
import LivePlanEditor from '../components/livePlan/LivePlanEditor';
import { useCurrentLiveUserId } from '../services/query/livePlanQuery/useCurrentLiveUserId';
import { livePlanQueryClient } from '../services/query/livePlanQuery/LivePlanQueryClient';
import { useAuth } from '../services/auth/AuthContext';
import IconButton from '../components/common/IconButton';
import LoadingOverlay from '../components/common/LoadingOverlay';
import { Tooltip } from 'react-tooltip';
import logger from '../utils/Logger';
import length from '@turf/length';

const log = logger.scope('LivePlan');

function getGeoJsonStats(geojson) {
    if (!geojson) return { length: null, pointCount: 0, waypointCount: 0 };
    try {
        // ha az oszlop text típusú, stringként jön vissza
        const data = typeof geojson === 'string' ? JSON.parse(geojson) : geojson;
        const features = data?.type === 'FeatureCollection'
            ? (data.features ?? [])
            : data?.type === 'Feature' ? [data] : [];

        let pointCount = 0;
        let waypointCount = 0;
        for (const f of features) {
            const type = f?.geometry?.type;
            const coords = f?.geometry?.coordinates;
            if (type === 'LineString' && Array.isArray(coords)) {
                pointCount += coords.length;
            } else if (type === 'MultiLineString' && Array.isArray(coords)) {
                for (const line of coords) {
                    if (Array.isArray(line)) pointCount += line.length;
                }
            } else if (type === 'Point') {
                waypointCount += 1;
            }
        }

        return {
            length: length(data, { units: 'kilometers' }),
            pointCount,
            waypointCount,
        };
    } catch (err) {
        log.warn('Nem sikerült feldolgozni a GeoJSON-t', err);
        return { length: null, pointCount: 0, waypointCount: 0 };
    }
}

export default function LivePlan(){
    const navigate = useNavigate();
    const { signOut } = useAuth();

    const [plans, setPlans] = useState([]);
    const [loadedUserId, setLoadedUserId] = useState(null);
    const { data: liveUserId, isLoading: isUserLoading } = useCurrentLiveUserId();
    const isLoadingPlans = Boolean(liveUserId) && loadedUserId !== liveUserId;

    const [selectedPlan, setSelectedPlan] = useState(null);
    // null: zárva, { plan: null }: új terv, { plan }: módosítás
    const [editor, setEditor] = useState(null);

    const plansWithStats = useMemo(
        () => plans.map(plan => ({ ...plan, ...getGeoJsonStats(plan.geojson) })),
        [plans]
    );

    const activePlan = useMemo(
        () => plansWithStats.find(plan => plan.id === selectedPlan?.id) ?? null,
        [plansWithStats, selectedPlan]
    );

    useEffect(() => {
        if (isUserLoading || !liveUserId) return;
        let cancelled = false;

        async function load() {
            try {
                const temp = await fetchAllPlannedRoutes(liveUserId);
                if (!cancelled && temp) setPlans(temp);
            } finally {
                if (!cancelled) setLoadedUserId(liveUserId);
            }
        }
        load();
        return () => { cancelled = true; };
    },[liveUserId, isUserLoading]);

    useEffect(() => {
        log.debug('plans', plans);
    },[plans]);

    function handleSaved(saved) {
        setPlans(prev => prev.some(p => p.id === saved.id)
            ? prev.map(p => p.id === saved.id ? saved : p)
            : [...prev, saved]);
        setSelectedPlan(saved);
        setEditor(null);
    }

    async function handleLogout() {
        livePlanQueryClient.clear();
        await signOut();
        navigate('/login', { replace: true });
    }


    const headerInfo = activePlan
        ? `${activePlan.plan_name}${activePlan.length != null ? ` (${activePlan.length.toFixed(2)} km)` : ''}`
        : 'Nincs kiválasztott terv';

    const footerLength = activePlan
        ? `Hossz: ${activePlan.length != null ? `${activePlan.length.toFixed(2)} km` : '–'}`
        : 'Nincs kiválasztott terv';

    const footerPoints = activePlan
        ? (activePlan.waypointCount > 0
            ? `${activePlan.pointCount} pont · ${activePlan.waypointCount} útpont`
            : `${activePlan.pointCount} pont`)
        : '–';

    return (
        <div className='layout'>
            <header className='layout-header'>
                <strong>Túratervek</strong>
                <span className='truncate'>{headerInfo}</span>
                <IconButton
                    icon="logout"
                    scale={1}
                    tooltip="Kijelentkezés"
                    tooltipId="liveplan-tooltip"
                    alignEnd
                    onClick={handleLogout}
                />
            </header>
            <div className='layout-main'>
                <div className='layout-map'>
                    <LivePlanMap plans={plans} selectedPlan={selectedPlan} setSelectedPlan={setSelectedPlan} />
                </div>
                <div className='layout-side'>
                    <div className='layout-toolbar'>
                        <IconButton
                            icon="plus"
                            tooltip="Új terv"
                            tooltipId="liveplan-tooltip"
                            disabled={!liveUserId}
                            onClick={() => setEditor({ plan: null })}
                        />
                        <IconButton
                            icon="pencil"
                            tooltip={selectedPlan ? selectedPlan.plan_name : 'Előbb válassz ki egy tervet'}
                            tooltipId="liveplan-tooltip"
                            disabled={!selectedPlan}
                            onClick={() => setEditor({ plan: selectedPlan })}
                        />
                    </div>
                    <LivePlanTable 
                        planedRoutes={plansWithStats}
                        selectedPlan={selectedPlan}
                        setSelectedPlan={setSelectedPlan}
                    />
                </div>
            </div>
            <footer className='layout-footer'>
                {footerLength}
                <span className='layout-end'>{footerPoints}</span>
            </footer>
            <Tooltip id="liveplan-tooltip" className="tooltip" place="bottom" />
            {editor && (
                <LivePlanEditor
                    plan={editor.plan}
                    userId={liveUserId}
                    mountains={plans.map(plan => plan.mountain)}
                    onClose={() => setEditor(null)}
                    onSaved={handleSaved}
                />
            )}
            <LoadingOverlay open={isUserLoading || isLoadingPlans} />
        </div>
    );
}