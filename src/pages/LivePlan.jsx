import { useEffect, useRef, useState, useMemo} from 'react';
import { useNavigate } from 'react-router-dom';
import { fetchAllPlannedRoutes } from '../services/supabase/fetchAllPlannedRoutes';
import LivePlanTable from '../components/livePlan/LivePlanTable';
import LivePlanMap from '../components/livePlan/LivePlanMap';
import LivePlanEditor from '../components/livePlan/LivePlanEditor';
import { useCurrentLiveUserId } from '../services/query/livePlanQuery/useCurrentLiveUserId';
import { useAuth } from '../services/auth/AuthContext';
import { Icon } from '../assets/ikons/MapIcons';
import { Tooltip } from 'react-tooltip';
import logger from '../utils/Logger';
import length from '@turf/length';

const log = logger.scope('LivePlan');

function getLengthKm(geojson) {
    if (!geojson) return null;
    try {
        // ha az oszlop text típusú, stringként jön vissza
        const data = typeof geojson === 'string' ? JSON.parse(geojson) : geojson;
        return length(data, { units: 'kilometers' });
    } catch (err) {
        log.warn('Nem sikerült kiszámolni a hosszt', err);
        return null;
    }
}

export default function LivePlan(){
    const navigate = useNavigate();
    const { signOut } = useAuth();

    const [plans, setPlans] = useState([]);
    const { data: liveUserId, isLoading: isUserLoading } = useCurrentLiveUserId();

    const [selectedPlan, setSelectedPlan] = useState(null);
    // null: zárva, { plan: null }: új terv, { plan }: módosítás
    const [editor, setEditor] = useState(null);

    const plansWithLength = useMemo(
        () => plans.map(plan => ({ ...plan, length: getLengthKm(plan.geojson) })),
        [plans]
    );

    useEffect(() => {
        if (isUserLoading || !liveUserId) return;

        async function load() {
            const temp = await fetchAllPlannedRoutes(liveUserId);
            if(temp) setPlans(temp);
        }
        load();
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
        await signOut();
        navigate('/login', { replace: true });
    }


    return (
        <div className='layout'>
            <div className='layout-header'>
                <span>H E A D E R</span>
                <button
                    type="button"
                    className="btn-icon layout-end"
                    onClick={handleLogout}
                    data-tooltip-id="liveplan-tooltip"
                    data-tooltip-content="Kijelentkezés"
                >
                    <Icon name="logout" color="var(--color-text)" />
                </button>
            </div>
            <div className='layout-main'>
                <div className='layout-map'>
                    <LivePlanMap plans={plans} selectedPlan={selectedPlan} setSelectedPlan={setSelectedPlan} />
                </div>
                <div className='layout-side'>
                    <div className='layout-toolbar'>
                        <span
                            data-tooltip-id="liveplan-tooltip"
                            data-tooltip-content="Új terv"
                            style={{ display: 'inline-flex' }}
                        >
                            <button
                                type="button"
                                className="btn-icon"
                                disabled={!liveUserId}
                                onClick={() => setEditor({ plan: null })}
                            >
                                <Icon name="plus" scale={0.8} color="var(--color-text)" />
                            </button>
                        </span>
                        <span
                            data-tooltip-id="liveplan-tooltip"
                            data-tooltip-content={selectedPlan ? selectedPlan.plan_name : 'Előbb válassz ki egy tervet'}
                            style={{ display: 'inline-flex' }}
                        >
                            <button
                                type="button"
                                className="btn-icon"
                                disabled={!selectedPlan}
                                onClick={() => setEditor({ plan: selectedPlan })}
                            >
                                <Icon name="pencil" scale={0.8} color="var(--color-text)" />
                            </button>
                        </span>
                    </div>
                    <LivePlanTable 
                        planedRoutes={plansWithLength}
                        selectedPlan={selectedPlan}
                        setSelectedPlan={setSelectedPlan}
                    />
                </div>
            </div>
            <div className='layout-footer'>F O O T E R</div>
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
        </div>
    );
}