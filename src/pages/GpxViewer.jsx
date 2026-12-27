import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Map, Source, Layer } from 'react-map-gl/maplibre';
import bbox from '@turf/bbox';
import length from '@turf/length';
import simplify from '@turf/simplify';
import { gpxToGeoJSON } from '../utils/gpxToGeojson';
import 'maplibre-gl/dist/maplibre-gl.css';
import './styles/GpxViewer.css';

const EMPTY = { type: 'FeatureCollection', features: [] };
const MAP_STYLE = 'https://tiles.openfreemap.org/styles/bright';
const INITIAL_VIEW = { longitude: 19.95, latitude: 47.9, zoom: 8 };
const DEFAULT_TOLERANCE = 0.00005;
const HISTORY_LIMIT = 50;
const COORD_ROW_HEIGHT = 26; // px, a pontlista sorainak fix magassága (virtuális lista)
const COORD_OVERSCAN = 8;

// A térkép rétegeinek stílusa. A MapLibre nem érti a CSS-változókat, ezért hex értékek.
const LINE_FILTER = ['==', ['geometry-type'], 'LineString'];
const POINT_FILTER = ['==', ['geometry-type'], 'Point'];
const LINE_PAINT = { 'line-color': '#B5603E', 'line-width': 4, 'line-opacity': 0.8 };
const LINE_LAYOUT = { 'line-cap': 'round', 'line-join': 'round' };
const POINT_PAINT = {
  'circle-radius': 5,
  'circle-color': '#3A8D60',
  'circle-stroke-width': 2,
  'circle-stroke-color': '#fff',
};
const SELECTED_PAINT = { 'line-color': '#5B8FA8', 'line-width': 8, 'line-opacity': 0.65 };
const VERTEX_PAINT = {
  'circle-radius': ['interpolate', ['linear'], ['zoom'], 16, 3, 18, 5],
  'circle-color': '#F0A44B',
  'circle-stroke-width': 1.5,
  'circle-stroke-color': '#fff',
  'circle-opacity': 0.95,
};

const isLine = (f) => f.geometry?.type === 'LineString';
const isPoint = (f) => f.geometry?.type === 'Point';
const sameId = (a, b) => String(a) === String(b);
const makeId = () => `gpx-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

// A gpxToGeoJSON a névtelen nyomvonalakra "-"-t ír.
const cleanName = (name) => {
  const text = String(name ?? '').trim();
  return text === '-' ? '' : text;
};

// Az adatot sosem módosítjuk helyben (a feature-ök megosztottak az előzményekkel),
// ezért a számított értékeket a feature objektumhoz kötve megjegyezhetjük:
// egy szerkesztés után csak a megváltozott nyomvonalat kell újraszámolni.
function memoByObject(compute) {
  const cache = new WeakMap();
  return (object) => {
    if (!cache.has(object)) cache.set(object, compute(object));
    return cache.get(object);
  };
}

const trackLength = memoByObject((feature) => length(feature, { units: 'kilometers' }));

// A nyomvonal pontjai külön térképi pontokként (törléshez kattinthatók).
const trackVertices = memoByObject((feature) => feature.geometry.coordinates.map(
  (coordinates, pointIndex) => ({
    type: 'Feature',
    geometry: { type: 'Point', coordinates },
    properties: { trackId: String(feature.id), pointIndex },
  })
));

function asFeatureCollection(value) {
  const features = (value?.features ?? []).map((feature) => ({
    ...feature,
    id: feature.id ?? makeId(),
    properties: { ...(feature.properties ?? {}) },
  }));

  return { type: 'FeatureCollection', features };
}

const escapeXml = (value) => String(value ?? '')
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;');

function toGpx(geojson) {
  const waypoints = geojson.features
    .filter(isPoint)
    .map((f) => {
      const [lon, lat] = f.geometry.coordinates;
      return `  <wpt lat="${lat}" lon="${lon}"><name>${escapeXml(f.properties?.name)}</name></wpt>`;
    }).join('\n');

  const tracks = geojson.features
    .filter(isLine)
    .map((f) => {
      const points = f.geometry.coordinates
        .map(([lon, lat]) => `      <trkpt lat="${lat}" lon="${lon}"/>`)
        .join('\n');

      return `  <trk><name>${escapeXml(f.properties?.name || 'Track')}</name><trkseg>\n${points}\n    </trkseg></trk>`;
    }).join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="HikingWebApp" xmlns="http://www.topografix.com/GPX/1/1">
${waypoints}
${tracks}
</gpx>`;
}

// GeoJSON kimenet: a nyomvonalak LineString, az útpontok Point feature-ként.
// A belső azonosítók nem kerülnek bele. Feature-önként egy sor, hogy olvasható maradjon.
function toGeoJson(geojson) {
  const clean = (f) => JSON.stringify({
    type: 'Feature',
    properties: f.properties ?? {},
    geometry: f.geometry,
  });

  const rows = [
    ...geojson.features.filter(isLine),
    ...geojson.features.filter(isPoint),
  ].map((f) => `    ${clean(f)}`);

  return `{\n  "type": "FeatureCollection",\n  "features": [\n${rows.join(',\n')}\n  ]\n}\n`;
}

function downloadFile(content, filename, mime) {
  const url = URL.createObjectURL(new Blob([content], { type: `${mime};charset=utf-8` }));
  const a = document.createElement('a');

  a.href = url;
  a.download = filename;
  a.click();

  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Nagy nyomvonalnál (több tízezer pont) csak a látható sorokat rendereljük.
function CoordinateList({ coordinates, selectedIndex, onSelect, onDelete }) {
  const listRef = useRef(null);
  const [view, setView] = useState({ top: 0, height: 240 });

  useEffect(() => {
    const el = listRef.current;
    if (!el) return undefined;

    const measure = () => setView({ top: el.scrollTop, height: el.clientHeight });
    measure();

    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const start = Math.max(0, Math.floor(view.top / COORD_ROW_HEIGHT) - COORD_OVERSCAN);
  const end = Math.min(
    coordinates.length,
    Math.ceil((view.top + view.height) / COORD_ROW_HEIGHT) + COORD_OVERSCAN
  );

  return (
    <div
      ref={listRef}
      className="gpxv-coordinates"
      onScroll={(e) => {
        const top = e.currentTarget.scrollTop;
        setView((prev) => (prev.top === top ? prev : { ...prev, top }));
      }}
    >
      <div
        className="gpxv-coordinates-body"
        style={{
          height: coordinates.length * COORD_ROW_HEIGHT,
          paddingTop: start * COORD_ROW_HEIGHT,
        }}
      >
        {coordinates.slice(start, end).map(([lon, lat], offset) => {
          const index = start + offset;

          return (
            <div
              key={index}
              className={selectedIndex === index ? 'gpxv-coord chosen' : 'gpxv-coord'}
              style={{ height: COORD_ROW_HEIGHT }}
              onClick={() => onSelect(index)}
            >
              <span>{index + 1}.</span>
              <code>{lat.toFixed(6)}, {lon.toFixed(6)}</code>
              <button
                className="btn-icon"
                title="Pont törlése"
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete(index);
                }}
              >
                ×
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function GpxViewer() {
  const inputRef = useRef(null);
  const mapRef = useRef(null);

  const [geojson, setGeojson] = useState(EMPTY);
  const [original, setOriginal] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [selectedPointIndex, setSelectedPointIndex] = useState(null);
  const [tolerance, setTolerance] = useState(DEFAULT_TOLERANCE);
  const [history, setHistory] = useState([]);
  const [future, setFuture] = useState([]);
  const [fileName, setFileName] = useState('');
  const [error, setError] = useState('');

  const baseName = fileName.replace(/\.gpx$/i, '');

  const selected = useMemo(
    () => geojson.features.find((f) => sameId(f.id, selectedId)) ?? null,
    [geojson, selectedId]
  );

  const { tracks, waypoints } = useMemo(() => ({
    tracks: geojson.features.filter(isLine),
    waypoints: geojson.features.filter(isPoint),
  }), [geojson]);

  const stats = useMemo(() => ({
    tracks: tracks.length,
    waypoints: waypoints.length,
    points: tracks.reduce((sum, f) => sum + f.geometry.coordinates.length, 0),
    km: tracks.reduce((sum, f) => sum + trackLength(f), 0),
  }), [tracks, waypoints]);

  const vertexPoints = useMemo(() => ({
    type: 'FeatureCollection',
    features: tracks.flatMap((track) => trackVertices(track)),
  }), [tracks]);

  const selectedLine = useMemo(() => ({
    type: 'FeatureCollection',
    features: selected && isLine(selected) ? [selected] : [],
  }), [selected]);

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

  // Az előzmények ugyanazokat a feature-öket osztják meg (nincs másolás),
  // mert minden módosítás új objektumokat hoz létre.
  const commit = useCallback((next) => {
    setHistory((prev) => [...prev, geojson].slice(-HISTORY_LIMIT));
    setFuture([]);
    setGeojson(next);
    setSelectedPointIndex(null);
  }, [geojson]);

  const selectFeature = useCallback((feature) => {
    setSelectedId(feature.id);
    setSelectedPointIndex(null);
    fitMap({ type: 'FeatureCollection', features: [feature] });
  }, [fitMap]);

  const loadFile = async (file) => {
    if (!file) return;

    setError('');

    try {
      const text = await file.text();
      const parsed = asFeatureCollection(gpxToGeoJSON(text));

      if (!parsed.features.length) {
        throw new Error('A GPX nem tartalmaz feldolgozható pontot vagy nyomvonalat.');
      }

      // A névtelen nyomvonalak a fájl nevét kapják (több nyomvonalnál sorszámmal).
      const base = file.name.replace(/\.gpx$/i, '');
      const lineCount = parsed.features.filter(isLine).length;
      let lineNo = 0;

      parsed.features.forEach((f) => {
        if (!isLine(f)) return;

        lineNo += 1;
        f.properties.name = cleanName(f.properties.name)
          || (lineCount > 1 ? `${base} ${lineNo}` : base);
      });

      setGeojson(parsed);
      setOriginal(parsed);
      setHistory([]);
      setFuture([]);

      setSelectedId((parsed.features.find(isLine) ?? parsed.features[0]).id);
      setSelectedPointIndex(null);
      setFileName(file.name);

      requestAnimationFrame(() => fitMap(parsed));
    } catch (e) {
      setError(e?.message || 'A GPX fájl betöltése nem sikerült.');
    }
  };

  const undo = () => {
    if (!history.length) return;

    setFuture((prev) => [geojson, ...prev]);
    setGeojson(history[history.length - 1]);
    setHistory((prev) => prev.slice(0, -1));
    setSelectedPointIndex(null);
  };

  const redo = () => {
    if (!future.length) return;

    setHistory((prev) => [...prev, geojson]);
    setGeojson(future[0]);
    setFuture((prev) => prev.slice(1));
    setSelectedPointIndex(null);
  };

  const deleteFeature = () => {
    if (!selected) return;

    commit({
      ...geojson,
      features: geojson.features.filter((f) => !sameId(f.id, selectedId)),
    });

    setSelectedId(null);
  };

  // Nyomvonalpont törlése azonosító és index alapján.
  const deleteVertexFromTrack = useCallback((trackId, index) => {
    const track = geojson.features.find((f) => sameId(f.id, trackId));

    if (!track || !isLine(track)) return;

    const coords = track.geometry.coordinates;

    if (index < 0 || index >= coords.length) return;

    if (coords.length <= 2) {
      setError(
        'Egy vonalnak legalább két pontból kell állnia. A teljes nyomvonalat a szakasz törlésével törölheted.'
      );
      return;
    }

    const nextTrack = {
      ...track,
      geometry: {
        ...track.geometry,
        coordinates: coords.filter((_, i) => i !== index),
      },
    };

    setSelectedId(trackId);
    commit({
      ...geojson,
      features: geojson.features.map((f) => (f === track ? nextTrack : f)),
    });
  }, [geojson, commit]);

  // Térképi kattintás: a megfelelő nyomvonalpont törlése.
  const handleMapClick = useCallback((event) => {
    const map = mapRef.current?.getMap();

    if (!map) return;

    const [point] = map.queryRenderedFeatures(event.point, {
      layers: ['gpxv-vertex-circles'],
    });

    if (!point) return;

    deleteVertexFromTrack(point.properties.trackId, Number(point.properties.pointIndex));
  }, [deleteVertexFromTrack]);

  const simplifyTracks = () => {
    if (!tracks.length) return;

    commit({
      ...geojson,
      features: geojson.features.map((f) => (
        isLine(f)
          ? { ...simplify(f, { tolerance, highQuality: true, mutate: false }), id: f.id }
          : f
      )),
    });
  };

  const reset = () => {
    if (!original) return;

    commit(original);
    setSelectedId(original.features[0]?.id ?? null);
  };

  const exportGpx = () => downloadFile(
    toGpx(geojson),
    `${baseName || 'track'}-edited.gpx`,
    'application/gpx+xml'
  );

  const exportGeoJson = () => downloadFile(
    toGeoJson(geojson),
    `${baseName || 'track'}-edited.geojson`,
    'application/geo+json'
  );

  const hasData = geojson.features.length > 0;

  return (
    <main className="layout gpxv-page">

      <header className="layout-header">
        <strong>GPX Viewer</strong>
        <span>{fileName || 'Nincs betöltött GPX'}</span>
      </header>

      <section className="layout-main">

        <div className="layout-map gpxv-map">

          <Map
            ref={mapRef}
            mapStyle={MAP_STYLE}
            initialViewState={INITIAL_VIEW}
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
                filter={LINE_FILTER}
                paint={LINE_PAINT}
                layout={LINE_LAYOUT}
              />
              <Layer
                id="gpxv-points"
                type="circle"
                filter={POINT_FILTER}
                paint={POINT_PAINT}
              />
            </Source>

            {/* Kijelölt nyomvonal */}
            <Source id="gpxv-selected" type="geojson" data={selectedLine}>
              <Layer id="gpxv-selected-line" type="line" paint={SELECTED_PAINT} />
            </Source>

            {/* Nyomvonalpontok: csak 16-os zoom felett */}
            <Source id="gpxv-vertices" type="geojson" data={vertexPoints}>
              <Layer
                id="gpxv-vertex-circles"
                type="circle"
                minzoom={16}
                paint={VERTEX_PAINT}
              />
            </Source>

          </Map>

          {!hasData && (
            <div className="gpxv-map-empty">
              Tölts be egy GPX fájlt a kezdéshez.
            </div>
          )}

        </div>

        <aside className="layout-side">

          <div className="layout-content gpxv-panel">

          <nav className="gpxv-toolbar">
            <button className="btn btn-sm" onClick={() => inputRef.current?.click()}>
              GPX betöltés
            </button>
            <button className="btn btn-sm" onClick={undo} disabled={!history.length} title="Visszavonás">
              ↶
            </button>
            <button className="btn btn-sm" onClick={redo} disabled={!future.length} title="Újra">
              ↷
            </button>
          </nav>

          <nav className="gpxv-toolbar gpxv-toolbar-export">
            <button
              className="btn btn-sm"
              onClick={exportGpx}
              disabled={!hasData}
              title="Nyomvonalak és útpontok mentése GPX fájlként"
            >
              Export GPX
            </button>
            <button
              className="btn btn-sm"
              onClick={exportGeoJson}
              disabled={!hasData}
              title="Nyomvonalak (LineString) és útpontok (Point) mentése GeoJSON fájlként"
            >
              Export GeoJSON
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
              <button className="btn-icon" onClick={() => setError('')}>×</button>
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
              {tracks.map((f, index) => (
                <button
                  key={f.id}
                  className="btn btn-sm gpxv-feature"
                  aria-pressed={sameId(selectedId, f.id)}
                  onClick={() => selectFeature(f)}
                >
                  <span className="gpxv-feature-icon track-icon">━</span>
                  <span className="truncate">
                    {f.properties?.name || `Nyomvonal ${index + 1}`}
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
              {waypoints.map((f, index) => (
                <button
                  key={f.id}
                  className="btn btn-sm gpxv-feature"
                  aria-pressed={sameId(selectedId, f.id)}
                  onClick={() => selectFeature(f)}
                >
                  <span className="gpxv-feature-icon waypoint-icon">●</span>
                  <span className="truncate">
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
                <button className="btn btn-sm btn-danger" onClick={deleteFeature}>
                  Objektum törlése
                </button>
              </div>

              {isLine(selected) && (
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

                    <button className="btn btn-sm" onClick={simplifyTracks}>
                      Összes nyomvonal egyszerűsítése
                    </button>
                  </div>

                  <div className="gpxv-section-title">
                    Pontok ({selected.geometry.coordinates.length})
                  </div>

                  <CoordinateList
                    key={selected.id}
                    coordinates={selected.geometry.coordinates}
                    selectedIndex={selectedPointIndex}
                    onSelect={setSelectedPointIndex}
                    onDelete={(index) => deleteVertexFromTrack(selectedId, index)}
                  />
                </>
              )}
            </>
          )}

          <div className="gpxv-bottom">
            <button
              className="btn btn-sm"
              onClick={reset}
              disabled={!original || !history.length}
            >
              Eredeti állapot visszaállítása
            </button>
          </div>

          </div>

        </aside>
      </section>

      <footer className="layout-footer">
        {fileName || 'GPX fájl nincs betöltve'}
        <span className="layout-end">
          {history.length
            ? `${history.length} visszavonható módosítás`
            : 'Nincs módosítás'}
        </span>
      </footer>

    </main>
  );
}
