import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import {Map as MapView, Source, Layer, Marker, Popup} from 'react-map-gl/maplibre';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Tooltip } from 'react-tooltip';
import 'react-tooltip/dist/react-tooltip.css';
import { MOUNTAINS } from '../../utils/mountains';
import { centerOfMass } from '@turf/center-of-mass';
import { destination } from "@turf/destination";
import { bbox } from "@turf/bbox";
import { point } from '@turf/helpers';
import MapMarker from './MapMarker';
import logger from '../../utils/Logger';

const log = logger.scope('LivePlanMap');

function idHash(id) {
    const str = String(id ?? '');
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
        hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
    }
    return hash;
}

export default function LivePlanMap({plans, selectedPlan, setSelectedPlan}){

    const mapRef = useRef(null);
    const [hovering, setHovering] = useState(false);

    // csak a geojsonnal rendelkező terveknek van vonal-rétege; a kattintható réteg
    // egy átlátszó, széles vonal, hogy a vékony útvonalat is könnyű legyen eltalálni
    const hitLayerIds = (plans ?? [])
        .filter(plan => plan?.geojson?.features?.length > 0)
        .map(plan => `geojson-hit-${plan.id}`);

    function handleMapClick(e) {
        const hit = e.features?.find(f => f.layer.id.startsWith('geojson-hit-'));
        if (!hit) return;
        const plan = plans.find(p => `geojson-hit-${p.id}` === hit.layer.id);
        if (plan) setSelectedPlan(plan);
    }

    const coordinates = useMemo(() => {
        const tempCoord = new Map();
        if (!plans) return tempCoord;

        plans.forEach((plan) => {
            if (plan.geojson?.features?.length > 0) {
                const feature = centerOfMass(plan.geojson);
                tempCoord.set(plan.id, feature.geometry.coordinates);
            } else {
                const po = point(
                    [MOUNTAINS[plan.mountain.toLowerCase()]?.lng || 0,
                    MOUNTAINS[plan.mountain.toLowerCase()]?.lat || 0]
                );
                if (po.geometry.coordinates[0] === 0 && po.geometry.coordinates[1] === 0)
                    log.warn('Mountains data is empty', plan.mountain);

                const seed = idHash(plan.id);
                const bearing = ((seed % 25) * 15) - 180;
                const desc = ((seed >> 5) % 100) + 100;

                const dest = destination(po, desc, bearing, { units: "meters" });
                tempCoord.set(plan.id, dest.geometry.coordinates);
            }
        });

        return tempCoord;
    }, [plans]);

    useEffect(() => {
        if (
            !selectedPlan?.geojson || 
            !mapRef.current ||
            selectedPlan.geojson.features.length === 0
        ) 
            return;

        const map = mapRef.current.getMap();

        try {
            const [minLng, minLat, maxLng, maxLat] = bbox(selectedPlan.geojson);

            map.fitBounds([[minLng, minLat],[maxLng, maxLat],],
                {padding: 50,duration: 800,maxZoom: 16,}
            );
        } catch (err) {
            log.error("Cannot fit selected plan", err);
        }
    }, [selectedPlan]);

    return (
       <MapView
            style={{ width: '100%', height: '100%' }}
            reuseMaps ref={mapRef} dragRotate={false}
            interactiveLayerIds={hitLayerIds}
            onClick={handleMapClick}
            onMouseEnter={() => setHovering(true)}
            onMouseLeave={() => setHovering(false)}
            cursor={hovering ? 'pointer' : ''}
            onLoad={() => {
                const map = mapRef.current?.getMap();
                map?.touchZoomRotate.disableRotation();
            }}
            initialViewState={{
                longitude: 19.826587,
                latitude: 47.9263058,
                zoom: 12
            }}
            mapStyle="https://tiles.openfreemap.org/styles/bright"
        >

        {plans?.map((plan) => (
            <Fragment key={plan.id}>
                    
                <Marker
                    longitude={coordinates.get(plan.id)?.[0] || 0}
                    latitude={coordinates.get(plan.id)?.[1] || 0}
                    anchor="center"
                    onClick={(e) => {
                        e.originalEvent.stopPropagation();
                        setSelectedPlan(plan);
                    }}
                >
                    <MapMarker 
                        id={plan.id} 
                        text={plan.plan_name}
                        color={plan.id === selectedPlan?.id ? '#5B8FA8' : '#6f4e37'} 
                    />
                </Marker>

                {/* GeoJSON réteg */}
                {plan?.geojson?.features?.length > 0 && (
                    <Source id={`geojson-${plan.id}`}type="geojson" data={plan.geojson}>
                        <Layer
                            id={`geojson-line-${plan.id}`}
                            type="line"
                            paint={{
                                'line-color':  plan.is_active? '#7A9E6F': plan.id === selectedPlan?.id ? '#5B8FA8' :'#D4813A',
                                'line-width': plan.id === selectedPlan?.id ? 5 : 3
                            }}
                            filter={["==", "$type", "LineString"]}
                        />

                        <Layer
                            id={`geojson-hit-${plan.id}`}
                            type="line"
                            paint={{'line-color': '#000', 'line-opacity': 0, 'line-width': 16}}
                            filter={["==", "$type", "LineString"]}
                        />

                        <Layer
                            id={`geojson-point-${plan.id}`}
                            type="circle"
                            paint={{
                                'circle-radius': 5,
                                'circle-color': plan.is_active? '#7A9E6F': '#D4813A'
                            }}
                            filter={["==", "$type", "Point"]}
                        />
                        <Layer 
                            id={`geojson-point-label${plan.id}`}
                            type="symbol"
                            minzoom={12}
                            filter={["==", "$type", "Point"]}
                            layout={{
                                'text-field': ['get', 'name'],
                                'text-size': {
                                    base: 1,
                                    stops: [[12, 12], [16, 14], [20, 22]]
                                },
                                'text-anchor': 'bottom',
                                'text-offset': [0, -0.8],
                            }}
                            paint={{
                                'text-color': '#4A2E1F',
                                'text-halo-color': '#fff',
                                'text-halo-width': 1,
                            }}
                        />
                    </Source>
                )}

            </Fragment>
        ))}

        <Tooltip id="map-tooltip" />

        </MapView>
    )
}