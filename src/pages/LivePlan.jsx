import { useEffect, useRef, useState, useMemo} from 'react';
import { useNavigate } from 'react-router-dom';
import './styles/LivePlan.css'
import { fetchAllPlannedRoutes } from '../services/supabase/fetchAllPlannedRoutes';
import LivePlanTable from '../components/livePlan/LivePlanTable';
import LivePlanMap from '../components/livePlan/LivePlanMap';
import LivePlanEditor from '../components/livePlan/LivePlanEditor';
import { useCurrentLiveUserId } from '../services/query/livePlanQuery/useCurrentLiveUserId';
import { useAuth } from '../services/auth/AuthContext';
import { Icon } from '../assets/ikons/MapIcons';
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
        <div className='planBox'>
            <div className='header'>
                <span>H E A D E R</span>
                <button
                    type="button"
                    className="btn-icon header-logout-btn"
                    onClick={handleLogout}
                    title="Kijelentkezés"
                >
                    <Icon name="logout" color="var(--color-text)" />
                </button>
            </div>
            <div className='planMainBox'>
                <div className='planMapBox'>
                    <LivePlanMap plans={plans} selectedPlan={selectedPlan} setSelectedPlan={setSelectedPlan} />
                </div>
                <div className='planViewBox'>
                    <div className='plan-actions'>
                        <button type="button" className="btn" disabled={!liveUserId}
                            onClick={() => setEditor({ plan: null })}>
                            Új terv
                        </button>
                        <button type="button" className="btn" disabled={!selectedPlan}
                            title={selectedPlan ? selectedPlan.plan_name : 'Előbb válassz ki egy tervet'}
                            onClick={() => setEditor({ plan: selectedPlan })}>
                            Módosítás
                        </button>
                    </div>
                    <LivePlanTable 
                        planedRoutes={plansWithLength}
                        selectedPlan={selectedPlan}
                        setSelectedPlan={setSelectedPlan}
                    />
                </div>
            </div>
            <div className='footer'>F O O T E R</div>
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