import { useEffect, useMemo, useRef, useState } from 'react';
import { Map as MapView, Source, Layer, Marker } from 'react-map-gl/maplibre';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Tooltip } from 'react-tooltip';
import 'react-tooltip/dist/react-tooltip.css';
import { MOUNTAINS } from '../../utils/mountains';
import { centerOfMass } from '@turf/center-of-mass';
import { destination } from '@turf/destination';
import { bbox } from '@turf/bbox';
import { point } from '@turf/helpers';
import MapMarker from './MapMarker';
import logger from '../../utils/Logger';

const log = logger.scope('LivePlanMap');

const EMPTY_GEOJSON = { type: 'FeatureCollection', features: [] };
const INTERACTIVE_LAYERS = ['plans-lines-hit'];

function idHash(id) {
    const str = String(id ?? '');
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
        hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
    }
    return hash;
}

function parseSafeGeojson(raw) {
    if (!raw) return null;
    try {
        const data = typeof raw === 'string' ? JSON.parse(raw) : raw;
        if (data?.type === 'FeatureCollection' && Array.isArray(data.features)) {
            return data;
        }
        if (data?.type === 'Feature' && data.geometry) {
            return { type: 'FeatureCollection', features: [data] };
        }
        return null;
    } catch (err) {
        log.warn('Invalid plan GeoJSON skipped', err);
        return null;
    }
}

export default function LivePlanMap({ plans, selectedPlan, setSelectedPlan }) {
    const mapRef = useRef(null);
    const [hovering, setHovering] = useState(false);

    const selectedPlanId = selectedPlan?.id != null ? String(selectedPlan.id) : '';

    const plansById = useMemo(() => {
        const map = new Map();
        for (const plan of plans ?? []) {
            map.set(String(plan.id), plan);
        }
        return map;
    }, [plans]);

    // Egyetlen összevont FeatureCollection az összes tervhez (N×Source és 4×N×Layer helyett)
    const { allFeaturesGeojson, coordinates } = useMemo(() => {
        const features = [];
        const tempCoord = new Map();

        for (const plan of plans ?? []) {
            const planId = String(plan.id);
            const isActive = Boolean(plan.is_active);
            const parsed = parseSafeGeojson(plan.geojson);

            if (parsed?.features?.length > 0) {
                for (const f of parsed.features) {
                    if (!f?.geometry) continue;
                    features.push({
                        type: 'Feature',
                        geometry: f.geometry,
                        properties: {
                            ...f.properties,
                            planId,
                            isActive,
                        },
                    });
                }

                try {
                    const center = centerOfMass(parsed);
                    const coords = center?.geometry?.coordinates;
                    if (Array.isArray(coords) && coords.length >= 2) {
                        tempCoord.set(plan.id, coords);
                    }
                } catch (err) {
                    log.warn('centerOfMass failed for plan', plan.id, err);
                }
            } else {
                const mtnKey = plan.mountain?.toLowerCase();
                const mtn = mtnKey ? MOUNTAINS[mtnKey] : null;
                if (!mtn || !Number.isFinite(mtn.lng) || !Number.isFinite(mtn.lat)) {
                    log.warn('Mountains data is empty', plan.mountain);
                    continue;
                }

                const seed = idHash(plan.id);
                const bearing = ((seed % 25) * 15) - 180;
                const dist = ((seed >> 5) % 100) + 100;

                const dest = destination(point([mtn.lng, mtn.lat]), dist, bearing, { units: 'meters' });
                tempCoord.set(plan.id, dest.geometry.coordinates);
            }
        }

        return {
            allFeaturesGeojson: features.length > 0
                ? { type: 'FeatureCollection', features }
                : EMPTY_GEOJSON,
            coordinates: tempCoord,
        };
    }, [plans]);

    function handleMapClick(e) {
        const hit = e.features?.find((f) => f.layer.id === 'plans-lines-hit');
        const hitPlanId = hit?.properties?.planId;
        if (hitPlanId == null) return;
        const plan = plansById.get(String(hitPlanId));
        if (plan) setSelectedPlan(plan);
    }

    useEffect(() => {
        if (!selectedPlan?.geojson || !mapRef.current) return;
        const parsed = parseSafeGeojson(selectedPlan.geojson);
        if (!parsed?.features?.length) return;

        const map = mapRef.current.getMap();
        try {
            const [minLng, minLat, maxLng, maxLat] = bbox(parsed);
            if (!Number.isFinite(minLng) || !Number.isFinite(minLat)) return;

            map.fitBounds(
                [[minLng, minLat], [maxLng, maxLat]],
                { padding: 50, duration: 800, maxZoom: 16 }
            );
        } catch (err) {
            log.error('Cannot fit selected plan', err);
        }
    }, [selectedPlan]);

    return (
        <>
            <MapView
                style={{ width: '100%', height: '100%' }}
                reuseMaps
                ref={mapRef}
                dragRotate={false}
                interactiveLayerIds={INTERACTIVE_LAYERS}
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
                    zoom: 12,
                }}
                mapStyle="https://tiles.openfreemap.org/styles/bright"
            >
                <Source id="plans-geojson" type="geojson" data={allFeaturesGeojson}>
                    <Layer
                        id="plans-lines"
                        type="line"
                        filter={['==', ['geometry-type'], 'LineString']}
                        layout={{
                            'line-sort-key': [
                                'case',
                                ['==', ['get', 'planId'], selectedPlanId], 2,
                                ['==', ['get', 'isActive'], true], 1,
                                0,
                            ],
                        }}
                        paint={{
                            'line-color': [
                                'case',
                                ['all', ['==', ['get', 'planId'], selectedPlanId], ['==', ['get', 'isActive'], true]], '#3D5A73',
                                ['==', ['get', 'planId'], selectedPlanId], '#5B8FA8',
                                ['==', ['get', 'isActive'], true], '#7A9E6F',
                                '#D4813A',
                            ],
                            'line-width': [
                                'case',
                                ['==', ['get', 'planId'], selectedPlanId], 5,
                                3,
                            ],
                        }}
                    />

                    <Layer
                        id="plans-lines-hit"
                        type="line"
                        filter={['==', ['geometry-type'], 'LineString']}
                        paint={{ 'line-color': '#000', 'line-opacity': 0, 'line-width': 16 }}
                    />

                    <Layer
                        id="plans-points"
                        type="circle"
                        filter={['==', ['geometry-type'], 'Point']}
                        paint={{
                            'circle-radius': [
                                'case',
                                ['==', ['get', 'planId'], selectedPlanId], 6,
                                5,
                            ],
                            'circle-color': [
                                'case',
                                ['all', ['==', ['get', 'planId'], selectedPlanId], ['==', ['get', 'isActive'], true]], '#3D5A73',
                                ['==', ['get', 'planId'], selectedPlanId], '#5B8FA8',
                                ['==', ['get', 'isActive'], true], '#7A9E6F',
                                '#D4813A',
                            ],
                        }}
                    />

                    <Layer
                        id="plans-point-labels"
                        type="symbol"
                        minzoom={12}
                        filter={['==', ['geometry-type'], 'Point']}
                        layout={{
                            'text-field': ['get', 'name'],
                            'text-size': {
                                base: 1,
                                stops: [[12, 12], [16, 14], [20, 22]],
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

                {plans?.map((plan) => {
                    const coords = coordinates.get(plan.id);
                    if (!coords) return null;

                    return (
                        <Marker
                            key={plan.id}
                            longitude={coords[0]}
                            latitude={coords[1]}
                            anchor="center"
                            onClick={(e) => {
                                e.originalEvent.stopPropagation();
                                setSelectedPlan(plan);
                            }}
                        >
                            <MapMarker
                                id={plan.id}
                                text={plan.plan_name}
                                color={plan.id === selectedPlan?.id ? (plan.is_active ? '#3D5A73' : '#5B8FA8') : '#6f4e37'}
                            />
                        </Marker>
                    );
                })}
            </MapView>

            <Tooltip id="map-tooltip" />
        </>
    );
}