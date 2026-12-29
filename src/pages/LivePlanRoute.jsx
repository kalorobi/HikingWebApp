import { useParams } from 'react-router-dom';
import { useLivePlanRoutes } from '../services/query/livePlanQuery/useLivePlanRoutes';
import './styles/LivePlanRoute.css';
import PlanCard from '../components/livePlan/LivePlanPlanCard';
import LoadingOverlay from '../components/common/LoadingOverlay';

export default function LivePlanRoute(){

    const { mountain, routeId } = useParams();
    const { data: routes = [], isLoading } = useLivePlanRoutes(mountain);
    const route = routes?.find(r => r.id === Number(routeId));

    if (!route || isLoading) return (<LoadingOverlay open />);

    return (
        <div className='plan-page'>
           <PlanCard plan={route} /> 
        </div>
    );
}