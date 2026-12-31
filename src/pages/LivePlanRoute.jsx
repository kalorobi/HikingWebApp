import { useParams } from 'react-router-dom';
import { useLivePlanRoutes } from '../services/query/livePlanQuery/useLivePlanRoutes';
import { useCurrentLiveUserId } from '../services/query/livePlanQuery/useCurrentLiveUserId';
import './styles/LivePlanRoute.css';
import PlanCard from '../components/livePlan/LivePlanPlanCard';
import LoadingOverlay from '../components/common/LoadingOverlay';

export default function LivePlanRoute() {
    const { mountain, routeId } = useParams();
    const { data: liveUserId, isLoading: isUserLoading } = useCurrentLiveUserId();
    const { data: routes = [], isLoading } = useLivePlanRoutes(liveUserId, mountain);
    const route = routes?.find((r) => r.id === Number(routeId));

    if (isUserLoading || isLoading) return (<LoadingOverlay open />);

    if (!route) {
        return (
            <div className='plan-page'>
                <p>A terv nem található.</p>
            </div>
        );
    }

    return (
        <div className='plan-page'>
            <PlanCard plan={route} />
        </div>
    );
}