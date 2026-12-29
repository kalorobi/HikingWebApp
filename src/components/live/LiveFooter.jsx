import { useMemo } from 'react';
import LiveView from './LiveView'
import { Icon } from '../../assets/ikons/MapIcons';
import './LiveFooter.css';


function calcUp(coordinates) {
    if (!coordinates) return 0;
    let up = 0;

    coordinates.forEach((coord, i, coords) => {
        if (i !== 0 && coords[i][2] > coords[i - 1][2]) {
            up += coords[i][2] - coords[i - 1][2];
        }
    });
    return up.toFixed(0);
}

export default function LiveFooter({geojson, auth}){
    const { km, meter } = useMemo(() => {
        const live = geojson?.features?.find(f => f.properties.routeType === 'live-flat');
        if (!live) return { km: 0, meter: 0 };
        return {
            km: (live.properties?.summary?.distance / 1000).toFixed(1),
            meter: calcUp(live.geometry?.coordinates),
        };
    }, [geojson]);

    return (
        <>
        <div className='stat'>
            <Icon name="measure" color="#F2E7D5" scale={0.8}/>
            <span> {km} km</span>
        </div>
        <div className='stat'>
            <Icon name="mountain" color="#F2E7D5" scale={0.8}/>
            <span> {meter} m</span>
        </div>
        <div className='stat'>
            <Icon name="eye" color="#F2E7D5" scale={0.8}/>
            <span> <LiveView auth={auth}/> </span>
        </div>
        </>
    );
}