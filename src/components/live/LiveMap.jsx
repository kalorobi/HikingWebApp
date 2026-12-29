import { useEffect, useMemo, useRef, useState } from 'react';
import {Map, Source, Layer, Marker, Popup} from 'react-map-gl/maplibre';
import 'maplibre-gl/dist/maplibre-gl.css';
import './LiveMap.css';
import mapStyles from './LiveMapStyles.json';
import mokus from '../../assets/ikons/mokus.svg';
import car from '../../assets/ikons/car.svg'
import { Icon } from '../../assets/ikons/MapIcons';
import LiveView from '../live/LiveView';
import bbox from '@turf/bbox';
import logger from '../../utils/Logger';
import LiveMapLegend from './LiveMapLegend';
import { formatDayLabel } from '../../utils/liveDates';

const log = logger.scope("LiveMap");
const INITIAL_POPUP = {
  txt: "Túra még nem indult el!",
  longitude: 19.826587,
  latitude: 47.9263058,
};

function formatPointDateTime(feature) {
  const createdAt = feature?.properties?.created_at;
  if (!createdAt) return null;
  return new Date(createdAt).toLocaleString('hu-HU', {
    month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
  });
}

export default function LiveMap({geojson, refress, auth, day}) {

  // napválasztás: mai / előző napok / automatikus visszaesés az utolsó adatos napra
  const { activeDay, today, isToday = true, isFallback = false, pastDays = [], selectDay } = day ?? {};
  const [showDayPicker, setShowDayPicker] = useState(false);
  const fitOnNextData = useRef(false);
  const hadLastPoint = useRef(false);

  const mapRef = useRef(null);
  const [popupDismissed, setPopupDismissed] = useState(false);
  const [zoom, setZoom] = useState(0);
  const [is_center, setIs_center] = useState(true);
  const [activeStyle, setActiveStyle] = useState(mapStyles.layers[0]);

  const lastPoint = useMemo(
    () => geojson?.features?.findLast(
      f => f.geometry?.type === 'Point' && f.properties?.mode != null
    ) ?? null,
    [geojson]
  );

  const showStartPopup = !lastPoint && !popupDismissed;

  useEffect(() => {
    if (lastPoint) {
      hadLastPoint.current = true;
      return;
    }

    // ha az előbb még volt pont (pl. előző napról visszaváltunk egy olyan mai napra,
    // amelyhez még nincs adat), visszaállítjuk a kezdő nézetet. Csak egyszer, hogy
    // a geojson más okból (pl. tervezett útvonal betöltése) történő változása ne rántsa el a térképet.
    if (hadLastPoint.current) {
      hadLastPoint.current = false;
      mapRef.current?.getMap().easeTo({
        center: [mapStyles.mapCenter.longitude, mapStyles.mapCenter.latitude],
        zoom: mapStyles.mapCenter.zoom,
        duration: 1000,
      });
    }
  }, [lastPoint]);

function pickDay(d) {
  setShowDayPicker(false);
  if (!selectDay || d === activeDay) return;

  setPopupDismissed(false);
  setIs_center(d === today);
  fitOnNextData.current = d !== today;
  selectDay(d);
}

const lastPointLabel = formatPointDateTime(lastPoint);

function toCenter() {
  const center = lastPoint
    ? lastPoint.geometry.coordinates
    : [INITIAL_POPUP.longitude, INITIAL_POPUP.latitude];

  if (!center) return;

  mapRef.current?.getMap().easeTo({
    center,
    zoom: 15,
    duration: 2000,
  });

  setIs_center(true);
}

function toFullScreen() {
  const liveFeatures = geojson?.features?.filter(
    (f) =>
      f.properties?.routeType === 'live' ||
      f.properties?.routeType === 'live-flat' ||
      f.properties?.mode
  );

  if (!liveFeatures?.length) {
    mapRef.current?.getMap().easeTo({
      center: [INITIAL_POPUP.longitude, INITIAL_POPUP.latitude],
      zoom: 15,
      duration: 1000,
    });
    return;
  }

  const [minLng, minLat, maxLng, maxLat] = bbox({
    type: 'FeatureCollection',
    features: liveFeatures,
  });

  if (minLng == null) {
    mapRef.current?.getMap().easeTo({
      center: [INITIAL_POPUP.longitude, INITIAL_POPUP.latitude],
      zoom: 15,
      duration: 1000,
    });
    return;
  }

  mapRef.current?.fitBounds(
    [
      [minLng, minLat],
      [maxLng, maxLat],
    ],
    { padding: 40, duration: 1000, maxZoom: 16 }
  );
}

  // (a toFullScreen után van, mert hívja)
  useEffect(() => {
    if (!lastPoint) return;

    log.info('lastPoint', lastPoint)

    // kézzel választott múltbeli napnál a teljes nap nyomvonalára illesztünk,
    // egyébként (mai nap / utolsó ismert pozíció) az utolsó pontra repülünk
    if (fitOnNextData.current) {
      fitOnNextData.current = false;
      toFullScreen();
      return;
    }

    const map = mapRef.current?.getMap();
    if (!map) return;

    const handleMoveEnd = (e) => {
      if (!e.originalEvent) setIs_center(true);
    };
    map.once('moveend', handleMoveEnd);
    map.easeTo({
      center: lastPoint.geometry.coordinates,
      zoom: 15,
      duration: 2000,
    });

    return () => {
      map.off('moveend', handleMoveEnd);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastPoint]);

  return (
    <div className="map-container">
    <Map
      reuseMaps
      ref={mapRef}
      dragRotate={false}
      onLoad={() => {
        const map = mapRef.current?.getMap();
        map?.touchZoomRotate.disableRotation();
      }}
      onMoveEnd={(e) => {if (e.originalEvent) {setIs_center(false);}}}
      onZoom={(e) => {setZoom(e.viewState.zoom);}}
      initialViewState={{ ...mapStyles.mapCenter }}
      style={{ width: '100%', height: '100%' }}
      mapStyle={activeStyle.style}
    >
      { activeStyle.id === "maptiler" &&
      <Source
        id="mapterhorn-dem"
        type="raster-dem"
        url="https://tiles.mapterhorn.com/tilejson.json"
        encoding="terrarium"
      >
        <Layer
          minzoom={12}
          id="terrain-hillshade"
          type="hillshade"
          paint={{
          'hillshade-exaggeration': 0.35,
          'hillshade-shadow-color': '#C9A78E',
          'hillshade-highlight-color': '#ffffff',
          'hillshade-illumination-direction': 315,
          }}
        />
      </Source>
      }

    <Source id="route-data" type="geojson" data={geojson}>
      {/* planned vonalak */}
      <Layer id="planned" type="line"
        filter={['==', ['get', 'routeType'], 'planned']}
        paint={{ 'line-color': '#D4813A', 'line-width': 3 }}
      />

      {/* planned pontok */}
      <Layer id="planned-point" type="circle"
        minzoom={13}
        filter={['==', ['get', 'routeType'], 'planned-point']}
        paint={{ 'circle-radius': 6, 'circle-color': '#D4813A' }}
      />
      <Layer id="planned-point-labels" type="symbol"
        minzoom={13}
        filter={['==', ['get', 'routeType'], 'planned-point']}
        layout={{
        'text-field': ['get', 'name'],
        'text-size': {
          base: 1,
          stops: [[13, 12], [16, 14], [20, 22]]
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

      {/* ORS-snapelt live vonal */}
      <Layer id="flat" type="line"
        filter={['==', ['get', 'routeType'], 'live-flat']}
        paint={{ 'line-color': '#5B8FA8', 'line-width': 5 }}
      />

      {/* nyers live vonal */}
      <Layer id="live" type="line"
        filter={['==', ['get', 'routeType'], 'live']}
        paint={{ 'line-color': '#3A8D60', 'line-width': 3, 'line-opacity': 0.2 }}
      />

      {/* live pontok */}
      <Layer
        id="live-points-hiking"
        type="circle"
        minzoom={14}
        filter={['==', ['get', 'mode'], 'hiking']}
        paint={{ 'circle-radius': 4, 'circle-color': '#3A8D60' }}
      />

      <Layer
        id="live-points-car"
        type="circle"
        minzoom={11}
        filter={['==', ['get', 'mode'], 'car']}
        paint={{ 'circle-radius': 4, 'circle-color': '#3D5A73' }}
      />

      <Layer id="live-labels" type="symbol"
        minzoom={13}
        filter={['has', 'mode']}
        layout={{
        'text-field': ['get', 'timeLabel'],
        'text-size': {
          base: 1,
          stops: [[12, 10], [16, 10], [20, 22]]
        },
        'text-anchor': 'bottom',
        'text-offset': [0, -0.8],
        }}
        paint={{
        'text-color': [
            'match',
            ['get', 'mode'],
            'hiking', '#4A2E1F',
            'car',    '#3D5A73',
            '#3A8D60' // default
          ],
        'text-halo-color': '#fff',
        'text-halo-width': 1,
        }}
      />
    </Source>
    {showStartPopup && (
      <Popup
        longitude={INITIAL_POPUP.longitude}
        latitude={INITIAL_POPUP.latitude}
        anchor="bottom"
        onClose={() => setPopupDismissed(true)}
      >
       <div>
        {INITIAL_POPUP.txt}
      </div>
      </Popup>
    )}
   {lastPoint && (
    <>
    <Marker
      longitude={lastPoint.geometry.coordinates[0]}
      latitude={lastPoint.geometry.coordinates[1]}
    >
      <img
        src={
          lastPoint.properties.mode === 'hiking'
            ? mokus
            : car
        }
        alt="plane"
        width={60 * zoom / 12}
        height={51 * zoom / 12}
      />
    </Marker>

    <Popup
      longitude={lastPoint.geometry.coordinates[0]}
      latitude={lastPoint.geometry.coordinates[1]}
      anchor="bottom"
      closeButton={false}
      closeOnClick={false}
      offset={[0, -(51 * zoom / 12) / 2]}
    >
      {auth.user}
      {!isToday && lastPointLabel && (
        <div className="live-popup-time">{lastPointLabel}</div>
      )}
    </Popup>
    </>
    )}
    </Map>

    <LiveMapLegend />

    {/* nem mai adat jelzése: ne lehessen összetéveszteni az élő pozícióval */}
    {!isToday && (
      <div className="live-banner">
        <span>
          {isFallback ? 'Ma még nincs adat – utolsó ismert pozíció' : 'Előző napi adat – utolsó pont'}
          {lastPointLabel ? `: ${lastPointLabel}` : ''}
        </span>
        {!isFallback && (
          <button
            className="btn btn-sm"
            onClick={() => pickDay(today)}
          >
            Vissza a mai naphoz
          </button>
        )}
      </div>
    )}

    {showDayPicker && (
      <div
        className="live-daypicker-backdrop"
        onClick={() => setShowDayPicker(false)}
      />
    )}

    <div className="live-map-controls">
      <button className="live-map-btn" onClick={toCenter}>
        <Icon name={is_center ? "locateFixed" : "locate"} />
      </button>
      <button className="live-map-btn" onClick={toFullScreen}>
        <Icon name="fullScreen" />
      </button>
      <button className="live-map-btn" onClick={() => {
        activeStyle.id === "openfreemap" ?
          setActiveStyle(mapStyles.layers[1]) : setActiveStyle(mapStyles.layers[0]);
      }}>
        <Icon name="maplayer" />
      </button>
      <button className="live-map-btn" onClick={refress}>
        <Icon name="refress" />
      </button>
      <div className="live-daypicker-wrap">
        <button
          className="live-map-btn"
          disabled={isToday && pastDays.length === 0}
          title="Előző napok"
          onClick={() => setShowDayPicker(v => !v)}
        >
          <Icon name="calendar" color={isToday ? 'var(--color-base)' : 'var(--color-warning)'} />
        </button>

        {showDayPicker && (
          <div className="live-daypicker">
            {[today, ...pastDays].map((d) => (
              <button
                key={d}
                className={d === activeDay ? 'live-daypicker-item active' : 'live-daypicker-item'}
                onClick={() => pickDay(d)}
              >
                {formatDayLabel(d, today)}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="live-map-zoom">{zoom.toFixed(1)}</div>
    </div>
    </div>
  );
}