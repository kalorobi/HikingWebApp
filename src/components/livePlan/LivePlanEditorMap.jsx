import { useEffect, useRef, useState } from 'react';
import { Map as MapView, Source, Layer, Marker } from 'react-map-gl/maplibre';
import 'maplibre-gl/dist/maplibre-gl.css';
import { bbox } from '@turf/bbox';
import { MOUNTAINS } from '../../utils/mountains';

export default function LivePlanEditorMap({
    mountain, lines, waypoints, points, focus, onMapClick, onMoveWaypoint, onMovePoint,
}) {
    const mapRef = useRef(null);
    // a megnyitáskori állapot: ehhez igazítjuk a kezdő nézetet
    const [initialData] = useState(() => ({
        type: 'FeatureCollection',
        features: [...lines, ...points.map(p => p.feature)],
    }));
    const hasInitialData = initialData.features.length > 0;

    const center = MOUNTAINS[mountain?.toLowerCase()] ?? MOUNTAINS.matra;

    // üres tervnél a kiválasztott hegységre ugrunk
    useEffect(() => {
        if (hasInitialData || !mountain) return;
        const target = MOUNTAINS[mountain.toLowerCase()];
        if (target) mapRef.current?.flyTo({ center: [target.lng, target.lat], zoom: 12, duration: 800 });
    }, [mountain, hasInitialData]);

    // GPX betöltésekor az új útvonalra ugrunk
    useEffect(() => {
        if (!focus?.features.length) return;
        const [minLng, minLat, maxLng, maxLat] = bbox(focus);
        mapRef.current?.fitBounds([[minLng, minLat], [maxLng, maxLat]], { padding: 50, duration: 600, maxZoom: 16 });
    }, [focus]);

    function handleLoad() {
        const map = mapRef.current.getMap();
        map.touchZoomRotate.disableRotation();
        if (hasInitialData) {
            const [minLng, minLat, maxLng, maxLat] = bbox(initialData);
            map.fitBounds([[minLng, minLat], [maxLng, maxLat]], { padding: 50, duration: 0, maxZoom: 15 });
        }
    }

    return (
        <MapView
            ref={mapRef}
            style={{ width: '100%', height: '100%' }}
            dragRotate={false}
            doubleClickZoom={false}
            cursor="crosshair"
            onLoad={handleLoad}
            onClick={(e) => onMapClick([e.lngLat.lng, e.lngLat.lat])}
            initialViewState={{ longitude: center.lng, latitude: center.lat, zoom: 12 }}
            mapStyle="https://tiles.openfreemap.org/styles/bright"
        >
            <Source id="editor-lines" type="geojson" data={{ type: 'FeatureCollection', features: lines }}>
                <Layer id="editor-line" type="line"
                    paint={{ 'line-color': '#D4813A', 'line-width': 4 }} />
            </Source>

            {waypoints.map((coords, i) => (
                <Marker
                    key={`w${i}`}
                    longitude={coords[0]}
                    latitude={coords[1]}
                    draggable
                    onClick={(e) => e.originalEvent.stopPropagation()}
                    onDragEnd={(e) => onMoveWaypoint(i, [e.lngLat.lng, e.lngLat.lat])}
                >
                    <div className="editor-marker editor-marker-way">{i + 1}</div>
                </Marker>
            ))}

            {points.map(({ key, feature }, i) => (
                <Marker
                    key={key}
                    longitude={feature.geometry.coordinates[0]}
                    latitude={feature.geometry.coordinates[1]}
                    draggable
                    onClick={(e) => e.originalEvent.stopPropagation()}
                    onDragEnd={(e) => onMovePoint(key, [e.lngLat.lng, e.lngLat.lat])}
                >
                    <div className="editor-marker editor-marker-point" title={feature.properties?.name}>
                        {String.fromCharCode(65 + (i % 26))}
                    </div>
                </Marker>
            ))}
        </MapView>
    );
}