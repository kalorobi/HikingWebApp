
import { useCallback, useMemo, useRef, useState } from 'react';
import { Map, Source, Layer } from 'react-map-gl/maplibre';
import bbox from '@turf/bbox';
import length from '@turf/length';
import simplify from '@turf/simplify';
import { gpxToGeoJSON } from '../utils/gpxToGeojson';
import 'maplibre-gl/dist/maplibre-gl.css';
import './styles/GpxViewer.css';

const EMPTY = { type: 'FeatureCollection', features: [] };
const MAP_STYLE = 'https://tiles.openfreemap.org/styles/bright';
const clone = (value) => JSON.parse(JSON.stringify(value));
const makeId = () => `gpx-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

function asFeatureCollection(value) {
  const features = (value?.features ?? []).map((feature) => ({
    ...feature,
    id: feature.id ?? makeId(),
    properties: { ...(feature.properties ?? {}) },
  }));

  return { type: 'FeatureCollection', features };
}

function toGpx(geojson) {
  const esc = (value) => String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

  const waypoints = geojson.features
    .filter((f) => f.geometry?.type === 'Point')
    .map((f) => {
      const [lon, lat] = f.geometry.coordinates;
      return `  <wpt lat="${lat}" lon="${lon}"><name>${esc(f.properties?.name)}</name></wpt>`;
    }).join('\n');

  const tracks = geojson.features
    .filter((f) => f.geometry?.type === 'LineString')
    .map((f) => {
      const points = f.geometry.coordinates
        .map(([lon, lat]) => `      <trkpt lat="${lat}" lon="${lon}"/>`)
        .join('\n');

      return `  <trk><name>${esc(f.properties?.name || 'Track')}</name><trkseg>\n${points}\n    </trkseg></trk>`;
    }).join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="HikingWebApp" xmlns="http://www.topografix.com/GPX/1/1">
${waypoints}
${tracks}
</gpx>`;
}

export default function GpxViewer() {
  const inputRef = useRef(null);
  const mapRef = useRef(null);

  const [geojson, setGeojson] = useState(EMPTY);
  const [original, setOriginal] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [selectedPointIndex, setSelectedPointIndex] = useState(null);
  const [tolerance, setTolerance] = useState(0.00005);
  const [history, setHistory] = useState([]);
  const [future, setFuture] = useState([]);
  const [fileName, setFileName] = useState('');
  const [error, setError] = useState('');

  const selected = useMemo(
    () => geojson.features.find(
      (f) => String(f.id) === String(selectedId)
    ) ?? null,
    [geojson, selectedId]
  );

  const stats = useMemo(() => geojson.features.reduce((acc, f) => {
    if (f.geometry?.type === 'LineString') {
      acc.tracks += 1;
      acc.points += f.geometry.coordinates.length;
      acc.km += length(f, { units: 'kilometers' });
    } else if (f.geometry?.type === 'Point') {
      acc.waypoints += 1;
    }
    return acc;
  }, { tracks: 0, points: 0, waypoints: 0, km: 0 }), [geojson]);

  // A nyomvonalak koordinátáiból külön térképi pontokat készítünk.
  const vertexPoints = useMemo(() => ({
    type: 'FeatureCollection',
    features: geojson.features.flatMap((feature) => {
      if (feature.geometry?.type !== 'LineString') return [];

      return feature.geometry.coordinates.map((coordinates, index) => ({
        type: 'Feature',
        id: `${feature.id}-vertex-${index}`,
        geometry: {
          type: 'Point',
          coordinates,
        },
        properties: {
          trackId: String(feature.id),
          pointIndex: index,
          name: feature.properties?.name || '',
        },
      }));
    }),
  }), [geojson]);

  const fitMap = useCallback((data) => {
    if (!data?.features?.length || !mapRef.current) return;

    try {
      const [minX, minY, maxX, maxY] = bbox(data);

      if ([minX, minY, maxX, maxY].every(Number.isFinite)) {
        mapRef.current.fitBounds(
          [[minX, minY], [maxX, maxY]],
          { padding: 48, duration: 700, maxZoom: 16 }
        );
      }
    } catch {
      // Üres vagy hibás geometria.
    }
  }, []);

  const commit = useCallback((next) => {
    setHistory((prev) => [...prev, clone(geojson)].slice(-50));
    setFuture([]);
    setGeojson(asFeatureCollection(next));
    setSelectedPointIndex(null);
  }, [geojson]);

  const loadFile = async (file) => {
    if (!file) return;

    setError('');

    try {
      const text = await file.text();
      const parsed = asFeatureCollection(gpxToGeoJSON(text));

      if (!parsed.features.length) {
        throw new Error('A GPX nem tartalmaz feldolgozható pontot vagy nyomvonalat.');
      }

      parsed.features.forEach((f) => {
        if (!f.properties.name) {
          f.properties.name = file.name.replace(/\.gpx$/i, '');
        }
      });

      setGeojson(parsed);
      setOriginal(clone(parsed));
      setHistory([]);
      setFuture([]);

      setSelectedId(
        parsed.features.find((f) => f.geometry?.type === 'LineString')?.id
        ?? parsed.features[0].id
      );

      setSelectedPointIndex(null);
      setFileName(file.name);

      requestAnimationFrame(() => fitMap(parsed));
    } catch (e) {
      setError(e?.message || 'A GPX fájl betöltése nem sikerült.');
    }
  };

  const undo = () => {
    if (!history.length) return;

    setFuture((prev) => [clone(geojson), ...prev]);
    setGeojson(history[history.length - 1]);
    setHistory((prev) => prev.slice(0, -1));
    setSelectedPointIndex(null);
  };

  const redo = () => {
    if (!future.length) return;

    setHistory((prev) => [...prev, clone(geojson)]);
    setGeojson(future[0]);
    setFuture((prev) => prev.slice(1));
    setSelectedPointIndex(null);
  };

  const deleteFeature = () => {
    if (!selected) return;

    commit({
      ...geojson,
      features: geojson.features.filter(
        (f) => String(f.id) !== String(selectedId)
      ),
    });

    setSelectedId(null);
  };

  // Nyomvonalpont törlése azonosító és index alapján.
  const deleteVertexFromTrack = useCallback((trackId, index) => {
    const track = geojson.features.find(
      (f) => String(f.id) === String(trackId)
    );

    if (!track || track.geometry?.type !== 'LineString') return;

    const coords = track.geometry.coordinates;

    if (index < 0 || index >= coords.length) return;

    if (coords.length <= 2) {
      setError(
        'Egy vonalnak legalább két pontból kell állnia. A teljes nyomvonalat a szakasz törlésével törölheted.'
      );
      return;
    }

    const next = clone(geojson);

    const feature = next.features.find(
      (f) => String(f.id) === String(trackId)
    );

    feature.geometry.coordinates.splice(index, 1);

    setSelectedId(trackId);
    commit(next);
  }, [geojson, commit]);

  // A jobb oldali listából történő törlés.
  const deleteVertex = (index) => {
    if (!selected) return;

    deleteVertexFromTrack(selectedId, index);
  };

  // Térképi kattintás: a megfelelő nyomvonalpont törlése.
  const handleMapClick = useCallback((event) => {
    const map = mapRef.current?.getMap();

    if (!map) return;

    const features = map.queryRenderedFeatures(event.point, {
      layers: ['gpxv-vertex-circles'],
    });

    if (!features.length) return;

    const point = features[0];

    const trackId = point.properties.trackId;
    const pointIndex = Number(point.properties.pointIndex);

    deleteVertexFromTrack(trackId, pointIndex);
  }, [deleteVertexFromTrack]);

  const simplifyTracks = () => {
    if (!geojson.features.some(
      (f) => f.geometry?.type === 'LineString'
    )) return;

    const next = clone(geojson);

    next.features = next.features.map((f) =>
      f.geometry?.type === 'LineString'
        ? simplify(f, { tolerance, highQuality: true, mutate: false })
        : f
    );

    commit(next);
  };

  const reset = () => {
    if (!original) return;

    commit(clone(original));
    setSelectedId(original.features[0]?.id ?? null);
  };

  const exportGpx = () => {
    const blob = new Blob(
      [toGpx(geojson)],
      { type: 'application/gpx+xml;charset=utf-8' }
    );

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');

    a.href = url;
    a.download = (fileName.replace(/\.gpx$/i, '') || 'track') + '-edited.gpx';
    a.click();

    URL.revokeObjectURL(url);
  };

  const selectedLine = useMemo(() => ({
    type: 'FeatureCollection',
    features: selected?.geometry?.type === 'LineString' ? [selected] : [],
  }), [selected]);

  return (
    <main className="gpxv-page">

      <header className="gpxv-header">
        <strong>GPX Viewer</strong>
        <span>{fileName || 'Nincs betöltött GPX'}</span>
      </header>

      <section className="gpxv-main">

        <div className="gpxv-map">

          <Map
            ref={mapRef}
            mapStyle={MAP_STYLE}
            initialViewState={{
              longitude: 19.95,
              latitude: 47.9,
              zoom: 8,
            }}
            onClick={handleMapClick}
            onLoad={() => {
              mapRef.current?.getMap()
                ?.touchZoomRotate.disableRotation();
            }}
          >

            {/* GPX nyomvonalak és waypointok */}
            <Source id="gpxv-lines" type="geojson" data={geojson}>

              <Layer
                id="gpxv-line"
                type="line"
                filter={['==', ['geometry-type'], 'LineString']}
                paint={{
                  'line-color': '#B5603E',
                  'line-width': 4,
                  'line-opacity': 0.8,
                }}
                layout={{
                  'line-cap': 'round',
                  'line-join': 'round',
                }}
              />

              <Layer
                id="gpxv-points"
                type="circle"
                filter={['==', ['geometry-type'], 'Point']}
                paint={{
                  'circle-radius': 5,
                  'circle-color': '#3A8D60',
                  'circle-stroke-width': 2,
                  'circle-stroke-color': '#fff',
                }}
              />

            </Source>

            {/* Kijelölt nyomvonal */}
            <Source id="gpxv-selected" type="geojson" data={selectedLine}>
              <Layer
                id="gpxv-selected-line"
                type="line"
                paint={{
                  'line-color': '#5B8FA8',
                  'line-width': 8,
                  'line-opacity': 0.65,
                }}
              />
            </Source>

            {/* Nyomvonalpontok: csak 12-es zoom felett */}
            <Source id="gpxv-vertices" type="geojson" data={vertexPoints}>
              <Layer
                id="gpxv-vertex-circles"
                type="circle"
                minzoom={16}
                paint={{
                  'circle-radius': [
                    'interpolate',
                    ['linear'],
                    ['zoom'],
                    16, 3,
                    18, 5,
                  ],
                  'circle-color': '#F0A44B',
                  'circle-stroke-width': 1.5,
                  'circle-stroke-color': '#fff',
                  'circle-opacity': 0.95,
                }}
              />
            </Source>

          </Map>

          {!geojson.features.length && (
            <div className="gpxv-map-empty">
              Tölts be egy GPX fájlt a kezdéshez.
            </div>
          )}

        </div>

        <aside className="gpxv-side">

          <nav className="gpxv-toolbar">
            <button onClick={() => inputRef.current?.click()}>
              GPX betöltés
            </button>
            <button onClick={undo} disabled={!history.length} title="Visszavonás">
              ↶
            </button>
            <button onClick={redo} disabled={!future.length} title="Újra">
              ↷
            </button>
            <button onClick={exportGpx} disabled={!geojson.features.length}>
              Export
            </button>
          </nav>

          <input
            ref={inputRef}
            type="file"
            accept=".gpx,application/gpx+xml,application/xml,text/xml"
            hidden
            onChange={(e) => {
              loadFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />

          {error && (
            <div className="gpxv-error">
              {error}
              <button onClick={() => setError('')}>×</button>
            </div>
          )}

          <div className="gpxv-stats">
            <span>{stats.tracks} nyomvonal</span>
            <span>{stats.waypoints} útpont</span>
            <span>{stats.points} nyomvonalpont</span>
            <b>{stats.km.toFixed(2)} km</b>
          </div>

          <section className="gpxv-group">
            <div className="gpxv-section-title">
              <span>Nyomvonalak</span>
              <small>{stats.tracks}</small>
            </div>

            <div className="gpxv-feature-list">
              {geojson.features
                .filter((f) => f.geometry?.type === 'LineString')
                .map((f, index) => (
                  <button
                    key={f.id}
                    className={`gpxv-feature ${
                      String(selectedId) === String(f.id) ? 'active' : ''
                    }`}
                    onClick={() => {
                      setSelectedId(f.id);
                      setSelectedPointIndex(null);
                      fitMap({
                        type: 'FeatureCollection',
                        features: [f],
                      });
                    }}
                  >
                    <span className="gpxv-feature-icon track-icon">━</span>
                    <span className="gpxv-feature-name">
                      {f.properties?.name && f.properties.name !== '-'
                        ? f.properties.name
                        : `Nyomvonal ${index + 1}`}
                    </span>
                    <small>{f.geometry.coordinates.length} pont</small>
                  </button>
                ))}

              {!stats.tracks && (
                <p className="gpxv-muted">Nincs nyomvonal a GPX-ben.</p>
              )}
            </div>
          </section>

          <section className="gpxv-group">
            <div className="gpxv-section-title">
              <span>Útpontok</span>
              <small>{stats.waypoints}</small>
            </div>

            <div className="gpxv-feature-list gpxv-waypoint-list">
              {geojson.features
                .filter((f) => f.geometry?.type === 'Point')
                .map((f, index) => (
                  <button
                    key={f.id}
                    className={`gpxv-feature ${
                      String(selectedId) === String(f.id) ? 'active' : ''
                    }`}
                    onClick={() => {
                      setSelectedId(f.id);
                      setSelectedPointIndex(null);
                      fitMap({
                        type: 'FeatureCollection',
                        features: [f],
                      });
                    }}
                  >
                    <span className="gpxv-feature-icon waypoint-icon">●</span>
                    <span className="gpxv-feature-name">
                      {f.properties?.name || `Útpont ${index + 1}`}
                    </span>
                    <small>jelölő</small>
                  </button>
                ))}

              {!stats.waypoints && (
                <p className="gpxv-muted">Nincs útpont a GPX-ben.</p>
              )}
            </div>
          </section>

          {selected && (
            <>
              <div className="gpxv-section-title">
                Kijelölt: {selected.properties?.name || 'Névtelen objektum'}
              </div>

              <div className="gpxv-actions">
                <button className="danger" onClick={deleteFeature}>
                  Objektum törlése
                </button>
              </div>

              {selected.geometry?.type === 'LineString' && (
                <>
                  <div className="gpxv-simplify">
                    <label htmlFor="gpxv-tolerance">
                      Egyszerűsítés toleranciája: {tolerance.toFixed(5)}°
                    </label>

                    <input
                      id="gpxv-tolerance"
                      type="range"
                      min="0.00001"
                      max="0.001"
                      step="0.00001"
                      value={tolerance}
                      onChange={(e) => setTolerance(Number(e.target.value))}
                    />

                    <button onClick={simplifyTracks}>
                      Összes nyomvonal egyszerűsítése
                    </button>
                  </div>

                  <div className="gpxv-section-title">
                    Pontok ({selected.geometry.coordinates.length})
                  </div>

                  <div className="gpxv-coordinates">
                    {selected.geometry.coordinates.map(([lon, lat], index) => (
                      <div
                        key={`${index}-${lon}-${lat}`}
                        className={
                          selectedPointIndex === index ? 'chosen' : ''
                        }
                        onClick={() => setSelectedPointIndex(index)}
                      >
                        <span>{index + 1}.</span>
                        <code>
                          {lat.toFixed(6)}, {lon.toFixed(6)}
                        </code>
                        <button
                          title="Pont törlése"
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteVertex(index);
                          }}
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </>
          )}

          <div className="gpxv-bottom">
            <button
              onClick={reset}
              disabled={!original || !history.length}
            >
              Eredeti állapot visszaállítása
            </button>
          </div>

        </aside>
      </section>

      <footer className="gpxv-footer">
        {fileName || 'GPX fájl nincs betöltve'}
        <span>
          {history.length
            ? `${history.length} visszavonható módosítás`
            : 'Nincs módosítás'}
        </span>
      </footer>

    </main>
  );
}
